import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

function section(start, end) {
  const a = source.indexOf(start);
  assert.notEqual(a, -1, `missing section: ${start}`);
  const b = source.indexOf(end, a + start.length);
  assert.notEqual(b, -1, `missing section end: ${end}`);
  return source.slice(a, b);
}

const notification = section("async function sendRaffleWinnerNotifications", "function raffleAdminFilterMenu");
assert.match(notification, /notification_error NOT LIKE 'uncertain:%'/);
assert.match(notification, /notification_error\s*=\?/);
assert.match(notification, /"uncertain:"\+String\(e\?\.message\|\|e\)/);
assert.match(notification, /notification_sent_at=\?/);
assert.match(notification, /notification_status='sent'/);

const claimSubmit = section('if(st.state==="prize_claim_input" && text)', 'if(st.state==="admin_raffle_filter_date"');
assert.match(claimSubmit, /claimResults=await database\(env\)\.batch/);
assert.match(claimSubmit, /claimResults\?\.\[0\]\?\.meta\?\.changes/);
assert.match(claimSubmit, /claimResults\?\.\[1\]\?\.meta\?\.changes/);

const deliveryNote = section('if(st.state==="admin_prize_delivery_note" && admin && text)', 'if(st.state==="raffle_buy_quantity" && text)');
assert.match(deliveryNote, /deliveryResults=await database\(env\)\.batch/);
assert.match(deliveryNote, /deliveryResults\?\.\[0\]\?\.meta\?\.changes/);
assert.match(deliveryNote, /deliveryResults\?\.\[1\]\?\.meta\?\.changes/);
assert.ok(deliveryNote.indexOf("deliveryResults") < deliveryNote.indexOf("send(env,ent.telegram_id"));

const claimAccept = section('const claimAcceptMatch=data.match', 'const claimRejectMatch=data.match');
assert.match(claimAccept, /acceptResults=await database\(env\)\.batch/);
assert.match(claimAccept, /acceptResults\?\.\[0\]\?\.meta\?\.changes/);
assert.match(claimAccept, /acceptResults\?\.\[1\]\?\.meta\?\.changes/);
assert.ok(claimAccept.indexOf("acceptResults") < claimAccept.indexOf("send(env,claim.telegram_id"));

const claimReject = section('const claimRejectMatch=data.match', 'const deliverMatch=data.match');
assert.match(claimReject, /rejectResults=await database\(env\)\.batch/);
assert.match(claimReject, /rejectResults\?\.\[0\]\?\.meta\?\.changes/);
assert.match(claimReject, /rejectResults\?\.\[1\]\?\.meta\?\.changes/);
assert.ok(claimReject.indexOf("rejectResults") < claimReject.indexOf("send(env,claim.telegram_id"));

console.log("Prize transition and uncertain-notification guards: OK");
