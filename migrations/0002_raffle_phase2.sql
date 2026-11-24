-- Syria Cash raffle phase 2 schema migration
-- Safe to apply once through Wrangler D1 migrations. The winner-table copy
-- intentionally fails if the new one-ticket/one-prize constraint is violated;
-- no historical winner row is discarded or silently reassigned.

-- Abort before any schema change if legacy winners assign one ticket to
-- multiple prizes in the same campaign. This avoids silently changing history.
CREATE TABLE raffle_phase2_preflight (ok INTEGER NOT NULL CHECK(ok = 1));
INSERT INTO raffle_phase2_preflight(ok)
SELECT CASE WHEN EXISTS (
  SELECT 1 FROM raffle_winners
  WHERE ticket_id IS NOT NULL
  GROUP BY raffle_id, ticket_id
  HAVING COUNT(*) > 1
) THEN 0 ELSE 1 END;
DROP TABLE raffle_phase2_preflight;

ALTER TABLE raffles ADD COLUMN genuine_participant_count INTEGER NOT NULL DEFAULT 0 CHECK(genuine_participant_count >= 0);
ALTER TABLE raffles ADD COLUMN genuine_tickets_sold INTEGER NOT NULL DEFAULT 0 CHECK(genuine_tickets_sold >= 0);
ALTER TABLE raffles ADD COLUMN multi_ticket_buyer_count INTEGER NOT NULL DEFAULT 0 CHECK(multi_ticket_buyer_count >= 0);
ALTER TABLE raffles ADD COLUMN announcement_template TEXT NOT NULL DEFAULT '';
ALTER TABLE raffles ADD COLUMN show_participant_count INTEGER NOT NULL DEFAULT 1 CHECK(show_participant_count IN (0,1));
ALTER TABLE raffles ADD COLUMN show_tickets_sold INTEGER NOT NULL DEFAULT 1 CHECK(show_tickets_sold IN (0,1));
ALTER TABLE raffles ADD COLUMN show_multi_ticket_buyers INTEGER NOT NULL DEFAULT 0 CHECK(show_multi_ticket_buyers IN (0,1));
ALTER TABLE raffles ADD COLUMN show_ticket_price INTEGER NOT NULL DEFAULT 1 CHECK(show_ticket_price IN (0,1));
ALTER TABLE raffles ADD COLUMN show_prizes INTEGER NOT NULL DEFAULT 1 CHECK(show_prizes IN (0,1));
ALTER TABLE raffles ADD COLUMN announcement_status TEXT NOT NULL DEFAULT 'draft' CHECK(announcement_status IN ('draft','previewed','published','failed'));
ALTER TABLE raffles ADD COLUMN channel_id TEXT NOT NULL DEFAULT '';
ALTER TABLE raffles ADD COLUMN channel_message_id INTEGER;
ALTER TABLE raffles ADD COLUMN announcement_previewed_at TEXT;

ALTER TABLE raffle_tickets ADD COLUMN purchase_id INTEGER;
ALTER TABLE raffle_tickets ADD COLUMN notification_status TEXT NOT NULL DEFAULT 'sent' CHECK(notification_status IN ('pending','sent','failed','not_required'));
ALTER TABLE raffle_tickets ADD COLUMN notification_sent_at TEXT;
ALTER TABLE raffle_tickets ADD COLUMN notification_error TEXT NOT NULL DEFAULT '';

-- Rebuild winners to remove UNIQUE(raffle_id, prize_rank) while preserving
-- every historical row and its original primary key.
DROP INDEX IF EXISTS idx_raffle_winners_raffle;
ALTER TABLE raffle_winners RENAME TO raffle_winners_phase2_old;

CREATE TABLE raffle_winners (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 raffle_id INTEGER NOT NULL,
 telegram_id TEXT NOT NULL,
 ticket_id INTEGER,
 prize_rank INTEGER NOT NULL DEFAULT 1,
 selection_method TEXT NOT NULL DEFAULT 'random',
 prize_id INTEGER,
 draw_id INTEGER,
 notification_status TEXT NOT NULL DEFAULT 'pending'
   CHECK(notification_status IN ('pending','sent','failed','not_required')),
 notification_sent_at TEXT,
 notification_error TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO raffle_winners
 (id, raffle_id, telegram_id, ticket_id, prize_rank, selection_method,
  notification_status, created_at)
SELECT id, raffle_id, telegram_id, ticket_id, prize_rank, selection_method,
       'sent', created_at
FROM raffle_winners_phase2_old;

DROP TABLE raffle_winners_phase2_old;

CREATE INDEX idx_raffle_winners_raffle ON raffle_winners(raffle_id, prize_rank, id);
CREATE UNIQUE INDEX idx_raffle_winners_one_ticket_per_campaign
 ON raffle_winners(raffle_id, ticket_id) WHERE ticket_id IS NOT NULL;
CREATE INDEX idx_raffle_winners_notification
 ON raffle_winners(notification_status, id);
CREATE INDEX idx_raffle_tickets_purchase
 ON raffle_tickets(purchase_id, id);

-- Backfill participant aggregates only from genuine, non-test paid tickets.
INSERT OR IGNORE INTO raffle_participants
 (raffle_id, telegram_id, genuine_ticket_count, first_purchase_at, last_purchase_at)
SELECT raffle_id, telegram_id, COUNT(*), MIN(created_at), MAX(created_at)
FROM raffle_tickets
WHERE is_test = 0 AND ticket_type = 'paid'
GROUP BY raffle_id, telegram_id;

UPDATE raffle_participants
SET genuine_ticket_count = (
      SELECT COUNT(*) FROM raffle_tickets t
      WHERE t.raffle_id = raffle_participants.raffle_id
        AND t.telegram_id = raffle_participants.telegram_id
        AND t.is_test = 0 AND t.ticket_type = 'paid'
    ),
    first_purchase_at = (
      SELECT MIN(t.created_at) FROM raffle_tickets t
      WHERE t.raffle_id = raffle_participants.raffle_id
        AND t.telegram_id = raffle_participants.telegram_id
        AND t.is_test = 0 AND t.ticket_type = 'paid'
    ),
    last_purchase_at = (
      SELECT MAX(t.created_at) FROM raffle_tickets t
      WHERE t.raffle_id = raffle_participants.raffle_id
        AND t.telegram_id = raffle_participants.telegram_id
        AND t.is_test = 0 AND t.ticket_type = 'paid'
    );

UPDATE raffles
SET genuine_participant_count = (
      SELECT COUNT(*) FROM raffle_participants p
      WHERE p.raffle_id = raffles.id AND p.genuine_ticket_count > 0
    ),
    genuine_tickets_sold = (
      SELECT COALESCE(SUM(p.genuine_ticket_count), 0)
      FROM raffle_participants p WHERE p.raffle_id = raffles.id
    ),
    multi_ticket_buyer_count = (
      SELECT COUNT(*) FROM raffle_participants p
      WHERE p.raffle_id = raffles.id AND p.genuine_ticket_count >= 2
    );

