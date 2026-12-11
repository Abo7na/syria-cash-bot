import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
const resetApi = source.slice(source.indexOf('sub === "/db/reset"'), source.indexOf('sub === "/fluct/toggle"'));
assert.match(resetApi, /return json\([\s\S]*?423\)/, "Web reset endpoint must fail closed with HTTP 423");
assert.doesNotMatch(resetApi, /resetOperationalDatabase\s*\(/, "Web reset endpoint must not call destructive reset");
const resetTelegram = source.slice(source.indexOf('if (data === "adm_reset_db_execute")'), source.indexOf('if (data === "adm_logs")'));
assert.doesNotMatch(resetTelegram, /resetOperationalDatabase\s*\(/, "Telegram reset callback must not call destructive reset");
assert.match(resetTelegram, /معطّل مؤقتاً لأسباب أمنية/, "Telegram admin must receive explicit disabled notice");
const resetHelperStart = source.indexOf("async function resetOperationalDatabase(env)");
const resetHelperEnd = source.indexOf("\nfunction adminActionLabel", resetHelperStart);
assert.notEqual(resetHelperStart, -1);
assert.notEqual(resetHelperEnd, -1);
const resetHelper = source.slice(resetHelperStart, resetHelperEnd);
assert.doesNotMatch(resetHelper, /"admin_logs"/, "Reset helper must preserve historical admin logs");
const workflow = await readFile(new URL("../.github/workflows/deploy.yml", import.meta.url), "utf8");
assert.match(workflow, /deploy:[\s\S]*?if:\s*github\.ref == ['"]refs\/heads\/main['"]/, "Production deploy job must be restricted to main");
console.log("Database reset fail-closed and production deploy branch guard: PASS");
