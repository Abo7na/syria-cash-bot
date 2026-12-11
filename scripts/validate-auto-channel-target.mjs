import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
const start = source.indexOf('if(admin&&text&&st.state==="admin_auto_channel_target")');
const end = source.indexOf('if((st.state==="admin_raffle_create"', start + 10);
assert.notEqual(start, -1, "Missing automatic channel target handler");
assert.notEqual(end, -1, "Missing end of automatic channel target handler");
const handler = source.slice(start, end);

assert.ok(handler.includes("/^-100\\d{6,}$/"), "Numeric channel ID must use a real digit matcher and anchors");
assert.doesNotMatch(handler, /\\\\d\{6,\}/, "A doubled backslash would match a literal backslash instead of digits");
const channelId = /^-100\d{6,}$/;
assert.equal(channelId.test("-1001234567890"), true);
assert.equal(channelId.test("-10012345"), false);
assert.equal(channelId.test("-1001234567890x"), false);
assert.equal(channelId.test("@MyChannel"), false);

console.log("PASS: automatic bulletin target accepts valid numeric Telegram channel IDs and rejects malformed IDs.");
