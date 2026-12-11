import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
const start = source.indexOf("async function readPngBodyLimited(request, maxBytes)");
const end = source.indexOf("\nfunction boundedText(", start);
assert.notEqual(start, -1, "Missing bounded PNG reader");
assert.notEqual(end, -1, "Missing end of bounded PNG reader");
const helper = source.slice(start, end);
const readPng = new Function(`${helper}; return readPngBodyLimited;`)();

const png = Uint8Array.from([
  137,80,78,71,13,10,26,10, 0,0,0,13, 73,72,68,82,
  0,0,0,1, 0,0,0,1, 8,6,0,0,0, 0,0,0,0
]);
const request = (bytes, type = "image/png", extra = {}) => new Request("https://example.test/upload", {
  method: "POST",
  headers: { "content-type": type, ...extra },
  body: bytes
});

const valid = await readPng(request(png), 1500000);
assert.equal(valid.ok, true, "Valid PNG must be accepted");
assert.equal(valid.bytes.byteLength, 33);

const wrongSignature = new Uint8Array(png);
wrongSignature[0] = 0;
assert.equal((await readPng(request(wrongSignature), 1500000)).ok, false);
assert.equal((await readPng(request(png, "image/jpeg"), 1500000)).status, 400);
assert.equal((await readPng(request(png), 32)).status, 413);
assert.equal((await readPng(request(png, "image/png", { "content-length": "1500001" }), 1500000)).status, 413);
assert.equal((await readPng(request(png, "image/png", { "content-length": "" }), 1500000)).status, 400);

const downloadStart = source.indexOf('if(receiptDownloadMatch && request.method==="POST")');
const downloadEnd = source.indexOf('if(receiptFileMatch && request.method==="GET")', downloadStart);
const download = source.slice(downloadStart, downloadEnd);
assert.ok(download.indexOf("SELECT token FROM receipt_tokens") < download.indexOf("readPngBodyLimited"), "Download token must be validated before reading bytes");
assert.doesNotMatch(download, /request\.arrayBuffer\(\)/);
assert.doesNotMatch(download, /ON CONFLICT\(token\) DO UPDATE/);
assert.match(download, /NOT EXISTS\(SELECT 1 FROM receipt_downloads WHERE token=\?\)/);

const sendStart = source.indexOf('if(receiptMatch && request.method==="POST")');
const sendEnd = source.indexOf("const waMatch", sendStart);
const send = source.slice(sendStart, sendEnd);
assert.ok(send.indexOf("SELECT telegram_id FROM receipt_tokens") < send.indexOf("readPngBodyLimited"), "Send token must be validated before reading bytes");
assert.doesNotMatch(send, /request\.arrayBuffer\(\)/);
assert.match(send, /sent_at IS NULL AND expires_at>\?/);

console.log("PASS: receipt uploads validate tokens first, stream within limits, verify PNG structure, and prevent token overwrite.");
