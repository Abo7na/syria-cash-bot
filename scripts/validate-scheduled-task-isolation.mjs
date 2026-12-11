import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
const helperStart = source.indexOf("async function runScheduledTask(name, task)");
const helperEnd = source.indexOf("\nexport default", helperStart);
assert.notEqual(helperStart, -1, "Missing scheduled task isolation helper");
assert.notEqual(helperEnd, -1, "Missing export after scheduled task helper");
const helper = source.slice(helperStart, helperEnd);
const runScheduledTask = new Function("console", `${helper}; return runScheduledTask;`)({ error() {} });

const order = [];
const failed = await runScheduledTask("fails", async () => {
  order.push("failed-task");
  throw new Error("expected test failure");
});
const succeeded = await runScheduledTask("continues", async () => {
  order.push("next-task");
});
assert.equal(failed, false);
assert.equal(succeeded, true);
assert.deepEqual(order, ["failed-task", "next-task"]);

const scheduledStart = source.indexOf("async scheduled(event, env, ctx)");
const scheduledEnd = source.indexOf("\n  }\n};", scheduledStart);
assert.notEqual(scheduledStart, -1, "Missing scheduled handler");
const scheduled = source.slice(scheduledStart, scheduledEnd);
const tasks = [
  "recoverStaleAdApprovals",
  "syncSafe",
  "processBroadcastJobs",
  "processRaffleDeadlineAnnouncements",
  "processPointsRedemptionAudit",
  "processAutomaticChannelMessages"
];
let last = -1;
for (const task of tasks) {
  const position = scheduled.indexOf(`runScheduledTask("${task}"`);
  assert.ok(position > last, `Task order changed or task is not isolated: ${task}`);
  last = position;
}
assert.ok(scheduled.indexOf("await init(env)") < scheduled.indexOf('runScheduledTask("recoverStaleAdApprovals"'));
assert.match(scheduled, /scheduled initialization failed/);

console.log("PASS: scheduled task failures are isolated and later tasks continue in their original order.");
