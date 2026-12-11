-- READ-ONLY points ledger reconciliation.
-- Safe to run against a cloned/test database first.
-- This file contains SELECT statements only; it does not repair or modify balances.

-- 1) Accounts whose cached balance differs from the signed ledger total.
SELECT
  pa.telegram_id,
  pa.cached_balance,
  COALESCE(SUM(pl.amount_signed), 0) AS ledger_balance,
  pa.cached_balance - COALESCE(SUM(pl.amount_signed), 0) AS difference
FROM points_accounts AS pa
LEFT JOIN points_ledger AS pl
  ON pl.telegram_id = pa.telegram_id
GROUP BY pa.telegram_id, pa.cached_balance
HAVING pa.cached_balance <> COALESCE(SUM(pl.amount_signed), 0)
ORDER BY ABS(pa.cached_balance - COALESCE(SUM(pl.amount_signed), 0)) DESC,
         pa.telegram_id;

-- 2) Ledger users that have no points_accounts row.
SELECT
  pl.telegram_id,
  COUNT(*) AS ledger_entries,
  SUM(pl.amount_signed) AS ledger_balance
FROM points_ledger AS pl
LEFT JOIN points_accounts AS pa
  ON pa.telegram_id = pl.telegram_id
WHERE pa.telegram_id IS NULL
GROUP BY pl.telegram_id
ORDER BY pl.telegram_id;

-- 3) Ledger idempotency keys that appear more than once.
-- The schema should prevent this; this query detects legacy/schema drift.
SELECT
  idempotency_key,
  COUNT(*) AS occurrences
FROM points_ledger
GROUP BY idempotency_key
HAVING COUNT(*) > 1
ORDER BY occurrences DESC, idempotency_key;
