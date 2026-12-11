import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
const start = source.indexOf("async function deliverSupportReply(env, supportId, telegramId, reply)");
const end = source.indexOf("\nasync function adminSupport(", start);
assert.notEqual(start, -1, "Missing support reply delivery helper");
assert.notEqual(end, -1, "Missing support reply helper boundary");
const helper = source.slice(start, end);
const factory = new Function("database", "send", "now", "log", "esc", "MAX_SUPPORT_REPLY_CHARS",
  `${helper}; return { deliverSupportReply, recoverStaleSupportReplyClaims };`);

function makeDb(initial) {
  const row = { ...initial };
  const database = () => ({
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async run() {
              if (sql.includes("SET status='reply_sending'")) {
                const [reply, startedAt, id, user] = args;
                if (row.id === id && row.telegram_id === user && ["new", "reply_uncertain"].includes(row.status)) {
                  Object.assign(row, { status: "reply_sending", admin_reply: reply, reply_started_at: startedAt, reply_error: "" });
                  return { meta: { changes: 1 } };
                }
                return { meta: { changes: 0 } };
              }
              if (sql.includes("SET status='replied'")) {
                const [repliedAt, id, startedAt] = args;
                if (row.id === id && row.status === "reply_sending" && row.reply_started_at === startedAt) {
                  Object.assign(row, { status: "replied", replied_at: repliedAt, reply_started_at: "", reply_error: "" });
                  return { meta: { changes: 1 } };
                }
                return { meta: { changes: 0 } };
              }
              if (sql.includes("SET status=?,reply_started_at=''")) {
                const [status, error, id, startedAt] = args;
                if (row.id === id && row.status === "reply_sending" && row.reply_started_at === startedAt) {
                  Object.assign(row, { status, reply_started_at: "", reply_error: error });
                  return { meta: { changes: 1 } };
                }
                return { meta: { changes: 0 } };
              }
              if (sql.includes("SET status='reply_uncertain'")) {
                Object.assign(row, { status: "reply_uncertain", reply_started_at: "", reply_error: "stale" });
                return { meta: { changes: 1 } };
              }
              throw new Error("Unexpected SQL in support reply test: " + sql);
            }
          };
        }
      };
    }
  });
  return { database, row };
}

const fixedNow = () => "2026-12-11T00:00:00.000Z";
const noLog = async () => {};
const esc = value => String(value);
const successDb = makeDb({ id: 7, telegram_id: "123", status: "new" });
let successSends = 0;
const successHelpers = factory(successDb.database, async () => { successSends++; }, fixedNow, noLog, esc, 3500);
const success = await successHelpers.deliverSupportReply({}, 7, "123", "تمت معالجة طلبك");
assert.equal(success.ok, true);
assert.equal(successDb.row.status, "replied");
assert.equal(successSends, 1);

const rejectedDb = makeDb({ id: 8, telegram_id: "124", status: "new" });
const rejectedHelpers = factory(rejectedDb.database, async () => { throw Object.assign(new Error("bot blocked"), { code: 403 }); }, fixedNow, noLog, esc, 3500);
const rejected = await rejectedHelpers.deliverSupportReply({}, 8, "124", "رد");
assert.equal(rejected.status, "new");
assert.equal(rejectedDb.row.status, "new");

const uncertainDb = makeDb({ id: 9, telegram_id: "125", status: "new" });
const uncertainHelpers = factory(uncertainDb.database, async () => { throw new Error("network timeout"); }, fixedNow, noLog, esc, 3500);
const uncertain = await uncertainHelpers.deliverSupportReply({}, 9, "125", "رد");
assert.equal(uncertain.status, "reply_uncertain");
assert.equal(uncertainDb.row.status, "reply_uncertain");

const conflictDb = makeDb({ id: 10, telegram_id: "126", status: "reply_sending" });
let conflictSends = 0;
const conflictHelpers = factory(conflictDb.database, async () => { conflictSends++; }, fixedNow, noLog, esc, 3500);
const conflict = await conflictHelpers.deliverSupportReply({}, 10, "126", "رد");
assert.equal(conflict.status, "conflict");
assert.equal(conflictSends, 0);

const scheduledStart = source.indexOf("async scheduled(event, env, ctx)");
const scheduledEnd = source.indexOf("\n  }\n};", scheduledStart);
const scheduled = source.slice(scheduledStart, scheduledEnd);
assert.match(scheduled, /recoverStaleSupportReplyClaims/);
assert.match(source, /reply_started_at TEXT NOT NULL DEFAULT ''/);
assert.match(source, /reply_error TEXT NOT NULL DEFAULT ''/);
assert.match(source, /status IN \('new','reply_sending','reply_uncertain'\)/);
assert.match(source, /await deliverSupportReply\(env,supportId,telegramId,reply\)/);

console.log("PASS: support replies are claimed once, marked replied only after Telegram success, and ambiguous delivery is surfaced for manual verification.");
