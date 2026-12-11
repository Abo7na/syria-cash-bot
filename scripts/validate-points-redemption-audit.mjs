import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

const start = source.indexOf("async function reviewPointsRedemption");
const end = source.indexOf("async function referralsView", start);
assert.notEqual(start, -1, "Missing reviewPointsRedemption");
assert.notEqual(end, -1, "Missing end of reviewPointsRedemption");
const section = source.slice(start, end);
const paidStart = section.indexOf('if(decision==="paid")');
const rejectStart = section.indexOf("const previousStatus=row.status", paidStart);
assert.notEqual(paidStart, -1, "Missing paid decision");
assert.notEqual(rejectStart, -1, "Missing rejection path");
const paid = section.slice(paidStart, rejectStart);

assert.match(paid, /const proofDeadline=new Date\(Date\.now\(\)\+10\*60\*1000\)\.toISOString\(\)/);
assert.match(paid, /database\(env\)\.batch\(\[/);
assert.match(paid, /UPDATE points_redemptions SET status='paid'/);
assert.match(paid, /INSERT INTO payout_records\([\s\S]*?changes\(\)=1/);
assert.match(paid, /INSERT INTO points_redemption_audit\([\s\S]*?LEFT JOIN users u ON u\.telegram_id=pr\.telegram_id/);
assert.match(paid, /EXISTS\(SELECT 1 FROM payout_records WHERE redemption_id=pr\.id AND idempotency_key='points_redemption_payout:'\|\|pr\.id\)/);
assert.match(paid, /paidResults\?\.\[2\]\?\.meta\?\.changes/);
assert.ok(paid.indexOf("INSERT INTO payout_records") < paid.indexOf("INSERT INTO points_redemption_audit"), "Payout record must precede its audit outbox row in the same D1 batch");
assert.ok(paid.indexOf("database(env).batch([") < paid.indexOf("await setState("), "User proof state must be set only after the atomic D1 batch");
assert.doesNotMatch(paid, /INSERT OR IGNORE INTO points_redemption_audit/, "Audit row must not be a best-effort write after payment");
assert.doesNotMatch(paid, /prepare\("INSERT INTO points_redemption_audit[\s\S]*?\)\.run\(/, "Audit row must not be written in a separate non-atomic statement");

console.log("PASS: redemption payment, payout ledger, and proof audit are committed in one D1 batch.");
