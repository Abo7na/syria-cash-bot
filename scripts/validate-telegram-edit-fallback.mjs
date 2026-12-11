import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
const start = source.indexOf("function isTelegramEditFallbackError(error)");
const end = source.indexOf("\nasync function edit(", start);
assert.notEqual(start, -1, "Missing Telegram edit fallback classifier");
assert.notEqual(end, -1, "Missing edit function after fallback classifier");

const helper = source.slice(start, end);
const classify = new Function(`${helper}; return isTelegramEditFallbackError;`)();

assert.equal(classify({ code: 400, message: "Bad Request: message to edit not found" }), true);
assert.equal(classify({ code: 400, message: "Bad Request: message can't be edited" }), true);
assert.equal(classify({ code: 400, message: "Bad Request: chat not found" }), false);
assert.equal(classify({ code: 429, message: "Too Many Requests: retry after 10" }), false);
assert.equal(classify({ code: 500, message: "Internal Server Error" }), false);
assert.equal(classify({ code: 503, message: "Service Unavailable" }), false);

const editStart = source.indexOf("async function edit(", end);
const editEnd = source.indexOf("\nasync function answerCallback", editStart);
const edit = source.slice(editStart, editEnd);
assert.match(edit, /message is not modified/);
assert.match(edit, /isTelegramEditFallbackError\(e\).*return send/);
assert.match(edit, /throw e;/);

console.log("PASS: Telegram edit fallback is limited to permanent editability errors; transient/API failures propagate.");
