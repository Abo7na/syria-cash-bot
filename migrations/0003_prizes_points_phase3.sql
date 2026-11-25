-- Syria Cash prizes and points phase 3: additive schema only.
-- Existing prize, winner, points, and redemption rows are preserved.

ALTER TABLE raffle_prizes ADD COLUMN prize_type TEXT NOT NULL DEFAULT 'physical'
  CHECK(prize_type IN ('physical','digital','cash','points'));
ALTER TABLE raffle_prizes ADD COLUMN award_points INTEGER NOT NULL DEFAULT 0
  CHECK(award_points >= 0);
ALTER TABLE raffle_prizes ADD COLUMN cash_amount_minor INTEGER NOT NULL DEFAULT 0
  CHECK(cash_amount_minor >= 0);
ALTER TABLE raffle_prizes ADD COLUMN cash_currency TEXT NOT NULL DEFAULT 'SYP';
ALTER TABLE raffle_prizes ADD COLUMN fulfillment_instructions TEXT NOT NULL DEFAULT '';

ALTER TABLE points_redemptions ADD COLUMN payout_method_key TEXT NOT NULL DEFAULT 'sham_cash';
ALTER TABLE points_redemptions ADD COLUMN payout_method_name_snapshot TEXT NOT NULL DEFAULT 'شام كاش';
ALTER TABLE points_redemptions ADD COLUMN payout_details_snapshot TEXT NOT NULL DEFAULT '';
ALTER TABLE points_redemptions ADD COLUMN fee_amount_minor INTEGER NOT NULL DEFAULT 0
  CHECK(fee_amount_minor >= 0);
ALTER TABLE points_redemptions ADD COLUMN processing_at TEXT;
ALTER TABLE points_redemptions ADD COLUMN cancelled_at TEXT;

CREATE TABLE winner_prize_entitlements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  winner_id INTEGER NOT NULL UNIQUE,
  raffle_id INTEGER NOT NULL,
  prize_id INTEGER NOT NULL,
  telegram_id TEXT NOT NULL,
  prize_type TEXT NOT NULL CHECK(prize_type IN ('physical','digital','cash','points')),
  title_snapshot TEXT NOT NULL,
  description_snapshot TEXT NOT NULL DEFAULT '',
  points_amount INTEGER NOT NULL DEFAULT 0 CHECK(points_amount >= 0),
  cash_amount_minor INTEGER NOT NULL DEFAULT 0 CHECK(cash_amount_minor >= 0),
  cash_currency TEXT NOT NULL DEFAULT 'SYP',
  status TEXT NOT NULL DEFAULT 'pending_claim'
    CHECK(status IN ('pending_claim','claim_submitted','processing','ready','delivered','rejected','cancelled')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_winner_entitlements_user ON winner_prize_entitlements(telegram_id,id DESC);
CREATE INDEX idx_winner_entitlements_status ON winner_prize_entitlements(status,id);

CREATE TABLE prize_claims (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entitlement_id INTEGER NOT NULL UNIQUE,
  telegram_id TEXT NOT NULL,
  claim_data_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'submitted'
    CHECK(status IN ('submitted','accepted','rejected','cancelled')),
  submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_by TEXT NOT NULL DEFAULT '',
  reviewed_at TEXT,
  admin_note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_prize_claims_status ON prize_claims(status,id);

CREATE TABLE prize_deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entitlement_id INTEGER NOT NULL UNIQUE,
  delivery_method TEXT NOT NULL DEFAULT '',
  delivery_reference TEXT NOT NULL DEFAULT '',
  proof_file_id TEXT NOT NULL DEFAULT '',
  delivered_by TEXT NOT NULL DEFAULT '',
  delivered_at TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending','ready','delivered','failed')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE digital_prize_inventory (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  prize_id INTEGER NOT NULL,
  encrypted_payload TEXT NOT NULL,
  payload_fingerprint TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'available'
    CHECK(status IN ('available','assigned','delivered','disabled')),
  assigned_entitlement_id INTEGER UNIQUE,
  created_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  assigned_at TEXT,
  delivered_at TEXT
);
CREATE INDEX idx_digital_prize_inventory_available
  ON digital_prize_inventory(prize_id,status,id);

CREATE TABLE payout_methods (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  method_key TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  instructions TEXT NOT NULL DEFAULT '',
  required_fields_json TEXT NOT NULL DEFAULT '[]',
  is_enabled INTEGER NOT NULL DEFAULT 1 CHECK(is_enabled IN (0,1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT OR IGNORE INTO payout_methods(method_key,display_name,instructions,is_enabled,sort_order,created_by)
VALUES('sham_cash','شام كاش','',1,0,'system');

CREATE TABLE payout_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  redemption_id INTEGER NOT NULL UNIQUE,
  telegram_id TEXT NOT NULL,
  payout_method_key TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
  currency TEXT NOT NULL,
  payout_reference TEXT NOT NULL UNIQUE,
  confirmed_by TEXT NOT NULL,
  confirmed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  idempotency_key TEXT NOT NULL UNIQUE
);
CREATE INDEX idx_payout_records_user ON payout_records(telegram_id,id DESC);

CREATE TABLE admin_reward_grants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL,
  points_amount INTEGER NOT NULL CHECK(points_amount > 0),
  reason TEXT NOT NULL,
  admin_id TEXT NOT NULL,
  ledger_entry_id INTEGER NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_admin_reward_grants_user ON admin_reward_grants(telegram_id,id DESC);
