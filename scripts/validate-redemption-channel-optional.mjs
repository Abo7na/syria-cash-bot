import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
const start = source.indexOf("async function processPointsRedemptionAudit(env)");
const end = source.indexOf("\nasync function ", start + 10);
assert.notEqual(start, -1, "Missing redemption audit processor");
assert.notEqual(end, -1, "Missing end of redemption audit processor");
const processor = source.slice(start, end);
const noChannel = processor.indexOf('if(!channel)return;');
const dueQuery = processor.indexOf("SELECT * FROM points_redemption_audit");
assert.ok(noChannel >= 0 && dueQuery > noChannel, "No-channel mode must exit before mutating or consuming queued audit rows");

assert.match(source, /إعداد القناة اختياري/);
assert.match(source, /تُحفظ الصورة وتبقى بانتظار ربط الإدارة للقناة قبل النشر/);
assert.match(source, /سيُنشر سجل العملية باسمك وبدون صورة بعد ربط قناة السجل/);

console.log("PASS: redemption audit channel is explicitly optional; queued proof records remain untouched until a channel is configured.");
