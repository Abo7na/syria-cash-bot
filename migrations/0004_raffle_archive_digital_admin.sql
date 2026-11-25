-- Syria Cash raffle archive and digital prize administration audit.
-- Additive only: existing raffle, inventory, entitlement and delivery rows are preserved.
ALTER TABLE raffles ADD COLUMN archived_at TEXT;
ALTER TABLE raffles ADD COLUMN archived_by TEXT NOT NULL DEFAULT '';

CREATE TABLE digital_prize_admin_actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action TEXT NOT NULL CHECK(action IN ('inventory_delete','resend')),
  prize_id INTEGER,
  inventory_id INTEGER,
  entitlement_id INTEGER,
  telegram_id TEXT NOT NULL DEFAULT '',
  admin_id TEXT NOT NULL,
  outcome TEXT NOT NULL DEFAULT 'success' CHECK(outcome IN ('success','failed')),
  details TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_digital_prize_admin_actions_entitlement
  ON digital_prize_admin_actions(entitlement_id,id DESC);
CREATE INDEX idx_digital_prize_admin_actions_prize
  ON digital_prize_admin_actions(prize_id,id DESC);
