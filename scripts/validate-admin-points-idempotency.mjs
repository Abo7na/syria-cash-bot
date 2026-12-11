import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
assert.match(source,/const operationId=crypto\.randomUUID\(\);\s*await setState\(env,id,"admin_points_adjust_confirm",\{target_id:targetId,amount,reason,operation_id:operationId\}\)/);
assert.match(source,/callback_data:"adm_points_confirm_"\+operationId/);
assert.match(source,/adminPointsConfirm=data\.match/);
assert.match(source,/st\.data\?\.operation_id !== expectedOperationId/);
assert.match(source,/applyAdminPointsAdjustment\(env,id,d\.target_id,Number\(d\.amount\),d\.reason,expectedOperationId\)/);

const start=source.indexOf("async function applyAdminPointsAdjustment(");
const end=source.indexOf("\n\n",start);
assert.notEqual(start,-1);
const fn=source.slice(start,end);
assert.match(fn,/operationId/);
assert.match(fn,/const key="admin_points:"\+String\(adminId\)\+":"\+op;/);
assert.doesNotMatch(fn,/crypto\.randomUUID\(\)/);
assert.ok(fn.indexOf("INSERT OR IGNORE INTO points_ledger")<fn.indexOf("UPDATE points_accounts"));
assert.match(fn,/cached_balance=cached_balance\+\?,updated_at=\? WHERE telegram_id=\? AND changes\(\)=1/);
assert.match(fn,/cached_balance \+ \? >= 0/);
assert.match(fn,/result\?\.\[1\].*result\?\.\[2\]/s);
assert.match(fn,/if \(!ledgerInserted && !balanceUpdated\)/, "Only a confirmed duplicate may be reported as already applied");
assert.match(fn,/admin_reward_grants[\s\S]*?AND changes\(\)=1/);
console.log("Admin points adjustment idempotency and double-confirmation guards: PASS");
