import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

function section(start, end) {
  const from = source.indexOf(start);
  assert.notEqual(from, -1, `Missing source marker: ${start}`);
  const to = source.indexOf(end, from + start.length);
  assert.notEqual(to, -1, `Missing end marker: ${end}`);
  return source.slice(from, to);
}

const price = section("async function pointsPrice(env)", "async function adminPointsView(env)");
assert.match(price, /setting\(env,"points_price_syp","0"\)/);
assert.match(price, /setting\(env,"points_price_points","0"\)/);

const wizard = section("async function adminPointsConfigWizardView(env, d)", "async function applyAdminPointsAdjustment");
assert.match(wizard, /topup\?\["rate","minimum"\]:\["minimum","maximum"\]/);
assert.match(wizard, /السعر الموحد/);

const redemptionSetup = section('if(data==="adm_points_redemption_config")', 'if(data==="adm_points_redemption_toggle")');
assert.doesNotMatch(redemptionSetup, /points_per_currency_unit/);
assert.match(redemptionSetup, /baseline:\{minimum,maximum\}/);

const redemptionSave = section('if(data==="adm_pcfg_confirm")', 'if (data === "adm_points_topup_toggle")');
assert.doesNotMatch(redemptionSave, /points_per_currency_unit/);
assert.match(redemptionSave, /points_min_redemption/);
assert.match(redemptionSave, /points_max_redemption/);


const redemptionToggle = section('if(data==="adm_points_redemption_toggle")', 'if(data.startsWith("adm_pts_service_cancel_"))');
assert.match(redemptionToggle, /SELECT COUNT\(\*\) AS count FROM payout_methods WHERE is_enabled=1/);

const serviceConfirm = section('if(data.startsWith("adm_pts_service_confirm_"))', 'if(data==="adm_points_redemptions")');
assert.match(serviceConfirm, /UPDATE settings SET value='1'.*EXISTS\(SELECT 1 FROM payout_methods WHERE is_enabled=1\)/s);

const payoutDelete = section('if(data==="adm_payout_delete_confirm")', 'if(data==="adm_payout_method_edit_confirm")');
assert.match(payoutDelete, /COUNT\(\*\) FROM payout_methods WHERE is_enabled=1/);

const payoutToggle = section('const pmt=data.match', 'if(data==="adm_payout_method_confirm")');
assert.match(payoutToggle, /COUNT\(\*\) FROM payout_methods WHERE is_enabled=1/);

console.log("PASS: unified points pricing and payout-method activation guards.");
