const APP = "Syria Cash";
const VERSION = "8.6.3-sham-exchange-dev";
const DEFAULT_ADMIN_PATH = "/admin-panel";
const DEFAULT_ADMIN_CMD = "/adminpanel";
const API = "https://lirascope.syria-cloud.sy/api/v1";
const SYNC_MINUTES = 10;
const SHAM_CURRENCIES = Object.freeze(["USD", "TRY", "SYP"]);
const SHAM_FEE_PER_100_USD = 1;
const CHANNEL_DEFAULT = "https://t.me/DCo_Sy";
const SYRIA_TZ = "Asia/Damascus";
const STATE_TTL_MS = 30 * 60 * 1000;
const BROADCAST_MAX_MS = 18000;

const MAX_WEBHOOK_BODY_BYTES = 1024 * 1024;
const MAX_ADMIN_BODY_BYTES = 64 * 1024;
const MAX_BROADCAST_CHARS = 4000;
const MAX_FAQ_FIELD_CHARS = 1500;
const MAX_SUPPORT_REPLY_CHARS = 3500;

async function readJsonBodyLimited(request, maxBytes) {
  const declaredHeader = request.headers.get("content-length");
  if (declaredHeader !== null) {
    const declared = Number(declaredHeader);
    if (!Number.isFinite(declared) || declared < 0) {
      return { ok: false, status: 400, error: "ترويسة حجم الطلب غير صالحة." };
    }
    if (declared > maxBytes) {
      try { await request.body?.cancel(); } catch {}
      return { ok: false, status: 413, error: "حجم الطلب أكبر من الحد المسموح." };
    }
  }

  if (!request.body) return { ok: true, value: {} };
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        try { await reader.cancel("request body too large"); } catch {}
        return { ok: false, status: 413, error: "حجم الطلب أكبر من الحد المسموح." };
      }
      chunks.push(value);
    }
  } catch {
    try { await reader.cancel(); } catch {}
    return { ok: false, status: 400, error: "تعذر قراءة الطلب." };
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let raw;
  try { raw = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { return { ok: false, status: 400, error: "ترميز الطلب غير صالح." }; }
  if (!raw.trim()) return { ok: true, value: {} };

  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return { ok: false, status: 400, error: "صيغة JSON غير صالحة." };
    }
    return { ok: true, value };
  } catch {
    return { ok: false, status: 400, error: "صيغة JSON غير صالحة." };
  }
}

function boundedText(value, maxChars, { trim = true } = {}) {
  const text = String(value ?? "");
  const normalized = trim ? text.trim() : text;
  return normalized.length <= maxChars ? normalized : null;
}


function getAdminPath(env) {
  const raw = String(env?.ADMIN_PATH || DEFAULT_ADMIN_PATH).trim();
  const withSlash = raw.startsWith("/") ? raw : `/${raw}`;
  return withSlash.replace(/\/+$/, "") || DEFAULT_ADMIN_PATH;
}

function getAdminCmd(env) {
  const raw = String(env?.ADMIN_CMD || DEFAULT_ADMIN_CMD).trim();
  return raw.startsWith("/") ? raw : `/${raw}`;
}

const CURRENCIES = {
  USD:["الدولار الأمريكي","US Dollar","🇺🇸"],
  EUR:["اليورو","Euro","🇪🇺"],
  TRY:["الليرة التركية","Turkish Lira","🇹🇷"],
  SAR:["الريال السعودي","Saudi Riyal","🇸🇦"],
  KWD:["الدينار الكويتي","Kuwaiti Dinar","🇰🇼"],
  AED:["الدرهم الإماراتي","UAE Dirham","🇦🇪"],
  EGP:["الجنيه المصري","Egyptian Pound","🇪🇬"],
  GBP:["الجنيه الإسترليني","British Pound","🇬🇧"],
  JOD:["الدينار الأردني","Jordanian Dinar","🇯🇴"],
  QAR:["الريال القطري","Qatari Riyal","🇶🇦"],
  IQD:["الدينار العراقي","Iraqi Dinar","🇮🇶"],
  BHD:["البحريني","Bahraini Dinar","🇧🇭"],
  OMR:["الريال العماني","Omani Rial","🇴🇲"],
  CHF:["الفرنك السويسري","Swiss Franc","🇨🇭"],
  CAD:["الدولار الكندي","Canadian Dollar","🇨🇦"],
  AUD:["الدولار الأسترالي","Australian Dollar","🇦🇺"],
  RUB:["الروبل الروسي","Russian Ruble","🇷🇺"],
  SEK:["الكرونة السويدية","Swedish Krona","🇸🇪"],
  NOK:["الكرونة النرويجية","Norwegian Krone","🇳🇴"],
  DKK:["الكرونة الدنماركية","Danish Krone","🇩🇰"],
  CNY:["اليوان الصيني","Chinese Yuan","🇨🇳"],
  INR:["الروبية الهندية","Indian Rupee","🇮🇳"],
  LYD:["الدينار الليبي","Libyan Dinar","🇱🇾"],
  MAD:["الدرهم المغربي","Moroccan Dirham","🇲🇦"],
  TND:["الدينار التونسي","Tunisian Dinar","🇹🇳"],
  ZAR:["الراند الجنوب أفريقي","South African Rand","🇿🇦"],
  BRL:["الريال البرازيلي","Brazilian Real","🇧🇷"],
  SGD:["الدولار السنغافوري","Singapore Dollar","🇸🇬"]
};

const MAIN_CODES = ["USD","SAR","TRY","KWD"];
const KARATS = [24,22,21,18,14];

const FEATURES = {
  rates: ["أسعار العملات", "Main rates", "feat_rates"],
  gold: ["أسعار الذهب", "Gold prices", "feat_gold"],
  calc: ["حاسبة العملات", "Currency calculator", "feat_calc"],
  goldcalc: ["حاسبة الذهب", "Gold calculator", "feat_goldcalc"],
  sham_exchange: ["تصريف شام كاش", "Sham Cash Exchange", "feat_sham_exchange"],
  alerts: ["التنبيهات", "Price Alerts", "feat_alerts"],
  ads: ["الإعلانات الممولة", "Sponsored Ads", "feat_ads"],
  make_bot: ["اطلب صناعة بوت", "Order custom bot", "feat_make_bot"],
  my_bots: ["بوتاتي", "My bots", "feat_my_bots"],
  allrates: ["باقي العملات", "More currencies", "feat_allrates"],
  faq: ["الأسئلة الشائعة", "FAQ", "feat_faq"],
  support: ["رسالة دعم", "Send support", "feat_support"],
  contact: ["التواصل مع الإدارة", "Contact admin", "feat_contact"],
  support_bot: ["دعم البوت", "Support bot", "feat_support_bot"],
  refresh: ["تحديث الأسعار", "Update prices", "feat_refresh"],
  language: ["تغيير اللغة", "Language", "feat_language"],
  share: ["مشاركة البوت", "Share bot", "feat_share"],
  channel: ["القناة الرسمية", "Official Channel", "feat_channel"],
  referrals: ["دعوة الأصدقاء", "Invite friends", "feat_referrals"]
};

let DB_INITIALIZED = false;
let DB_INIT_PROMISE = null;
const SETTINGS_CACHE = new Map();
const SETTINGS_TTL_MS = 3000;

const SCHEMA = [
`CREATE TABLE IF NOT EXISTS receipt_tokens (
 token TEXT PRIMARY KEY,
 telegram_id TEXT NOT NULL,
 receipt_json TEXT NOT NULL,
 expires_at TEXT NOT NULL,
 sent_at TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`,
`CREATE TABLE IF NOT EXISTS receipt_downloads (
 token TEXT PRIMARY KEY,
 image_png BLOB NOT NULL,
 expires_at TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`,
`CREATE TABLE IF NOT EXISTS users (
 telegram_id TEXT PRIMARY KEY,
 username TEXT,
 first_name TEXT,
 language TEXT NOT NULL DEFAULT 'ar',
 is_banned INTEGER NOT NULL DEFAULT 0,
 ban_reason TEXT NOT NULL DEFAULT '',
 banned_at TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 last_seen TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`,
`CREATE TABLE IF NOT EXISTS exchange_rates (
 currency_code TEXT PRIMARY KEY,
 name_ar TEXT NOT NULL,
 name_en TEXT NOT NULL,
 buy REAL NOT NULL,
 sell REAL NOT NULL,
 source TEXT NOT NULL,
 updated_at TEXT NOT NULL
)`,
`CREATE TABLE IF NOT EXISTS gold_prices (
 karat INTEGER PRIMARY KEY,
 price_syp REAL NOT NULL,
 price_usd REAL NOT NULL,
 change_24h REAL,
 updated_at TEXT NOT NULL
)`,
`CREATE TABLE IF NOT EXISTS gold_ounce (
 id INTEGER PRIMARY KEY CHECK(id=1),
 price_usd REAL NOT NULL,
 change_24h REAL,
 updated_at TEXT NOT NULL
)`,
`CREATE TABLE IF NOT EXISTS settings (
 key TEXT PRIMARY KEY,
 value TEXT NOT NULL,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`,
`CREATE TABLE IF NOT EXISTS whatsapp_share_links (
 token TEXT PRIMARY KEY,
 message TEXT NOT NULL,
 expires_at TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`,
`CREATE TABLE IF NOT EXISTS admin_logs (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 admin_id TEXT,
 action TEXT NOT NULL,
 details TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`,
`CREATE TABLE IF NOT EXISTS admin_auth_limits (
 ip_hash TEXT PRIMARY KEY,
 window_start TEXT NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`,
`CREATE TABLE IF NOT EXISTS user_states (
 telegram_id TEXT PRIMARY KEY,
 state TEXT NOT NULL,
 data TEXT NOT NULL DEFAULT '{}',
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`,
`CREATE TABLE IF NOT EXISTS user_activity (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 telegram_id TEXT NOT NULL,
 action TEXT NOT NULL,
 details TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`,
`CREATE TABLE IF NOT EXISTS user_favorite_services (
 telegram_id TEXT NOT NULL,
 service_key TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(telegram_id,service_key)
)`,
`CREATE INDEX IF NOT EXISTS idx_user_favorites_user ON user_favorite_services(telegram_id)`,
`CREATE TABLE IF NOT EXISTS price_alerts (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 telegram_id TEXT NOT NULL,
 currency_code TEXT NOT NULL,
 target_price REAL NOT NULL,
 direction TEXT NOT NULL,
 active INTEGER NOT NULL DEFAULT 1,
 triggered_at TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`,
`CREATE TABLE IF NOT EXISTS support_messages (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 telegram_id TEXT NOT NULL,
 message TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'new',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`,
`CREATE TABLE IF NOT EXISTS faq (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 question_ar TEXT NOT NULL,
 answer_ar TEXT NOT NULL,
 question_en TEXT NOT NULL DEFAULT '',
 answer_en TEXT NOT NULL DEFAULT '',
 active INTEGER NOT NULL DEFAULT 1
)`,
`CREATE TABLE IF NOT EXISTS ad_plans (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 label TEXT NOT NULL,
 duration_hours INTEGER NOT NULL,
 price_text TEXT NOT NULL,
 active INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`,
`CREATE TABLE IF NOT EXISTS ad_requests (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 telegram_id TEXT NOT NULL,
 plan_id INTEGER,
 duration_label TEXT NOT NULL,
 duration_hours INTEGER NOT NULL,
 price_text TEXT NOT NULL,
 price_amount REAL,
 price_currency TEXT NOT NULL DEFAULT '',
 ad_text TEXT NOT NULL,
 ad_url TEXT NOT NULL DEFAULT '',
 phone TEXT NOT NULL DEFAULT '',
 latitude REAL,
 longitude REAL,
 photos_json TEXT NOT NULL DEFAULT '[]',
 extra_msg_ids_json TEXT NOT NULL DEFAULT '[]',
 channel_msg_id INTEGER,
 post_url TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'pending',
 starts_at TEXT,
 expires_at TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`,
`CREATE TABLE IF NOT EXISTS broadcast_jobs (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 kind TEXT NOT NULL DEFAULT 'admin_broadcast',
 ad_request_id INTEGER,
 message_html TEXT NOT NULL,
 photo_file_id TEXT NOT NULL DEFAULT '',
 extra_photos_json TEXT NOT NULL DEFAULT '[]',
 keyboard_json TEXT,
 cursor_id TEXT NOT NULL DEFAULT '',
 total_targets INTEGER NOT NULL DEFAULT 0,
 sent_count INTEGER NOT NULL DEFAULT 0,
 blocked_count INTEGER NOT NULL DEFAULT 0,
 failed_count INTEGER NOT NULL DEFAULT 0,
 channel_sent INTEGER NOT NULL DEFAULT 0,
 status TEXT NOT NULL DEFAULT 'queued',
 last_error TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 completed_at TEXT
)`,
`CREATE TABLE IF NOT EXISTS broadcast_deliveries (
 job_id INTEGER NOT NULL,
 telegram_id TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending',
 attempts INTEGER NOT NULL DEFAULT 0,
 last_error TEXT NOT NULL DEFAULT '',
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(job_id, telegram_id)
)`,
`CREATE INDEX IF NOT EXISTS idx_broadcast_deliveries_status ON broadcast_deliveries(job_id, status)`,
`CREATE TABLE IF NOT EXISTS my_bots (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 name TEXT NOT NULL,
 username_or_url TEXT NOT NULL,
 description TEXT NOT NULL DEFAULT '',
 active INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`,
`CREATE TABLE IF NOT EXISTS sham_exchanges (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 telegram_id TEXT NOT NULL,
 username TEXT NOT NULL DEFAULT '',
 currency_code TEXT NOT NULL,
 sent_amount TEXT NOT NULL,
 tx_id TEXT NOT NULL,
 recipient_info TEXT NOT NULL DEFAULT '',
 delivered_amount TEXT NOT NULL DEFAULT '',
 admin_note TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'pending',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 completed_at TEXT
)`,
`CREATE INDEX IF NOT EXISTS idx_price_alerts_active ON price_alerts(active, currency_code)`,
`CREATE INDEX IF NOT EXISTS idx_price_alerts_user ON price_alerts(telegram_id, active)`,
`CREATE INDEX IF NOT EXISTS idx_ad_requests_status_exp ON ad_requests(status, expires_at)`,
`CREATE INDEX IF NOT EXISTS idx_ad_requests_user ON ad_requests(telegram_id)`,
`CREATE INDEX IF NOT EXISTS idx_broadcast_jobs_status ON broadcast_jobs(status, id)`,
`CREATE INDEX IF NOT EXISTS idx_sham_exchanges_status ON sham_exchanges(status)`,
`CREATE INDEX IF NOT EXISTS idx_sham_exchanges_user ON sham_exchanges(telegram_id)`,
`CREATE INDEX IF NOT EXISTS idx_users_last_seen ON users(last_seen)`,

`CREATE TABLE IF NOT EXISTS points_accounts (
 telegram_id TEXT PRIMARY KEY,
 cached_balance INTEGER NOT NULL DEFAULT 0 CHECK(cached_balance >= 0),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`,
`CREATE TABLE IF NOT EXISTS points_ledger (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 telegram_id TEXT NOT NULL,
 amount_signed INTEGER NOT NULL CHECK(amount_signed <> 0),
 operation_type TEXT NOT NULL,
 source_type TEXT NOT NULL DEFAULT '',
 source_id TEXT NOT NULL DEFAULT '',
 customer_description TEXT NOT NULL DEFAULT '',
 admin_reason TEXT NOT NULL DEFAULT '',
 admin_id TEXT NOT NULL DEFAULT '',
 idempotency_key TEXT NOT NULL UNIQUE,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`,
`CREATE TABLE IF NOT EXISTS referrals (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 inviter_telegram_id TEXT NOT NULL,
 invited_telegram_id TEXT NOT NULL UNIQUE,
 referral_code TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'registered',
 reward_points INTEGER NOT NULL DEFAULT 0 CHECK(reward_points >= 0),
 qualified_at TEXT,
 rewarded_at TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(inviter_telegram_id <> invited_telegram_id)
)`,
`CREATE TABLE IF NOT EXISTS points_topups (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 telegram_id TEXT NOT NULL,
 package_id TEXT NOT NULL DEFAULT '',
 points_amount INTEGER NOT NULL CHECK(points_amount > 0),
 payment_amount REAL NOT NULL CHECK(payment_amount > 0),
 payment_currency TEXT NOT NULL DEFAULT 'SYP',
 transaction_reference TEXT NOT NULL DEFAULT '',
 proof_file_id TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'pending',
 admin_id TEXT NOT NULL DEFAULT '',
 admin_note TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 reviewed_at TEXT,
 ledger_entry_id INTEGER
)`,
`CREATE TABLE IF NOT EXISTS points_redemptions (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 telegram_id TEXT NOT NULL,
 points_amount INTEGER NOT NULL CHECK(points_amount > 0),
 payout_amount REAL NOT NULL CHECK(payout_amount > 0),
 payout_currency TEXT NOT NULL DEFAULT 'SYP',
 conversion_rate REAL NOT NULL CHECK(conversion_rate > 0),
 sham_cash_details TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'pending',
 admin_id TEXT NOT NULL DEFAULT '',
 admin_note TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 reviewed_at TEXT,
 paid_at TEXT,
 ledger_entry_id INTEGER,
 request_key TEXT NOT NULL DEFAULT '',
 payout_reference TEXT NOT NULL DEFAULT ''
)`,
`CREATE TABLE IF NOT EXISTS points_promo_codes (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 code TEXT NOT NULL COLLATE NOCASE UNIQUE,
 reward_points INTEGER NOT NULL CHECK(reward_points > 0),
 max_uses INTEGER NOT NULL CHECK(max_uses > 0),
 used_count INTEGER NOT NULL DEFAULT 0 CHECK(used_count >= 0),
 is_active INTEGER NOT NULL DEFAULT 1,
 created_by TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`,
`CREATE TABLE IF NOT EXISTS points_promo_redemptions (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 code_id INTEGER NOT NULL,
 telegram_id TEXT NOT NULL,
 reward_points INTEGER NOT NULL CHECK(reward_points > 0),
 ledger_entry_id INTEGER,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(code_id, telegram_id)
)`,
`CREATE INDEX IF NOT EXISTS idx_points_promo_codes_status ON points_promo_codes(is_active, id DESC)`,
`CREATE INDEX IF NOT EXISTS idx_points_promo_redemptions_user ON points_promo_redemptions(telegram_id, id DESC)`,
`CREATE TABLE IF NOT EXISTS raffles (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 title TEXT NOT NULL,
 description TEXT NOT NULL DEFAULT '',
 prize_json TEXT NOT NULL DEFAULT '{}',
 ticket_price_points INTEGER NOT NULL DEFAULT 0 CHECK(ticket_price_points >= 0),
 max_tickets_per_user INTEGER NOT NULL DEFAULT 0 CHECK(max_tickets_per_user >= 0),
 max_tickets_total INTEGER NOT NULL DEFAULT 0 CHECK(max_tickets_total >= 0),
 winner_count INTEGER NOT NULL DEFAULT 1 CHECK(winner_count > 0),
 prevent_repeat_winners INTEGER NOT NULL DEFAULT 1 CHECK(prevent_repeat_winners IN (0,1)),
 mode TEXT NOT NULL DEFAULT 'random',
 status TEXT NOT NULL DEFAULT 'draft',
 starts_at TEXT,
 ends_at TEXT,
 created_by TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 drawn_at TEXT,
 published_at TEXT,
 genuine_participant_count INTEGER NOT NULL DEFAULT 0 CHECK(genuine_participant_count >= 0),
 genuine_tickets_sold INTEGER NOT NULL DEFAULT 0 CHECK(genuine_tickets_sold >= 0),
 multi_ticket_buyer_count INTEGER NOT NULL DEFAULT 0 CHECK(multi_ticket_buyer_count >= 0),
 announcement_template TEXT NOT NULL DEFAULT '',
 show_participant_count INTEGER NOT NULL DEFAULT 1 CHECK(show_participant_count IN (0,1)),
 show_tickets_sold INTEGER NOT NULL DEFAULT 1 CHECK(show_tickets_sold IN (0,1)),
 show_multi_ticket_buyers INTEGER NOT NULL DEFAULT 0 CHECK(show_multi_ticket_buyers IN (0,1)),
 show_ticket_price INTEGER NOT NULL DEFAULT 1 CHECK(show_ticket_price IN (0,1)),
 show_prizes INTEGER NOT NULL DEFAULT 1 CHECK(show_prizes IN (0,1)),
 announcement_status TEXT NOT NULL DEFAULT 'draft' CHECK(announcement_status IN ('draft','previewed','published','failed')),
 channel_id TEXT NOT NULL DEFAULT '',
 channel_message_id INTEGER,
 announcement_previewed_at TEXT
)`,
`CREATE TABLE IF NOT EXISTS raffle_tickets (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 raffle_id INTEGER NOT NULL,
 telegram_id TEXT NOT NULL,
 ticket_number TEXT NOT NULL,
 points_cost INTEGER NOT NULL DEFAULT 0 CHECK(points_cost >= 0),
 ticket_type TEXT NOT NULL DEFAULT 'paid',
 is_test INTEGER NOT NULL DEFAULT 0,
 ledger_entry_id INTEGER,
 purchase_id INTEGER,
 notification_status TEXT NOT NULL DEFAULT 'pending' CHECK(notification_status IN ('pending','sent','failed','not_required')),
 notification_sent_at TEXT,
 notification_error TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(raffle_id, ticket_number)
)`,
`CREATE TABLE IF NOT EXISTS raffle_winners (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 raffle_id INTEGER NOT NULL,
 telegram_id TEXT NOT NULL,
 ticket_id INTEGER,
 prize_rank INTEGER NOT NULL DEFAULT 1,
 selection_method TEXT NOT NULL DEFAULT 'random',
 prize_id INTEGER,
 draw_id INTEGER,
 notification_status TEXT NOT NULL DEFAULT 'pending' CHECK(notification_status IN ('pending','sent','failed','not_required')),
 notification_sent_at TEXT,
 notification_error TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`,
`CREATE TABLE IF NOT EXISTS raffle_prizes (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 raffle_id INTEGER NOT NULL,
 prize_rank INTEGER NOT NULL CHECK(prize_rank > 0),
 title TEXT NOT NULL,
 description TEXT NOT NULL DEFAULT '',
 winner_count INTEGER NOT NULL DEFAULT 1 CHECK(winner_count > 0),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(raffle_id, prize_rank)
)`,
`CREATE TABLE IF NOT EXISTS raffle_purchases (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 raffle_id INTEGER NOT NULL,
 telegram_id TEXT NOT NULL,
 request_key TEXT NOT NULL UNIQUE,
 ticket_count INTEGER NOT NULL CHECK(ticket_count > 0),
 unit_price_points INTEGER NOT NULL CHECK(unit_price_points >= 0),
 total_points INTEGER NOT NULL CHECK(total_points >= 0),
 ledger_entry_id INTEGER,
 status TEXT NOT NULL DEFAULT 'pending'
   CHECK(status IN ('pending','completed','failed','cancelled')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`,
`CREATE TABLE IF NOT EXISTS raffle_participants (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 raffle_id INTEGER NOT NULL,
 telegram_id TEXT NOT NULL,
 genuine_ticket_count INTEGER NOT NULL DEFAULT 0
   CHECK(genuine_ticket_count >= 0),
 first_purchase_at TEXT,
 last_purchase_at TEXT,
 UNIQUE(raffle_id, telegram_id)
)`,
`CREATE TABLE IF NOT EXISTS raffle_draws (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 raffle_id INTEGER NOT NULL,
 selection_method TEXT NOT NULL
   CHECK(selection_method IN ('random','admin_selected')),
 eligible_ticket_count INTEGER NOT NULL CHECK(eligible_ticket_count >= 0),
 winner_count INTEGER NOT NULL CHECK(winner_count > 0),
 selected_by TEXT,
 drawn_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 result_hash TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'finalized'
   CHECK(status IN ('draft','finalized','voided'))
)`,
`CREATE TABLE IF NOT EXISTS raffle_audit (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 raffle_id INTEGER NOT NULL,
 admin_id TEXT NOT NULL DEFAULT '',
 action TEXT NOT NULL,
 private_details TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`,
`CREATE TABLE IF NOT EXISTS raffle_stage_media (
 raffle_id INTEGER PRIMARY KEY,
 start_file_id TEXT NOT NULL DEFAULT '',
 end_file_id TEXT NOT NULL DEFAULT '',
 winners_file_id TEXT NOT NULL DEFAULT '',
 text_message_id INTEGER,
 media_message_id INTEGER,
 details_message_id INTEGER,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`,
`CREATE UNIQUE INDEX IF NOT EXISTS idx_points_topups_tx_unique ON points_topups(transaction_reference) WHERE transaction_reference <> ''`,
`CREATE INDEX IF NOT EXISTS idx_points_ledger_user ON points_ledger(telegram_id, id DESC)`,
`CREATE INDEX IF NOT EXISTS idx_referrals_inviter ON referrals(inviter_telegram_id, created_at DESC)`,
`CREATE INDEX IF NOT EXISTS idx_points_topups_status ON points_topups(status, id DESC)`,
`CREATE INDEX IF NOT EXISTS idx_points_redemptions_status ON points_redemptions(status, id DESC)`,
`CREATE INDEX IF NOT EXISTS idx_raffles_status ON raffles(status, id DESC)`,
`CREATE INDEX IF NOT EXISTS idx_raffle_tickets_raffle_user ON raffle_tickets(raffle_id, telegram_id)`,
`CREATE INDEX IF NOT EXISTS idx_raffle_tickets_production ON raffle_tickets(raffle_id, is_test, id)`,
`CREATE INDEX IF NOT EXISTS idx_raffle_prizes_campaign_rank ON raffle_prizes(raffle_id, prize_rank)`,
`CREATE INDEX IF NOT EXISTS idx_raffle_purchases_campaign_user ON raffle_purchases(raffle_id, telegram_id, id DESC)`,
`CREATE INDEX IF NOT EXISTS idx_raffle_purchases_status ON raffle_purchases(raffle_id, status, id)`,
`CREATE INDEX IF NOT EXISTS idx_raffle_participants_campaign_count ON raffle_participants(raffle_id, genuine_ticket_count DESC)`,
`CREATE INDEX IF NOT EXISTS idx_raffle_draws_campaign_date ON raffle_draws(raffle_id, drawn_at DESC)`,
`CREATE UNIQUE INDEX IF NOT EXISTS idx_raffle_draws_one_finalized ON raffle_draws(raffle_id) WHERE status = 'finalized'`,
`CREATE INDEX IF NOT EXISTS idx_raffle_winners_raffle ON raffle_winners(raffle_id, prize_rank, id)`,
`CREATE UNIQUE INDEX IF NOT EXISTS idx_raffle_winners_one_ticket_per_campaign ON raffle_winners(raffle_id, ticket_id) WHERE ticket_id IS NOT NULL`,
`CREATE INDEX IF NOT EXISTS idx_raffle_winners_notification ON raffle_winners(notification_status, id)`,
`CREATE INDEX IF NOT EXISTS idx_raffle_tickets_purchase ON raffle_tickets(purchase_id, id)`,
`CREATE INDEX IF NOT EXISTS idx_users_banned ON users(is_banned)`,
`CREATE TABLE IF NOT EXISTS wheel_prizes (id INTEGER PRIMARY KEY AUTOINCREMENT,label TEXT NOT NULL,points INTEGER NOT NULL DEFAULT 0 CHECK(points>=0),probability REAL NOT NULL DEFAULT 0 CHECK(probability>=0 AND probability<=100),active INTEGER NOT NULL DEFAULT 1,sort_order INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
`CREATE TABLE IF NOT EXISTS wheel_daily_usage (telegram_id TEXT NOT NULL,day_key TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(telegram_id,day_key))`,
`CREATE TABLE IF NOT EXISTS wheel_spins (id INTEGER PRIMARY KEY AUTOINCREMENT,telegram_id TEXT NOT NULL,prize_id INTEGER,prize_label TEXT NOT NULL,points_awarded INTEGER NOT NULL DEFAULT 0,spin_type TEXT NOT NULL,day_key TEXT NOT NULL,request_key TEXT NOT NULL UNIQUE,segment_index INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
`CREATE INDEX IF NOT EXISTS idx_wheel_spins_user ON wheel_spins(telegram_id,id DESC)`,
`CREATE TABLE IF NOT EXISTS scratch_prizes (id INTEGER PRIMARY KEY AUTOINCREMENT,label TEXT NOT NULL,points INTEGER NOT NULL DEFAULT 0 CHECK(points>=0),probability REAL NOT NULL DEFAULT 0 CHECK(probability>=0 AND probability<=100),active INTEGER NOT NULL DEFAULT 1,sort_order INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
`CREATE TABLE IF NOT EXISTS scratch_rounds (id INTEGER PRIMARY KEY AUTOINCREMENT,telegram_id TEXT NOT NULL,cost INTEGER NOT NULL CHECK(cost>=1),status TEXT NOT NULL DEFAULT 'creating' CHECK(status IN ('creating','open','revealed')),selected_card INTEGER,prize_id INTEGER,prize_label TEXT,points_awarded INTEGER NOT NULL DEFAULT 0 CHECK(points_awarded>=0),request_key TEXT NOT NULL UNIQUE,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,revealed_at TEXT)`,
`CREATE TABLE IF NOT EXISTS scratch_cards (round_id INTEGER NOT NULL,card_index INTEGER NOT NULL CHECK(card_index BETWEEN 0 AND 5),prize_id INTEGER,prize_label TEXT NOT NULL,points_awarded INTEGER NOT NULL DEFAULT 0 CHECK(points_awarded>=0),PRIMARY KEY(round_id,card_index),FOREIGN KEY(round_id) REFERENCES scratch_rounds(id) ON DELETE CASCADE)`,
`CREATE INDEX IF NOT EXISTS idx_scratch_rounds_user ON scratch_rounds(telegram_id,id DESC)`,
`CREATE INDEX IF NOT EXISTS idx_scratch_rounds_status ON scratch_rounds(status,id DESC)`,
`CREATE UNIQUE INDEX IF NOT EXISTS idx_scratch_one_open_round_per_user ON scratch_rounds(telegram_id) WHERE status='open'`,
 `CREATE TABLE IF NOT EXISTS golden_tree_spins (id INTEGER PRIMARY KEY AUTOINCREMENT,telegram_id TEXT NOT NULL,request_key TEXT NOT NULL UNIQUE,bet_points INTEGER NOT NULL,cost_points INTEGER NOT NULL,win_points INTEGER NOT NULL DEFAULT 0,grid_json TEXT NOT NULL,win_lines_json TEXT NOT NULL DEFAULT '[]',bonus_session_id INTEGER,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
 `CREATE INDEX IF NOT EXISTS idx_golden_tree_spins_user ON golden_tree_spins(telegram_id,id DESC)`,
 `CREATE TABLE IF NOT EXISTS golden_tree_bonus_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT,telegram_id TEXT NOT NULL,request_key TEXT NOT NULL UNIQUE,bet_points INTEGER NOT NULL,purchase_cost INTEGER NOT NULL,spins_total INTEGER NOT NULL,spins_remaining INTEGER NOT NULL,total_win INTEGER NOT NULL DEFAULT 0,status TEXT NOT NULL DEFAULT 'active',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
 `CREATE INDEX IF NOT EXISTS idx_golden_tree_bonus_user ON golden_tree_bonus_sessions(telegram_id,status,id DESC)`,
 `CREATE UNIQUE INDEX IF NOT EXISTS idx_golden_tree_one_active_bonus ON golden_tree_bonus_sessions(telegram_id) WHERE status='active' AND spins_remaining>0`
];


function wheelDayKey() {
  const p=new Intl.DateTimeFormat("en-CA",{timeZone:SYRIA_TZ,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
  const g=t=>p.find(x=>x.type===t)?.value||"";
  return g("year")+"-"+g("month")+"-"+g("day");
}
async function verifyWheelInitData(initData,botToken) {
  if(!initData||initData.length>8192||!botToken)return null;
  const params=new URLSearchParams(initData),hash=params.get("hash");
  if(!hash)return null;
  params.delete("hash");
  const authDate=Number(params.get("auth_date")||0);
  const age=Date.now()/1000-authDate;
  if(!Number.isSafeInteger(authDate)||age>86400||age< -30)return null;
  const check=[...params.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([k,v])=>k+"="+v).join("\n");
  const enc=new TextEncoder();
  const key1=await crypto.subtle.importKey("raw",enc.encode("WebAppData"),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const secret=await crypto.subtle.sign("HMAC",key1,enc.encode(botToken));
  const key2=await crypto.subtle.importKey("raw",secret,{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const digest=new Uint8Array(await crypto.subtle.sign("HMAC",key2,enc.encode(check)));
  const actual=[...digest].map(x=>x.toString(16).padStart(2,"0")).join("");
  if(!timingSafeEqualStr(actual,hash))return null;
  try { const u=JSON.parse(params.get("user")||"{}"); return /^\d{1,20}$/.test(String(u.id||""))?String(u.id):null; } catch { return null; }
}
function wheelCorsJson(data,status=200) {
  return new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
}
async function handleWheelState(request,env) {
  if((await setting(env,"wheel_enabled","0"))!=="1")return wheelCorsJson({ok:false,error:"Wheel disabled"},404);
  const parsed=await readJsonBodyLimited(request,12000);
  if(!parsed.ok)return wheelCorsJson({ok:false,error:parsed.error},parsed.status);
  const uid=await verifyWheelInitData(parsed.value.initData,env.BOT_TOKEN);
  if(!uid)return wheelCorsJson({ok:false,error:"Telegram authentication failed"},401);
  const user=await database(env).prepare("SELECT is_banned FROM users WHERE telegram_id=?").bind(uid).first();
  if(!user||Number(user.is_banned)===1)return wheelCorsJson({ok:false,error:"Account unavailable"},403);
  const [account,prizes,lastFreeSpin]=await Promise.all([
    database(env).prepare("SELECT cached_balance FROM points_accounts WHERE telegram_id=?").bind(uid).first(),
    database(env).prepare("SELECT id,label,points,probability FROM wheel_prizes WHERE active=1 AND probability>0 ORDER BY sort_order,id").all(),
    database(env).prepare("SELECT created_at FROM wheel_spins WHERE telegram_id=? AND spin_type='free' ORDER BY id DESC LIMIT 1").bind(uid).first()
  ]);
  const lastFreeAt=lastFreeSpin?.created_at?Date.parse(String(lastFreeSpin.created_at).replace(" ","T")+"Z"):NaN;
  const freeNextAt=Number.isFinite(lastFreeAt)?new Date(lastFreeAt+24*60*60*1000).toISOString():null;
  const freeEnabled=(await setting(env,"wheel_daily_free_enabled","1"))==="1";
  const freeAvailable=freeEnabled&&(!freeNextAt||Date.now()>=Date.parse(freeNextAt));
  const activePrizes=prizes.results||[];
  const prizeUnits=activePrizes.map(p=>Math.round(Number(p.probability)*100));
  const totalUnits=prizeUnits.reduce((n,v)=>n+v,0);
  if(totalUnits>10000)return wheelCorsJson({ok:false,error:"إعدادات نسب الجوائز غير صحيحة؛ مجموعها يتجاوز 100%."},409);
  const segments=[...activePrizes.map((p,i)=>({...p,probability:prizeUnits[i]/100})),...(totalUnits<10000?[{id:null,label:"حظ أوفر",points:0,probability:(10000-totalUnits)/100}]:[])];
  return wheelCorsJson({ok:true,balance:Number(account?.cached_balance||0),freeAvailable,freeNextAt:freeEnabled&&!freeAvailable?freeNextAt:null,extraCost:Number(await setting(env,"wheel_extra_spin_cost","10")),prizes:activePrizes,segments});
}
async function handleWheelSpin(request,env) {
  if((await setting(env,"wheel_enabled","0"))!=="1")return wheelCorsJson({ok:false,error:"Wheel disabled"},404);
  const parsed=await readJsonBodyLimited(request,12000);
  if(!parsed.ok)return wheelCorsJson({ok:false,error:parsed.error},parsed.status);
  const body=parsed.value;
  const uid=await verifyWheelInitData(body.initData,env.BOT_TOKEN);
  if(!uid)return wheelCorsJson({ok:false,error:"Telegram authentication failed"},401);
  const user=await database(env).prepare("SELECT is_banned FROM users WHERE telegram_id=?").bind(uid).first();
  if(!user||Number(user.is_banned)===1)return wheelCorsJson({ok:false,error:"Account unavailable"},403);
  const requestKey=String(body.requestKey||"");
  if(!/^[a-f0-9-]{20,64}$/i.test(requestKey))return wheelCorsJson({ok:false,error:"Invalid request key"},400);
  const existing=await database(env).prepare("SELECT prize_id,prize_label,points_awarded,spin_type,segment_index FROM wheel_spins WHERE request_key=? AND telegram_id=?").bind(requestKey,uid).first();
  if(existing)return wheelCorsJson({ok:true,...existing,replayed:true});
  const day=wheelDayKey(),freeEnabled=(await setting(env,"wheel_daily_free_enabled","1"))==="1";
  const lastFree=freeEnabled?await database(env).prepare("SELECT created_at FROM wheel_spins WHERE telegram_id=? AND spin_type='free' ORDER BY id DESC LIMIT 1").bind(uid).first():null;
  const lastFreeAt=lastFree?.created_at?Date.parse(String(lastFree.created_at).replace(" ","T")+"Z"):NaN;
  const freeAvailable=freeEnabled&&(!Number.isFinite(lastFreeAt)||Date.now()-lastFreeAt>=24*60*60*1000);
  const spinType=freeAvailable?"free":"paid";
  const cost=spinType==="paid"?Number(await setting(env,"wheel_extra_spin_cost","10")):0;
  const prizes=(await database(env).prepare("SELECT id,label,points,probability FROM wheel_prizes WHERE active=1 AND probability>0 ORDER BY sort_order,id").all()).results||[];
  const prizeUnits=prizes.map(p=>Math.round(Number(p.probability)*100));
  const totalUnits=prizeUnits.reduce((n,v)=>n+v,0);
  if(totalUnits>10000)return wheelCorsJson({ok:false,error:"إعدادات نسب الجوائز غير صحيحة؛ مجموعها يتجاوز 100%."},409);
  // Use integer basis points (0.01%) for both selection and drawing to avoid float drift.
  const range=0x100000000,limit=Math.floor(range/10000)*10000;
  let randomWord;
  do { randomWord=crypto.getRandomValues(new Uint32Array(1))[0]; } while(randomWord>=limit);
  const roll=randomWord%10000;
  let prize=null,edge=0,segmentIndex=prizes.length;
  for(let i=0;i<prizes.length;i++){edge+=prizeUnits[i];if(roll<edge){prize=prizes[i];segmentIndex=i;break;}}
  const label=prize?String(prize.label):"حظ أوفر",award=prize?Number(prize.points):0;
  const db=database(env),stamp=now();
  await db.prepare("INSERT OR IGNORE INTO points_accounts(telegram_id) VALUES(?)").bind(uid).run();
  let results;
  if(spinType==="free"){
    results=await db.batch([
      db.prepare("INSERT INTO wheel_spins(telegram_id,prize_id,prize_label,points_awarded,spin_type,day_key,request_key,segment_index) SELECT ?,?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM wheel_spins WHERE telegram_id=? AND spin_type='free' AND created_at>datetime('now','-24 hours'))").bind(uid,prize?.id||null,label,award,spinType,day,requestKey,segmentIndex,uid),
      db.prepare("UPDATE points_accounts SET cached_balance=cached_balance+?,updated_at=? WHERE telegram_id=? AND EXISTS(SELECT 1 FROM wheel_spins WHERE request_key=?)").bind(award,stamp,uid,requestKey),
      db.prepare("INSERT INTO points_ledger(telegram_id,amount_signed,operation_type,source_type,source_id,customer_description,idempotency_key) SELECT ?,?,'wheel_prize','wheel',?,?,? WHERE changes()=1 AND ?>0").bind(uid,award,requestKey,"جائزة عجلة الحظ","wheel_award:"+requestKey,award)
    ]);
    if(Number(results?.[0]?.meta?.changes||0)!==1)return wheelCorsJson({ok:false,error:"لم تنتهِ مدة الـ24 ساعة منذ آخر محاولة مجانية."},409);
  } else {
    results=await db.batch([
      db.prepare("UPDATE points_accounts SET cached_balance=cached_balance-?,updated_at=? WHERE telegram_id=? AND cached_balance>=?").bind(cost,stamp,uid,cost),
      db.prepare("INSERT INTO points_ledger(telegram_id,amount_signed,operation_type,source_type,source_id,customer_description,idempotency_key) SELECT ?,?,'wheel_spin_cost','wheel',?,'تكلفة محاولة عجلة الحظ',? WHERE changes()=1 AND ?>0").bind(uid,-cost,requestKey,"wheel_cost:"+requestKey,cost),
      db.prepare("INSERT INTO wheel_spins(telegram_id,prize_id,prize_label,points_awarded,spin_type,day_key,request_key,segment_index) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM points_ledger WHERE idempotency_key=?) OR ?=0").bind(uid,prize?.id||null,label,award,spinType,day,requestKey,segmentIndex,"wheel_cost:"+requestKey,cost),
      db.prepare("UPDATE points_accounts SET cached_balance=cached_balance+?,updated_at=? WHERE telegram_id=? AND EXISTS(SELECT 1 FROM wheel_spins WHERE request_key=?)").bind(award,stamp,uid,requestKey),
      db.prepare("INSERT INTO points_ledger(telegram_id,amount_signed,operation_type,source_type,source_id,customer_description,idempotency_key) SELECT ?,?,'wheel_prize','wheel',?,'جائزة عجلة الحظ',? WHERE changes()=1 AND ?>0").bind(uid,award,requestKey,"wheel_award:"+requestKey,award)
    ]);
    if(Number(results?.[0]?.meta?.changes||0)!==1)return wheelCorsJson({ok:false,error:"رصيد النقاط غير كافٍ للمحاولة."},409);
  }
  const spin=await db.prepare("SELECT prize_id,prize_label,points_awarded,spin_type,segment_index FROM wheel_spins WHERE request_key=? AND telegram_id=?").bind(requestKey,uid).first();
  if(!spin)return wheelCorsJson({ok:false,error:"تعذر تسجيل المحاولة، حاول مجدداً."},409);
  const balance=await db.prepare("SELECT cached_balance FROM points_accounts WHERE telegram_id=?").bind(uid).first();
  return wheelCorsJson({ok:true,...spin,balance:Number(balance?.cached_balance||0)});
}
function wheelHtml() {
  return new Response(wheelPageHtml(), {headers:{
    "content-type":"text/html; charset=utf-8",
    "cache-control":"no-store",
    "x-content-type-options":"nosniff",
    "x-frame-options":"DENY",
    "referrer-policy":"no-referrer",
    "permissions-policy":"camera=(), microphone=(), geolocation=()",
    "cross-origin-opener-policy":"same-origin",
    "cross-origin-resource-policy":"same-origin",
    "content-security-policy":"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' 'unsafe-inline' https://telegram.org; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: https:; connect-src 'self'; upgrade-insecure-requests"
  }});
}
function wheelPageHtml() {
return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><script src="https://telegram.org/js/telegram-web-app.js"></script><title>عجلة سوريا كاش</title><style>
*{box-sizing:border-box}
:root{color-scheme:dark;--gold:#d8b66b;--gold-hi:#ffe7a3;--navy:#101c32;--ink:#05070d}
body{margin:0;min-height:100vh;background:radial-gradient(ellipse at 50% 0%,#172b4b 0%,#0b1425 43%,#05070d 100%);color:#f7f2e7;font-family:Arial,sans-serif;text-align:center;padding:26px 14px 40px;overflow-x:hidden}
.wrap{max-width:460px;margin:auto}
.brand{color:var(--gold-hi);font-weight:900;letter-spacing:4px;font-size:14px;text-shadow:0 0 18px #d8b66b44}
.brand:before,.brand:after{content:"✦";font-size:10px;margin:0 10px;color:var(--gold)}
h2{font-size:25px;letter-spacing:.3px;margin:13px 0 5px;color:#fff}
.sub{color:#aebbd0;margin:8px 0 20px;line-height:1.9;font-size:14px}
.topline{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:15px 0 20px}
.balance{flex:1;background:linear-gradient(145deg,#111e33,#080d18);border:1px solid #8e713d;border-radius:17px;padding:14px 10px;box-shadow:0 12px 28px #0007,inset 0 1px #ffffff12}
.balance strong{display:block;color:var(--gold-hi);font-size:clamp(20px,5vw,25px);direction:ltr}
.balance small{display:block;color:#aab8ca;margin-top:5px}
.sound{border:1px solid #78633d;border-radius:14px;background:#0b1220;color:var(--gold-hi);width:48px;height:48px;font-size:19px;cursor:pointer;box-shadow:0 6px 16px #0005}
.sound[aria-pressed=true]{background:#18243a;border-color:var(--gold)}
.wheelbox{position:relative;width:min(90vw,390px);height:min(90vw,390px);margin:29px auto 20px;padding:10px;border-radius:50%;background:linear-gradient(145deg,#ffe8a6,#8c672d 35%,#d9b66b 65%,#6e5126);box-shadow:0 24px 54px #000b,0 0 0 5px #d8b66b19,0 0 26px #d8b66b25,inset 0 0 0 2px #fff0c8}
.wheelbox:before{content:"";position:absolute;inset:4px;border:1px solid #fff0c2;border-radius:50%;pointer-events:none;z-index:1;box-shadow:inset 0 0 14px #fff5}
.pointer{position:absolute;z-index:6;top:-16px;left:calc(50% - 17px);width:0;height:0;border-left:17px solid transparent;border-right:17px solid transparent;border-top:0;border-bottom:40px solid var(--gold-hi);filter:drop-shadow(0 5px 5px #000d)}
canvas{display:block;width:100%;height:100%;border-radius:50%;filter:drop-shadow(0 7px 16px #0009)}
.hub{position:absolute;z-index:4;left:50%;top:50%;transform:translate(-50%,-50%);width:clamp(112px,31vw,128px);height:clamp(112px,31vw,128px);border-radius:50%;padding:7px;background:#080d17;box-shadow:0 8px 24px #000d,0 0 0 5px #080d17}
.hub:before{content:"";position:absolute;inset:-5px;border-radius:50%;padding:3px;background:conic-gradient(from 0deg,transparent 0 18%,#9a7436 25%,#fff0b0 34%,#d7ad58 42%,transparent 55% 72%,#fff0b0 84%,#9a7436 92%,transparent);animation:orbitLight 2.4s linear infinite;filter:drop-shadow(0 0 5px #f4d27b) drop-shadow(0 0 12px #c79b4d88);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;pointer-events:none}
.hub:after{content:"";position:absolute;inset:-8px;border-radius:50%;border:1px solid #d8b66b33;pointer-events:none}
@keyframes orbitLight{to{transform:rotate(360deg)}}
.spin-core{position:relative;width:100%;height:100%;border:1px solid #d9b96f;border-radius:50%;background:radial-gradient(circle at 35% 25%,#1d304d,#080d17 72%);color:var(--gold-hi);font-weight:900;font-size:19px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;text-shadow:0 2px 8px #000;box-shadow:inset 0 0 20px #d8b66b16,0 0 14px #d8b66b20;cursor:pointer;transition:transform .2s,filter .2s}
.spin-core:active:not(:disabled){transform:scale(.95)}
.spin-core:disabled{opacity:.68;cursor:wait}
.spin-core small{font-size:10px;color:#b9c5d5;font-weight:700;max-width:92%;line-height:1.5}
.spin-core:not(:disabled){animation:coreBreath 3s ease-in-out infinite}
@keyframes coreBreath{50%{box-shadow:inset 0 0 24px #d8b66b20,0 0 18px #d8b66b35}}
.panel{background:linear-gradient(145deg,#111d31,#080d17);border:1px solid #34445c;border-radius:17px;padding:15px;margin:16px 0;box-shadow:0 12px 30px #0005,inset 0 1px #ffffff0d}
.statusline{display:flex;align-items:center;justify-content:center;gap:8px;color:#d4dbea;font-size:13px}
.dot{width:7px;height:7px;border-radius:50%;background:#c9a75e;box-shadow:0 0 9px #c9a75e}
.hint{color:#e1c47f;font-size:13px;margin:7px 0 2px}
.cooldown{margin:11px auto 0;padding:10px 12px;max-width:290px;border:1px solid #8e713d66;border-radius:12px;background:#080f1c;color:#ffe7a3;font-size:14px;font-weight:800;direction:rtl;font-variant-numeric:tabular-nums}
.cooldown[hidden]{display:none}
#result{min-height:28px;color:var(--gold-hi);font-size:16px;font-weight:900;margin:13px 0;text-shadow:0 2px 12px #d8b66b33}
.foot{color:#78879c;font-size:11px;line-height:1.9;margin-top:16px}
.modal{position:fixed;inset:0;z-index:20;background:#02040bdc;display:none;align-items:center;justify-content:center;padding:22px;backdrop-filter:blur(9px)}
.modal.show{display:flex;animation:fadeIn .25s ease-out}
.reward{width:min(100%,360px);padding:28px 20px 23px;border-radius:23px;border:1px solid #c5a15b;background:radial-gradient(circle at 50% 0%,#1b2b45,#080d17 72%);box-shadow:0 24px 70px #000d,0 0 28px #d8b66b22;animation:pop .42s cubic-bezier(.16,.84,.28,1)}
.reward .medal{font-size:45px;filter:drop-shadow(0 5px 12px #d8b66b44)}
.reward h3{margin:9px 0;color:var(--gold-hi);font-size:23px}
.reward .prize{font-size:clamp(25px,8vw,35px);font-weight:900;color:#fff;margin:12px 0;direction:rtl}
.reward .newbalance{color:#b6c2d3;font-size:14px;line-height:1.8}
.close-reward{margin-top:19px;border:1px solid #f4d78f;border-radius:13px;padding:13px 27px;background:linear-gradient(135deg,#f6df9e,#b88b43);color:#15110a;font-weight:900;font-size:15px;cursor:pointer;box-shadow:0 5px 16px #0005}
.confetti{position:fixed;inset:0;pointer-events:none;z-index:21;overflow:hidden}
.confetti i{position:absolute;top:-15px;width:5px;height:10px;background:#d8b66b;animation:fall 2.2s ease-in forwards}
.confetti i:nth-child(3n){background:#fff0bd}.confetti i:nth-child(3n+1){background:#243c5c}
@keyframes fall{to{transform:translateY(110vh) rotate(620deg);opacity:.15}}
@keyframes fadeIn{from{opacity:0}to{opacity:1}}
@keyframes pop{from{transform:translateY(13px) scale(.94);opacity:0}to{transform:translateY(0) scale(1);opacity:1}}
@media(max-width:360px){body{padding-left:10px;padding-right:10px}.wheelbox{width:88vw;height:88vw}.sub{font-size:13px}}
@media(prefers-reduced-motion:reduce){.hub:before,.spin-core:not(:disabled){animation:none!important}*,*:before,*:after{transition-duration:.01ms!important}}
</style></head><body><div class="wrap"><div class="brand">SYRIA CASH</div><h2>🎡 عجلة الحظ</h2><div class="sub">فرصة يومية مجانية، ومحاولات إضافية بالنقاط</div><div class="topline"><div class="balance"><strong id="balance">— ⭐</strong><small>رصيد نقاطك</small></div><button class="sound" id="sound" type="button" aria-label="كتم الصوت" aria-pressed="true" title="الصوت يعمل">🔊</button></div><div class="panel"><div class="statusline"><span class="dot"></span><span id="status">جارٍ التحميل…</span></div><div class="hint" id="daily-hint">فرصتك للفوز بانتظارك</div><div class="cooldown" id="free-countdown" hidden></div><button id="topup" type="button" style="display:none;width:100%;margin-top:12px;padding:13px;border:1px solid #e6c477;border-radius:12px;background:linear-gradient(135deg,#f6df9e,#b88b43);color:#171108;font-weight:900;font-size:14px">العودة إلى البوت لشحن رصيدك</button></div><div class="wheelbox"><div class="pointer"></div><canvas id="wheel" width="700" height="700" aria-label="عجلة الجوائز"></canvas><div class="hub"><button class="spin-core" id="spin" type="button" disabled><span id="spin-title">استعد</span><small id="spin-cost">جارٍ التحميل</small></button></div></div><div id="result" role="status" aria-live="polite"></div><div class="foot">يتم تحديد النتيجة والتحقق من المحاولة على خوادم سوريا كاش<br>نتمنى لك حظاً سعيداً ⭐</div><div class="modal" id="reward-modal" role="dialog" aria-modal="true" aria-labelledby="reward-title"><div class="reward"><div class="medal" id="reward-medal">🏆</div><h3 id="reward-title">مبروك!</h3><div class="prize" id="reward-prize"></div><div class="newbalance" id="reward-balance"></div><button class="close-reward" id="close-reward" type="button">رائع، شكراً!</button></div></div><div class="confetti" id="confetti"></div></div><script>
const tg=window.Telegram?.WebApp;tg?.ready();tg?.expand();const initData=tg?.initData||"";const canvas=document.getElementById("wheel"),ctx=canvas.getContext("2d");let data=null,busy=false,angle=0,countdownTimer=null,audioCtx=null,soundOn=true,audioMaster=null,audioCompressor=null,spinOsc=null,spinGain=null,spinFilter=null,spinNoise=null,spinNoiseGain=null;
function initAudio(){if(audioCtx)return;const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;audioCtx=new AC();audioCompressor=audioCtx.createDynamicsCompressor();audioCompressor.threshold.setValueAtTime(-24,audioCtx.currentTime);audioCompressor.knee.setValueAtTime(24,audioCtx.currentTime);audioCompressor.ratio.setValueAtTime(12,audioCtx.currentTime);audioCompressor.attack.setValueAtTime(.003,audioCtx.currentTime);audioCompressor.release.setValueAtTime(.28,audioCtx.currentTime);audioMaster=audioCtx.createGain();audioMaster.gain.setValueAtTime(1.35,audioCtx.currentTime);audioCompressor.connect(audioMaster);audioMaster.connect(audioCtx.destination);}
async function unlockAudio(){initAudio();if(audioCtx?.state==="suspended")await audioCtx.resume();const ready=!!audioCtx&&audioCtx.state==="running";const b=document.getElementById("sound");b.textContent=soundOn?"🔊":"🔇";b.setAttribute("aria-pressed",String(soundOn));b.title=soundOn?(ready?"الصوت يعمل":"سيعمل الصوت بعد تفاعل المتصفح"):"الصوت مكتوم";return soundOn&&ready;}

const colors=["#214e79","#b58b3e","#17395e","#d2ad5c","#315d84","#92702f","#1b456d","#c29a49"];
function draw(){const ps=data?.segments?.length?data.segments:[{label:"حظ أوفر"}];ctx.clearRect(0,0,700,700);ctx.save();ctx.translate(350,350);ctx.rotate(angle);let cursor=-Math.PI/2;const step=Math.PI*2/ps.length;ps.forEach((p,i)=>{const a=cursor;ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,330,a,a+step);ctx.closePath();const grad=ctx.createRadialGradient(0,0,40,0,0,330);grad.addColorStop(0,colors[(i+2)%colors.length]);grad.addColorStop(1,colors[i%colors.length]);ctx.fillStyle=grad;ctx.fill();ctx.strokeStyle="#f8dfa0";ctx.lineWidth=5;ctx.stroke();if(step>0.10){ctx.save();const mid=a+step/2;ctx.rotate(mid);const flip=Math.cos(mid)<0;if(flip)ctx.rotate(Math.PI);ctx.textAlign=flip?"left":"right";ctx.textBaseline="middle";ctx.fillStyle="#fff";ctx.shadowColor="#0009";ctx.shadowBlur=5;const fontSize=Math.max(15,Math.min(25,step*17));ctx.font="900 "+fontSize+"px Arial";const label=String(p.label);const maxChars=Math.max(5,Math.floor(step*52));ctx.fillText(label.length>maxChars?label.slice(0,maxChars-1)+"…":label,flip?-285:285,0);ctx.restore();}cursor+=step;});ctx.restore();}
function renderFreeCountdown(){const el=document.getElementById("free-countdown");if(!data?.freeNextAt){el.hidden=true;return;}const left=Math.max(0,Date.parse(data.freeNextAt)-Date.now());if(left<=0){el.hidden=true;data.freeNextAt=null;load().catch(()=>{});return;}const total=Math.floor(left/1000),hours=Math.floor(total/3600),minutes=Math.floor((total%3600)/60),seconds=total%60;el.textContent="🎁 المحاولة المجانية بعد "+[hours,minutes,seconds].map(v=>String(v).padStart(2,"0")).join(":");el.hidden=false;}
async function load(){if(!initData)throw Error("افتح العجلة من داخل Telegram");const r=await fetch("/wheel/state",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({initData})});const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||"تعذر التحميل");data=d;const needsTopup=!d.freeAvailable&&Number(d.balance)<Number(d.extraCost);document.getElementById("balance").textContent=Number(d.balance).toLocaleString("en-US")+" ⭐";document.getElementById("status").textContent=needsTopup?"رصيدك غير كافٍ للمحاولة الإضافية":d.freeAvailable?"محاولتك المجانية متاحة الآن":"يمكنك استخدام محاولة إضافية بالنقاط";document.getElementById("daily-hint").textContent=needsTopup?"اشحن رصيد نقاطك من داخل بوت سوريا كاش ثم أعد فتح العجلة":d.freeAvailable?"🎁 أصبحت فرصتك المجانية جاهزة!":"⭐ يمكنك اللعب باستخدام رصيد نقاطك، وانتظر العداد للمحاولة المجانية";document.getElementById("spin-title").textContent=d.freeAvailable?"لف الآن":"دوران";document.getElementById("spin-cost").textContent=d.freeAvailable?"محاولة مجانية":"خصم "+Number(d.extraCost).toLocaleString("en-US")+" نقطة";document.getElementById("topup").style.display=needsTopup?"block":"none";document.getElementById("spin").disabled=needsTopup;renderFreeCountdown();if(countdownTimer===null)countdownTimer=setInterval(renderFreeCountdown,1000);draw();}
function tone(freq,duration,volume=.12,type="sine",delay=0){if(!soundOn||!audioCtx||audioCtx.state!=="running")return;try{const start=audioCtx.currentTime+delay,o=audioCtx.createOscillator(),g=audioCtx.createGain();o.type=type;o.frequency.setValueAtTime(freq,start);g.gain.setValueAtTime(.0001,start);g.gain.exponentialRampToValueAtTime(volume,start+.008);g.gain.exponentialRampToValueAtTime(.0001,start+duration);o.connect(g);g.connect(audioCompressor);o.start(start);o.stop(start+duration+.02);}catch{}}
function noiseBurst(duration=.055,volume=.16,frequency=1800,delay=0){if(!soundOn||!audioCtx||audioCtx.state!=="running")return;try{const start=audioCtx.currentTime+delay,length=Math.max(1,Math.floor(audioCtx.sampleRate*duration)),buffer=audioCtx.createBuffer(1,length,audioCtx.sampleRate),samples=buffer.getChannelData(0);for(let i=0;i<length;i++)samples[i]=(Math.random()*2-1)*(1-i/length);const source=audioCtx.createBufferSource(),filter=audioCtx.createBiquadFilter(),gain=audioCtx.createGain();source.buffer=buffer;filter.type="bandpass";filter.frequency.setValueAtTime(frequency,start);filter.Q.setValueAtTime(1.15,start);gain.gain.setValueAtTime(.0001,start);gain.gain.exponentialRampToValueAtTime(volume,start+.003);gain.gain.exponentialRampToValueAtTime(.0001,start+duration);source.connect(filter);filter.connect(gain);gain.connect(audioCompressor);source.start(start);source.stop(start+duration+.01);}catch{}}
function playPressSound(){noiseBurst(.075,.25,1050);tone(115,.12,.22,"triangle");tone(640,.075,.12,"sine",.012);tone(920,.11,.08,"sine",.035);}
function playTick(){noiseBurst(.035,.19,2600);tone(1480,.045,.09,"triangle");}
function startSpinSound(){if(!soundOn||!audioCtx||audioCtx.state!=="running")return;stopSpinSound();try{const t=audioCtx.currentTime;spinFilter=audioCtx.createBiquadFilter();spinFilter.type="lowpass";spinFilter.frequency.setValueAtTime(900,t);spinFilter.Q.setValueAtTime(.7,t);spinGain=audioCtx.createGain();spinGain.gain.setValueAtTime(.0001,t);spinGain.gain.linearRampToValueAtTime(.022,t+.18);spinNoiseGain=audioCtx.createGain();spinNoiseGain.gain.setValueAtTime(.0001,t);spinNoiseGain.gain.linearRampToValueAtTime(.007,t+.18);spinOsc=audioCtx.createOscillator();spinOsc.type="triangle";spinOsc.frequency.setValueAtTime(82,t);spinNoise=audioCtx.createOscillator();spinNoise.type="sine";spinNoise.frequency.setValueAtTime(164,t);spinOsc.connect(spinFilter);spinFilter.connect(spinGain);spinGain.connect(audioCompressor);spinNoise.connect(spinNoiseGain);spinNoiseGain.connect(audioCompressor);spinOsc.start(t);spinNoise.start(t);}catch{stopSpinSound();}}
function updateSpinSound(progress){if(!spinOsc||!spinGain||!spinFilter||!audioCtx||!soundOn)return;const speed=Math.pow(Math.max(0,1-progress),1.65),t=audioCtx.currentTime;spinOsc.frequency.setTargetAtTime(48+speed*42,t,.075);if(spinNoise)spinNoise.frequency.setTargetAtTime(96+speed*84,t,.075);spinFilter.frequency.setTargetAtTime(260+speed*620,t,.09);spinGain.gain.setTargetAtTime(.007+speed*.015,t,.08);if(spinNoiseGain)spinNoiseGain.gain.setTargetAtTime(.002+speed*.005,t,.09);}
function stopSpinSound(){if(!audioCtx)return;const t=audioCtx.currentTime;try{if(spinGain){spinGain.gain.cancelScheduledValues(t);spinGain.gain.setTargetAtTime(.0001,t,.045);}if(spinNoiseGain){spinNoiseGain.gain.cancelScheduledValues(t);spinNoiseGain.gain.setTargetAtTime(.0001,t,.045);}spinOsc?.stop(t+.22);spinNoise?.stop(t+.22);}catch{}spinOsc=null;spinGain=null;spinFilter=null;spinNoise=null;spinNoiseGain=null;}
function chime(freq,delay=.0,volume=.14){if(!soundOn||!audioCtx||audioCtx.state!=="running")return;try{const t=audioCtx.currentTime+delay;for(const [multiple,level,type] of [[1,1,"sine"],[2.01,.22,"triangle"],[3.9,.07,"sine"]]){const o=audioCtx.createOscillator(),g=audioCtx.createGain();o.type=type;o.frequency.setValueAtTime(freq*multiple,t);o.frequency.exponentialRampToValueAtTime(freq*multiple*.995,t+.45);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(volume*level,t+.009);g.gain.exponentialRampToValueAtTime(.0001,t+.72);o.connect(g);g.connect(audioCompressor);o.start(t);o.stop(t+.75);}}catch{}}

function playPrizeSound(d,index){if(!soundOn)return;const points=Math.max(0,Number(d.points_awarded)||0);if(points<=0){noiseBurst(.28,.11,420);tone(150,.48,.12,"triangle");chime(392,0,.09);chime(311.13,.22,.085);chime(233.08,.48,.08);return;}const max=Math.max(1,...(data?.prizes||[]).map(p=>Number(p.points)||0)),ratio=points/max,notes=ratio>=.75?[523.25,659.25,783.99,1046.5,1318.5]:ratio>=.35?[493.88,587.33,739.99,987.77]:[440,554.37,659.25,880];notes.forEach((n,i)=>chime(n,i*.115,ratio>=.75?.17:.135));noiseBurst(.12,.07,3400,.32);if(ratio>=.75){chime(1567.98,.56,.12);chime(2093,.68,.085);}}

function showReward(d){const won=Number(d.points_awarded)>0;document.getElementById("reward-medal").textContent=won?"🏆":"🍀";document.getElementById("reward-title").textContent=won?"مبروك! لقد ربحت":"حظ أوفر في المرة القادمة";document.getElementById("reward-prize").textContent=won?"+"+Number(d.points_awarded).toLocaleString("en-US")+" نقطة":String(d.prize_label||"حظ أوفر");document.getElementById("reward-balance").textContent="رصيدك الجديد: "+Number(d.balance).toLocaleString("en-US")+" نقطة";document.getElementById("reward-modal").classList.add("show");if(won){const c=document.getElementById("confetti");c.innerHTML="";for(let i=0;i<42;i++){const bit=document.createElement("i");bit.style.left=(Math.random()*100)+"%";bit.style.animationDelay=(Math.random()*.7)+"s";bit.style.transform="rotate("+Math.random()*180+"deg)";c.appendChild(bit);}setTimeout(()=>c.innerHTML="",3200);}}document.getElementById("close-reward").onclick=()=>document.getElementById("reward-modal").classList.remove("show");document.getElementById("reward-modal").onclick=e=>{if(e.target.id==="reward-modal")e.currentTarget.classList.remove("show");};document.getElementById("sound").onclick=async()=>{if(soundOn){soundOn=false;stopSpinSound();}else{soundOn=true;await unlockAudio();if(soundOn)tone(620,.08);}const b=document.getElementById("sound");b.textContent=soundOn?"🔊":"🔇";b.setAttribute("aria-pressed",String(soundOn));b.title=soundOn?"الصوت يعمل":"الصوت مكتوم";b.setAttribute("aria-label",soundOn?"كتم الصوت":"تشغيل الصوت");};document.getElementById("topup").onclick=()=>{try{tg?.close();}catch{}};document.getElementById("spin").onclick=async()=>{if(busy||!data)return;busy=true;await unlockAudio();if(soundOn)playPressSound();const b=document.getElementById("spin");b.disabled=true;document.getElementById("result").textContent="تدور العجلة…";try{const requestKey=crypto.randomUUID();const r=await fetch("/wheel/spin",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({initData,requestKey})});const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||"تعذر الدوران");const segs=data.segments||[];let idx=Number(d.segment_index);if(d.prize_id!==null&&d.prize_id!==undefined){const byId=segs.findIndex(s=>Number(s.id)===Number(d.prize_id));if(byId>=0)idx=byId;}if(!Number.isInteger(idx)||idx<0||idx>=segs.length)throw Error("تعذر مطابقة نتيجة الدوران مع أقسام العجلة. حدّث الصفحة وحاول مجدداً.");const landed=segs[idx];if(String(landed.label)!==String(d.prize_label)||Number(landed.points)!==Number(d.points_awarded))throw Error("تغيّرت الجوائز أثناء المحاولة. لم نعرض نتيجة مضللة؛ حدّث العجلة وحاول مجدداً.");const center=-Math.PI/2+(idx+.5)*(Math.PI*2/segs.length);const laps=7+Math.floor(Math.random()*2);const desired=-Math.PI/2-center;const offset=((desired-angle)%(Math.PI*2)+Math.PI*2)%(Math.PI*2);const target=angle+Math.PI*2*laps+offset;const start=performance.now(),from=angle,duration=7200;let previousSector=-1;function sectorAt(rot){const local=(((-Math.PI/2-rot)+Math.PI*2)%(Math.PI*2)),distance=(local+Math.PI/2)%(Math.PI*2),step=Math.PI*2/segs.length;return Math.min(segs.length-1,Math.floor(distance/step));}startSpinSound();await new Promise(resolve=>{function frame(t){const x=Math.min(1,(t-start)/duration),ease=1-Math.pow(1-x,4);angle=from+(target-from)*ease;draw();updateSpinSound(x);const sector=sectorAt(angle);if(soundOn&&sector!==previousSector){playTick();previousSector=sector;}if(x<1)requestAnimationFrame(frame);else resolve();}requestAnimationFrame(frame);});stopSpinSound();document.getElementById("result").textContent=d.points_awarded>0?"🎉 "+d.prize_label+" — +"+d.points_awarded+" نقطة":"✨ "+d.prize_label;data.balance=d.balance;document.getElementById("balance").textContent=Number(d.balance).toLocaleString("en-US")+" ⭐";await load();showReward(d);playPrizeSound(d,idx);}catch(e){document.getElementById("result").textContent=e.message;try{await load();}catch{}}finally{stopSpinSound();busy=false;b.disabled=!!data&&(!data.freeAvailable&&Number(data.balance)<Number(data.extraCost));}};load().catch(e=>{document.getElementById("status").textContent=e.message;document.getElementById("spin").disabled=true;});</script></body></html>`;
}

const now = () => new Date().toISOString();
const database = env => env.DB;

function fmtSyriaShortDate(input,lang="ar") {
  try {
    const d=input instanceof Date?input:new Date(input);
    if(Number.isNaN(d.getTime()))return "—";
    return new Intl.DateTimeFormat(lang==="en"?"en-GB":"ar-SY",{
      timeZone:SYRIA_TZ,year:"numeric",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",hour12:false
    }).format(d);
  } catch { return "—"; }
}

function fmtSyriaTime(input = new Date()) {
  try {
    const d = input instanceof Date ? input : new Date(input);
    if (Number.isNaN(d.getTime())) return String(input || "—");
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: SYRIA_TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false
    }).formatToParts(d);
    const get = t => parts.find(p => p.type === t)?.value || "";
    return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}:${get("second")} (دمشق)`;
  } catch {
    return String(input || "—");
  }
}

function normalizeDigits(str) {
  return String(str ?? "")
    .replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
    .replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d))
    .replace(/٫/g, ".")
    .replace(/[٬،,\s]/g, "")
    .trim();
}

const num = v => {
  if (v === null || v === undefined || v === "") return null;
  const cleaned = normalizeDigits(v);
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : null;
};

const fmt = (v, d = 2) =>
  Number(v).toLocaleString("en-US", { maximumFractionDigits: d });

const esc = s =>
  String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));

function safeHtmlSlice(str, maxLen = 3900) {
  let s = String(str ?? "");
  if (s.length > maxLen) {
    let cut = s.slice(0, maxLen);
    const lastAmp = cut.lastIndexOf("&");
    if (lastAmp !== -1 && lastAmp > cut.length - 10) {
      const semiAfter = cut.indexOf(";", lastAmp);
      if (semiAfter === -1) {
        cut = cut.slice(0, lastAmp);
      }
    }
    const lastLt = cut.lastIndexOf("<");
    const lastGt = cut.lastIndexOf(">");
    if (lastLt > lastGt) {
      cut = cut.slice(0, lastLt);
    }
    s = cut;
  }

  const openTags = [];
  const tagRegex = /<\/?([a-zA-Z0-9]+)(?:\s[^>]*)?>/g;
  let match;
  while ((match = tagRegex.exec(s)) !== null) {
    const full = match[0];
    const tagName = match[1].toLowerCase();
    if (["br", "hr", "img"].includes(tagName)) continue;
    if (full.startsWith("</")) {
      const idx = openTags.lastIndexOf(tagName);
      if (idx !== -1) openTags.splice(idx, 1);
    } else if (!full.endsWith("/>")) {
      openTags.push(tagName);
    }
  }
  for (let i = openTags.length - 1; i >= 0; i--) {
    s += `</${openTags[i]}>`;
  }
  return s;
}

function safeHttpUrl(raw, fallback = "") {
  const s = String(raw || "").trim();
  if (!s) return fallback;
  try {
    const u = new URL(s);
    if (u.protocol === "http:" || u.protocol === "https:") {
      return u.toString();
    }
  } catch {}
  return fallback;
}

function timingSafeEqualStr(a, b) {
  const strA = String(a ?? "");
  const strB = String(b ?? "");
  const enc = new TextEncoder();
  const bufA = enc.encode(strA);
  const bufB = enc.encode(strB);
  const maxLen = Math.max(bufA.length, bufB.length);
  let diff = bufA.length ^ bufB.length;
  for (let i = 0; i < maxLen; i++) {
    const byteA = i < bufA.length ? bufA[i] : 0;
    const byteB = i < bufB.length ? bufB[i] : 0;
    diff |= byteA ^ byteB;
  }
  return diff === 0;
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff"
    }
  });

const html = (s, status = 200) =>
  new Response(s, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "referrer-policy": "no-referrer",
      "permissions-policy": "camera=(), microphone=(), geolocation=()",
      "cross-origin-opener-policy": "same-origin",
      "cross-origin-resource-policy": "same-origin",
      "x-permitted-cross-domain-policies": "none",
      "content-security-policy": "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' 'unsafe-inline' https://telegram.org; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: https:; connect-src 'self'; upgrade-insecure-requests"
    }
  });

async function safeAlter(env, sql) {
  try {
    await database(env).prepare(sql).run();
  } catch (e) {
    const message = String(e?.message || e || "").toLowerCase();
    if (!message.includes("duplicate column name") && !message.includes("already exists")) {
      throw e;
    }
  }
}

function shamCurrencyDecimals(code) {
  return code === "SYP" ? 0 : 2;
}

function roundCurrency(value, code) {
  const decimals = shamCurrencyDecimals(code);
  const factor = 10 ** decimals;
  return Math.round((Number(value) + Number.EPSILON) * factor) / factor;
}

function parseShamAmount(value, code) {
  if (!SHAM_CURRENCIES.includes(code)) return null;
  const normalized = normalizeDigits(value);
  if (!/^(?:\d+)(?:\.\d{1,2})?$/.test(normalized)) return null;
  const amount = Number(normalized);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e12) return null;
  if (code === "SYP" && !Number.isInteger(amount)) return null;
  return amount;
}

// The administrator configures a USD-denominated fee per USD 100.
// Convert the sent amount to USD, calculate the proportional USD fee, then
// convert that fee back to the sending currency using the quote's USD rate.
function calculateShamFee(sentAmount, sendCurrency, feePer100Usd = SHAM_FEE_PER_100_USD, usdToSendRate = 1) {
  if (!SHAM_CURRENCIES.includes(sendCurrency)) throw Error("عملة إرسال غير مدعومة");
  const amount = Number(sentAmount);
  if (!Number.isFinite(amount) || amount <= 0) throw Error("مبلغ الإرسال غير صالح");
  const feeRate = Number(feePer100Usd);
  const conversionRate = Number(usdToSendRate);
  if (!Number.isFinite(feeRate) || feeRate < 0 || feeRate > 100) throw Error("قيمة أجور التصريف غير صالحة");
  if (!Number.isFinite(conversionRate) || conversionRate <= 0) throw Error("سعر تحويل أجور الدولار غير صالح");
  const amountUsd = amount / conversionRate;
  const feeUsd = (amountUsd / 100) * feeRate;
  return roundCurrency(feeUsd * conversionRate, sendCurrency);
}

function calculateShamSendBreakdown(sentAmount, sendCurrency, feeMode, feePer100Usd = SHAM_FEE_PER_100_USD, usdToSendRate = 1) {
  const amount = parseShamAmount(sentAmount, sendCurrency);
  if (amount === null) throw Error("مبلغ الإرسال غير صالح");
  if (feeMode !== "separate" && feeMode !== "deduct") throw Error("طريقة دفع الرسوم غير صالحة");
  const fee = calculateShamFee(amount, sendCurrency, feePer100Usd, usdToSendRate);
  const net = feeMode === "deduct" ? roundCurrency(amount - fee, sendCurrency) : amount;
  if (net <= 0) throw Error("المبلغ بعد خصم الرسوم يجب أن يكون أكبر من صفر");
  return {
    sentAmount: amount,
    feeAmount: fee,
    feeCurrency: sendCurrency,
    feeMode,
    transferAmount: feeMode === "separate" ? roundCurrency(amount + fee, sendCurrency) : amount,
    conversionAmount: net
  };
}

function validateShamCurrencyPair(fromCurrency, toCurrency) {
  const from = String(fromCurrency || "").toUpperCase();
  const to = String(toCurrency || "").toUpperCase();
  if (!SHAM_CURRENCIES.includes(from) || !SHAM_CURRENCIES.includes(to)) {
    throw Error("التصريف عبر شام كاش يدعم USD وTRY وSYP فقط");
  }
  if (from === to) throw Error("يجب اختيار عملتين مختلفتين");
  return { from, to };
}

function classifyShamDirection(fromCurrency, toCurrency) {
  const pair = validateShamCurrencyPair(fromCurrency, toCurrency);
  // The shop buys USD when the customer sends USD, and sells USD when
  // the customer receives USD.
  if (pair.from === "USD") return "buy_usd";
  if (pair.to === "USD") return "sell_usd";
  return "cross_exchange";
}

async function getShamQuote(env, fromCurrency, toCurrency, sendAmount) {
  const pair = validateShamCurrencyPair(fromCurrency, toCurrency);
  const amount = parseShamAmount(sendAmount, pair.from);
  if (amount === null) throw Error("مبلغ الإرسال غير صالح أو لا يناسب العملة المختارة");

  const priceMode = await setting(env, "price_mode", "auto");
  if (priceMode === "auto") {
    const refreshed = await syncSafe(env, true);
    if (!refreshed.ok) throw Error("تعذر تحديث السعر المرجعي الآن؛ لم يتم إنشاء عرض سعر. حاول لاحقاً.");
  }

  const [fromRow, toRow] = await Promise.all([
    pair.from === "SYP" ? null : getRate(env, pair.from),
    pair.to === "SYP" ? null : getRate(env, pair.to)
  ]);
  if (pair.from !== "SYP" && (!fromRow || Number(fromRow.buy) <= 0 || Number(fromRow.sell) <= 0)) {
    throw Error(`لا يوجد سعر صالح للعملة ${pair.from}`);
  }
  if (pair.to !== "SYP" && (!toRow || Number(toRow.buy) <= 0 || Number(toRow.sell) <= 0)) {
    throw Error(`لا يوجد سعر صالح للعملة ${pair.to}`);
  }

  // When the customer sends USD, the shop buys USD: use the USD buy rate.
  // When the customer receives USD, the shop sells USD: use the USD sell rate.
  // Other currencies retain the cross-rate convention.
  const fromSide = pair.from === "USD" ? "buy" : "buy";
  const toSide = pair.to === "USD" ? "sell" : "sell";
  const fromSyp = pair.from === "SYP" ? 1 : Number(fromRow[fromSide]);
  const toSyp = pair.to === "SYP" ? 1 : Number(toRow[toSide]);
  const usdRow = pair.from === "USD" ? fromRow : pair.to === "USD" ? toRow : await getRate(env, "USD");
  if (!usdRow || Number(usdRow.sell) <= 0) throw Error("لا يوجد سعر دولار صالح لحساب أجور السحب");
  const usdToSyp = Number(usdRow.sell);
  const usdToSendRate = pair.from === "USD" ? 1 : usdToSyp / fromSyp;
  const referenceRate = fromSyp / toSyp;
  if (!Number.isFinite(referenceRate) || referenceRate <= 0) throw Error("تعذر حساب السعر المرجعي لهذا الزوج");

  const direction = classifyShamDirection(pair.from, pair.to);
  // The destination currency is what the shop sells to the customer.
  // If the customer receives USD or TRY, apply the sell margin by raising
  // its cost (therefore lowering the amount received). If the customer
  // receives SYP, the shop buys the sent foreign currency, so apply the
  // buy margin by reducing the payout rate.
  const marginSide = pair.to === "SYP" ? "buy" : "sell";
  const marginKey = marginSide === "sell" ? "sham_sell_margin_pct" : "sham_buy_margin_pct";
  const marginPct = Number(await setting(env, marginKey, "0"));
  if (!Number.isFinite(marginPct) || marginPct < 0 || marginPct > 50) throw Error("هامش الإدارة غير مضبوط بشكل صحيح");
  const appliedRate = marginSide === "sell"
    ? referenceRate / (1 + marginPct / 100)
    : referenceRate * (1 - marginPct / 100);
  if (!Number.isFinite(appliedRate) || appliedRate <= 0) throw Error("السعر النهائي غير صالح");

  const feePer100Usd = Number(await setting(env, "sham_fee_per_100_usd", String(SHAM_FEE_PER_100_USD)));
  if (!Number.isFinite(feePer100Usd) || feePer100Usd < 0 || feePer100Usd > 100) throw Error("أجور التصريف غير مضبوطة بشكل صحيح");
  const rateUpdatedAt = [fromRow?.updated_at, toRow?.updated_at].filter(Boolean).sort().at(-1) || "SYP base";
  return {
    fromCurrency: pair.from,
    toCurrency: pair.to,
    direction,
    sentAmount: amount,
    referenceRate,
    appliedRate,
    marginPct,
    feePer100Usd,
    usdToSendRate,
    rateUpdatedAt,
    quoteCreatedAt: now(),
    receiveBeforeFee: amount * appliedRate
  };
}

function shamCurrencyKeyboard(prefix, excluded = "", lang = "ar") {
  const codes = SHAM_CURRENCIES.filter(code => code !== excluded);
  const rows = [];
  for (let i = 0; i < codes.length; i += 2) {
    rows.push(codes.slice(i, i + 2).map(code => ({
      text: `${CURRENCIES[code]?.[2] || (code === "SYP" ? "🇸🇾" : "💱")} ${code}`,
      callback_data: `${prefix}_${code}`
    })));
  }
  rows.push(...actionBar(lang, { back: "home", cancel: true, includeHome: false }).inline_keyboard);
  return { inline_keyboard: rows };
}

function shamInvoiceText(quote, breakdown, expected, lang = "ar") {
  const en = lang === "en";
  const typeLabel = en
    ? (quote.direction === "sell_usd" ? "Sell USD" : quote.direction === "buy_usd" ? "Buy USD" : "Cross-currency exchange")
    : (quote.direction === "sell_usd" ? "مبيع دولار" : quote.direction === "buy_usd" ? "شراء دولار" : "تصريف متقاطع");
  const totalLine = quote.feeMode === "separate"
    ? (en ? `Total to send: ${fmt(breakdown.transferAmount, shamCurrencyDecimals(quote.fromCurrency))} ${quote.fromCurrency} (amount + fee)` : `المطلوب إرساله إجمالاً: ${fmt(breakdown.transferAmount, shamCurrencyDecimals(quote.fromCurrency))} ${quote.fromCurrency} (المبلغ + الأجور)`)
    : (en ? `Amount to exchange after fee deduction: ${fmt(breakdown.conversionAmount, shamCurrencyDecimals(quote.fromCurrency))} ${quote.fromCurrency}` : `سيتم تصريف المبلغ بعد الخصم: ${fmt(breakdown.conversionAmount, shamCurrencyDecimals(quote.fromCurrency))} ${quote.fromCurrency}`);
  return en
    ? `🧾 <b>Review invoice before confirmation</b>\n━━━━━━━━━━━━━━━━━━\nTransaction type: <b>${typeLabel}</b>\nBase amount: <b>${fmt(quote.sentAmount, shamCurrencyDecimals(quote.fromCurrency))} ${quote.fromCurrency}</b>\nReceiving currency: <b>${quote.toCurrency}</b>\nFinal customer rate after exchange margin: <b>${fmt(quote.appliedRate, 8)}</b> ${quote.toCurrency} per 1 ${quote.fromCurrency}\nExchange fee: <b>${fmt(breakdown.feeAmount, shamCurrencyDecimals(quote.fromCurrency))} ${quote.fromCurrency}</b>\nFee payment method: <b>${quote.feeMode === "separate" ? "Paid separately" : "Deducted from sent amount"}</b>\n${totalLine}\nExpected amount to receive: <b>${fmt(expected, shamCurrencyDecimals(quote.toCurrency))} ${quote.toCurrency}</b>\n━━━━━━━━━━━━━━━━━━\nThe rate is locked for this request when confirmed.`
    : `🧾 <b>فاتورة مراجعة قبل التأكيد</b>\n━━━━━━━━━━━━━━━━━━\nنوع العملية: <b>${typeLabel}</b>\nمبلغ التصريف الأساسي: <b>${fmt(quote.sentAmount, shamCurrencyDecimals(quote.fromCurrency))} ${quote.fromCurrency}</b>\nعملة الاستلام: <b>${quote.toCurrency}</b>\nسعر الزبون النهائي بعد هامش الصرافة: <b>${fmt(quote.appliedRate, 8)}</b> ${quote.toCurrency} لكل 1 ${quote.fromCurrency}\nأجور التصريف: <b>${fmt(breakdown.feeAmount, shamCurrencyDecimals(quote.fromCurrency))} ${quote.fromCurrency}</b>\nطريقة دفع الأجور: <b>${quote.feeMode === "separate" ? "منفصلة" : "خصم من مبلغ الإرسال"}</b>\n${totalLine}\nالمبلغ المتوقع استلامه: <b>${fmt(expected, shamCurrencyDecimals(quote.toCurrency))} ${quote.toCurrency}</b>\n━━━━━━━━━━━━━━━━━━\nالسعر مثبت لهذا الطلب عند التأكيد.`;
}

function shamInvoiceKeyboard(lang = "ar") {
  return { inline_keyboard: [
    [{ text: lang === "en" ? "✅ Confirm request" : "✅ تأكيد الطلب", callback_data: "sham_confirm_yes" }],
    [{ text: lang === "en" ? "⬅️ Change fee method" : "⬅️ تعديل طريقة الأجور", callback_data: "sham_back_fee_mode" }],
    ...actionBar(lang, { back: "home", cancel: true, includeHome: false }).inline_keyboard
  ] };
}

function shamFeeModeKeyboard(lang = "ar") {
  return {
    inline_keyboard: [
      [{ text: lang === "en" ? "Pay fee separately" : "💵 دفع الأجور منفصلة", callback_data: "shamfee_separate" }],
      [{ text: lang === "en" ? "Deduct fee from sent amount" : "➖ خصم الأجور من مبلغ الإرسال", callback_data: "shamfee_deduct" }],
      ...actionBar(lang, { back: "sham_back_to_currencies", cancel: true, includeHome: true }).inline_keyboard
    ]
  };
}

async function initOnce(env) {
  if (!database(env)) throw Error("D1 binding DB is missing");
  if (DB_INITIALIZED) return;

  try {
    await database(env).batch(SCHEMA.map(q => database(env).prepare(q)));

    await safeAlter(env, "ALTER TABLE users ADD COLUMN is_banned INTEGER NOT NULL DEFAULT 0");
    await safeAlter(env, "ALTER TABLE users ADD COLUMN ban_reason TEXT NOT NULL DEFAULT ''");
    await safeAlter(env, "ALTER TABLE users ADD COLUMN banned_at TEXT");
    await safeAlter(env, "ALTER TABLE support_messages ADD COLUMN admin_reply TEXT NOT NULL DEFAULT \"\"");
    await safeAlter(env, "ALTER TABLE support_messages ADD COLUMN replied_at TEXT");
    await safeAlter(env, "ALTER TABLE price_alerts ADD COLUMN paused INTEGER NOT NULL DEFAULT 0");
    await safeAlter(env, "ALTER TABLE raffles ADD COLUMN prevent_repeat_winners INTEGER NOT NULL DEFAULT 1 CHECK(prevent_repeat_winners IN (0,1))");

    await safeAlter(env, "ALTER TABLE ad_requests ADD COLUMN price_amount REAL");
    await safeAlter(env, "ALTER TABLE ad_requests ADD COLUMN price_currency TEXT NOT NULL DEFAULT ''");
    await safeAlter(env, "ALTER TABLE ad_requests ADD COLUMN phone TEXT NOT NULL DEFAULT ''");
    await safeAlter(env, "ALTER TABLE ad_requests ADD COLUMN latitude REAL");
    await safeAlter(env, "ALTER TABLE ad_requests ADD COLUMN longitude REAL");
    await safeAlter(env, "ALTER TABLE ad_requests ADD COLUMN photos_json TEXT NOT NULL DEFAULT '[]'");
    await safeAlter(env, "ALTER TABLE ad_requests ADD COLUMN extra_msg_ids_json TEXT NOT NULL DEFAULT '[]'");
    await safeAlter(env, "ALTER TABLE ad_requests ADD COLUMN channel_msg_id INTEGER");
    await safeAlter(env, "ALTER TABLE ad_requests ADD COLUMN post_url TEXT NOT NULL DEFAULT ''");
    await safeAlter(env, "ALTER TABLE ad_requests ADD COLUMN payment_tx_id TEXT NOT NULL DEFAULT ''");
    await safeAlter(env, "ALTER TABLE ad_requests ADD COLUMN payment_submitted_at TEXT");
    await database(env).prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_ad_payment_tx_unique ON ad_requests(payment_tx_id) WHERE payment_tx_id <> ''").run();

    await safeAlter(env, "ALTER TABLE sham_exchanges ADD COLUMN from_currency TEXT NOT NULL DEFAULT ''");
    await safeAlter(env, "ALTER TABLE sham_exchanges ADD COLUMN to_currency TEXT NOT NULL DEFAULT ''");
    await safeAlter(env, "ALTER TABLE sham_exchanges ADD COLUMN direction TEXT NOT NULL DEFAULT ''");
    await safeAlter(env, "ALTER TABLE sham_exchanges ADD COLUMN send_amount_num REAL");
    await safeAlter(env, "ALTER TABLE sham_exchanges ADD COLUMN conversion_amount REAL");
    await safeAlter(env, "ALTER TABLE sham_exchanges ADD COLUMN fee_amount REAL");
    await safeAlter(env, "ALTER TABLE sham_exchanges ADD COLUMN fee_currency TEXT NOT NULL DEFAULT ''");
    await safeAlter(env, "ALTER TABLE sham_exchanges ADD COLUMN fee_mode TEXT NOT NULL DEFAULT ''");
    await safeAlter(env, "ALTER TABLE sham_exchanges ADD COLUMN reference_rate REAL");
    await safeAlter(env, "ALTER TABLE sham_exchanges ADD COLUMN applied_rate REAL");
    await safeAlter(env, "ALTER TABLE sham_exchanges ADD COLUMN margin_percent REAL");
    await safeAlter(env, "ALTER TABLE sham_exchanges ADD COLUMN expected_receive REAL");
    await safeAlter(env, "ALTER TABLE sham_exchanges ADD COLUMN rate_updated_at TEXT NOT NULL DEFAULT ''");
    await safeAlter(env, "ALTER TABLE sham_exchanges ADD COLUMN customer_confirmed_at TEXT NOT NULL DEFAULT ''");
    await safeAlter(env, "ALTER TABLE sham_exchanges ADD COLUMN total_to_send REAL");
    await safeAlter(env, "ALTER TABLE sham_exchanges ADD COLUMN processed_by TEXT NOT NULL DEFAULT ''");
    await safeAlter(env, "ALTER TABLE sham_exchanges ADD COLUMN refund_status TEXT NOT NULL DEFAULT 'not_applicable'");
    await safeAlter(env, "ALTER TABLE sham_exchanges ADD COLUMN refund_completed_at TEXT");
    await safeAlter(env, "ALTER TABLE sham_exchanges ADD COLUMN refund_processed_by TEXT NOT NULL DEFAULT ''");
    await safeAlter(env, "ALTER TABLE broadcast_jobs ADD COLUMN photo_file_id TEXT NOT NULL DEFAULT ''");
    await safeAlter(env, "ALTER TABLE broadcast_jobs ADD COLUMN extra_photos_json TEXT NOT NULL DEFAULT '[]'");
    await safeAlter(env, "ALTER TABLE points_redemptions ADD COLUMN request_key TEXT NOT NULL DEFAULT ''");
    await safeAlter(env, "ALTER TABLE points_redemptions ADD COLUMN payout_reference TEXT NOT NULL DEFAULT ''");
    await database(env).prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_points_redemptions_request_key ON points_redemptions(request_key) WHERE request_key <> ''").run();

    const defaults = [
      ["price_mode", "auto"],
      ["contact_text", "للتواصل مع الإدارة: @DCo_Sy"],
      ["bot_dev_contact", "لطلب صناعة بوت احترافي مخصص تواصل مع الإدارة: @DCo_Sy"],
      ["support_bot_text", "💝 لدعم استمرار وتطوير البوت يمكنك المساهمة عبر التواصل مع الإدارة أو مشاركة البوت مع أصدقائك:\n@DCo_Sy"],
      ["sham_cash_link", "لم تحدد الإدارة رابط شام كاش بعد — يرجى مراجعة الإدارة."],
      ["sham_fee_per_100_usd", "1"],
      ["sham_buy_margin_pct", "0"],
      ["sham_sell_margin_pct", "0"],
      ["force_sub_enabled", "0"],
      ["force_sub_channel", "@DCo_Sy"],
      ["force_sub_url", "https://t.me/DCo_Sy"],
      ["fluct_alert_enabled", "1"],
      ["fluct_min_pct", "1.0"],
      ["fluct_cooldown_min", "30"],
      ["last_fluct_post", ""],
      ["ad_digest_msg_id", ""],
      ["faq_intro", "الأسئلة الشائعة"],
      ["last_error", ""],
      ["maintenance_mode", "0"],
      ["maintenance_msg", "البوت قيد الصيانة حالياً، يرجى المحاولة لاحقاً."],
      ["show_menu", "1"],
      ["feat_rates", "1"],
      ["feat_gold", "1"],
      ["feat_calc", "1"],
      ["feat_goldcalc", "1"],
      ["feat_sham_exchange", "1"],
      ["feat_alerts", "1"],
      ["feat_ads", "1"],
      ["feat_make_bot", "1"],
      ["feat_my_bots", "1"],
      ["feat_allrates", "1"],
      ["feat_faq", "1"],
      ["feat_support", "1"],
      ["feat_contact", "1"],
      ["feat_support_bot", "1"],
      ["feat_refresh", "1"],
      ["feat_language", "1"],
      ["feat_share", "1"],
      ["feat_channel", "1"],
      ["feat_referrals", "0"],
      ["points_referral_reward", "200"],
      ["points_topup_enabled", "0"],
      ["points_topup_rate_points_per_1000", "0"],
      ["points_min_topup_amount", "0"],
      ["points_redemption_enabled", "0"],
      ["points_per_currency_unit", "0"],
      ["points_min_redemption", "0"],
      ["points_max_redemption", "0"],
      ["points_promo_enabled", "0"],
      ["raffles_enabled", "0"],
      ["raffle_ticket_sales_enabled", "0"],
      ["raffle_test_mode", "0"],
      ["ad_promo_text", "🚀 ضاعف مبيعاتك ووصل لآلاف المهتمين يومياً!\n━━━━━━━━━━━━━━━━━━\nهل لديك متجر، شركة، قناة، بوت، أو خدمة وتريد انتشاراً حقيقياً في سوريا؟ 🇸🇾\nمنصة Syria Cash تضع إعلانك أمام جمهور نشط يتابع الأسعار والخدمات على مدار الساعة!\n\n💎 لماذا الإعلان معنا هو خيارك الأذكى؟\n🔹 وصول مباشر لجمهور حقيقي ومستهدف يومياً.\n🔹 عرض احترافي متكامل لإعلانك (نص + رابط مباشر + رقم هاتف + موقع على الخريطة + صور).\n🔹 باقات مرنة تناسب ميزانيتك (يومي / 3 أيام / أسبوعي) وتفعيل فوري.\n\n🔥 لا تفوّت الفرصة واجعل مشروعك في الصدارة!\n👇 اختر الباقة المناسبة لك من الأزرار بالأسفل وابدأ إعلانك الآن:"],
      ["ad_enabled", "0"],
      ["ad_text", ""],
      ["ad_url", ""],
      ["ad_expires_at", ""]
    ];

    await database(env).batch(
      defaults.map(([k, v]) =>
        database(env).prepare("INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)").bind(k, v)
      )
    );

    const faqCount = await database(env).prepare("SELECT COUNT(*) n FROM faq").first();
    if (!faqCount?.n) {
      const items = [
        ["كيف أحصل على الأسعار؟", "اختر أسعار العملات أو الذهب من القائمة الرئيسية.", "How do I get prices?", "Choose exchange rates or gold prices from the main menu."],
        ["هل الأسعار محدثة؟", "يتم تحديث الأسعار تلقائياً بتوقيت دمشق عند تفعيل الوضع التلقائي، ويمكن للإدارة تحديثها يدوياً.", "Are prices updated?", "Prices are updated automatically in Damascus time when automatic mode is enabled."],
        ["هل الأسعار نهائية؟", "الأسعار إرشادية وقد تختلف عن أسعار التعامل الفعلية لدى الصرافين.", "Are prices final?", "Prices are indicative and may differ from actual exchange rates."]
      ];
      await database(env).batch(
        items.map(x =>
          database(env).prepare("INSERT INTO faq(question_ar,answer_ar,question_en,answer_en) VALUES(?,?,?,?)").bind(...x)
        )
      );
    }

    const plansSeeded = await setting(env, "default_plans_seeded", "0");
    const planCount = await database(env).prepare("SELECT COUNT(*) n FROM ad_plans").first();
    if (plansSeeded !== "1" && !planCount?.n) {
      const defaultPlans = [
        ["24 ساعة", 24, "10$"],
        ["3 أيام", 72, "25$"],
        ["أسبوع", 168, "50$"]
      ];
      await database(env).batch(
        defaultPlans.map(p =>
          database(env).prepare("INSERT INTO ad_plans(label,duration_hours,price_text,active) VALUES(?,?,?,1)").bind(...p)
        )
      );
    }
    if (plansSeeded !== "1") {
      await putSetting(env, "default_plans_seeded", "1");
    }

    DB_INITIALIZED = true;
  } catch (e) {
    DB_INITIALIZED = false;
    throw e;
  }
}

async function init(env) {
  if (DB_INITIALIZED) return;
  if (DB_INIT_PROMISE) return DB_INIT_PROMISE;
  DB_INIT_PROMISE = initOnce(env);
  try {
    await DB_INIT_PROMISE;
  } finally {
    DB_INIT_PROMISE = null;
  }
}

async function settingsMany(env, keys) {
  const values = new Map();
  const missing = [];
  const ts = Date.now();

  for (const key of keys) {
    const cached = SETTINGS_CACHE.get(key);
    if (cached && ts - cached.ts < SETTINGS_TTL_MS) {
      values.set(key, cached.val);
    } else if (!missing.includes(key)) {
      missing.push(key);
    }
  }

  if (missing.length) {
    const placeholders = missing.map(() => "?").join(",");
    const rows = await database(env).prepare(
      `SELECT key, value FROM settings WHERE key IN (${placeholders})`
    ).bind(...missing).all();
    const found = new Map((rows.results || []).map(row => [row.key, row.value]));

    for (const key of missing) {
      const val = found.has(key) ? found.get(key) : null;
      SETTINGS_CACHE.set(key, { val, ts });
      values.set(key, val);
    }
  }

  return values;
}

async function featuresEnabled(env, keys) {
  const settingKeys = [...new Set(keys.map(key => FEATURES[key]?.[2]).filter(Boolean))];
  const values = await settingsMany(env, settingKeys);
  return Object.fromEntries(keys.map(key => {
    const settingKey = FEATURES[key]?.[2];
    return [key, settingKey ? (values.get(settingKey) ?? "1") === "1" : true];
  }));
}

async function isFeatureEnabled(env, key) {
  const cfg = FEATURES[key];
  if (!cfg) return true;
  return (await setting(env, cfg[2], "1")) === "1";
}

function featureDisabledMsg(lang = "ar") {
  return lang === "en"
    ? "⛔ This feature is currently disabled by the administration."
    : "⛔ هذه الميزة معطّلة مؤقتاً من قبل الإدارة.";
}

async function setting(env, key, fallback = null) {
  const cached = SETTINGS_CACHE.get(key);
  if (cached && Date.now() - cached.ts < SETTINGS_TTL_MS) {
    return cached.val ?? fallback;
  }
  const r = await database(env).prepare("SELECT value FROM settings WHERE key=?").bind(key).first();
  const val = r?.value ?? null;
  SETTINGS_CACHE.set(key, { val, ts: Date.now() });
  return val ?? fallback;
}

async function putSetting(env, key, value) {
  const strVal = String(value);
  await database(env).prepare(`
    INSERT INTO settings(key,value,updated_at)
    VALUES(?,?,?)
    ON CONFLICT(key) DO UPDATE SET
      value=excluded.value,
      updated_at=excluded.updated_at
  `).bind(key, strVal, now()).run();
  SETTINGS_CACHE.set(key, { val: strVal, ts: Date.now() });
}

async function log(env, action, details = "") {
  const adminIds = getAdminIds(env).join(",") || String(env.ADMIN_ID || "");
  await database(env).prepare(`
    INSERT INTO admin_logs(admin_id,action,details,created_at)
    VALUES(?,?,?,?)
  `).bind(adminIds, action, String(details).slice(0, 2000), now()).run();
}

async function activity(env, id, action, details = "") {
  await database(env).prepare(`
    INSERT INTO user_activity(telegram_id,action,details,created_at)
    VALUES(?,?,?,?)
  `).bind(String(id), action, String(details).slice(0, 300), now()).run();
}

async function userOperationsView(env, userId, lang = "ar") {
  const en = lang === "en";
  const [shamRes, adRes, supportRes, alertRes] = await Promise.all([
    database(env).prepare("SELECT COUNT(*) AS total FROM sham_exchanges WHERE telegram_id=?").bind(String(userId)).first(),
    database(env).prepare("SELECT COUNT(*) AS total FROM ad_requests WHERE telegram_id=?").bind(String(userId)).first(),
    database(env).prepare("SELECT COUNT(*) AS total FROM support_messages WHERE telegram_id=?").bind(String(userId)).first(),
    database(env).prepare("SELECT COUNT(*) AS total FROM price_alerts WHERE telegram_id=?").bind(String(userId)).first()
  ]);
  const counts = { sham:Number(shamRes?.total||0), ad:Number(adRes?.total||0), support:Number(supportRes?.total||0), alert:Number(alertRes?.total||0) };
  const sections = [
    {kind:"sham",label:en?"💸 Exchanges":"💸 التصريف",count:counts.sham},
    {kind:"ad",label:en?"📣 Ads":"📣 الإعلانات",count:counts.ad},
    {kind:"support",label:en?"💬 Support":"💬 الدعم",count:counts.support},
    {kind:"alert",label:en?"🎯 Alerts":"🎯 التنبيهات",count:counts.alert}
  ];
  const rows=[];
  for(let i=0;i<sections.length;i+=2){
    rows.push(sections.slice(i,i+2).map(s=>({text:`${s.label} (${s.count})`,callback_data:`ops_section_${s.kind}`})));
  }
  rows.push([{text:en?"↩️ Back to home":"العودة إلى الرئيسية",callback_data:"home"}]);
  return {
    text:en?"📋 <b>My Operations</b>\nBrowse your history by category.":"📋 <b>سجل عملياتي</b>\nتصفّح عملياتك وطلباتك حسب القسم، واختر ما تريد الاطلاع على تفاصيله.",
    keyboard:{inline_keyboard:rows}
  };
}


async function accountSummaryView(env,userId,period="all",lang="ar"){
  const en=lang==="en";
  const labels={day:en?"Today":"اليوم",month:en?"This month":"هذا الشهر",all:en?"All time":"كل المدة"};
  if(!labels[period])period="all";
  let cond="";
  if(period==="day")cond=" AND date(created_at,'+3 hours')=date('now','+3 hours')";
  if(period==="month")cond=" AND date(created_at,'+3 hours')>=date('now','+3 hours','start of month') AND date(created_at,'+3 hours')<date('now','+3 hours','start of month','+1 month')";
  const tables=["sham_exchanges","ad_requests","support_messages","price_alerts"];
  const counts=await Promise.all(tables.map(t=>database(env).prepare("SELECT COUNT(*) AS total FROM "+t+" WHERE telegram_id=?"+cond).bind(String(userId)).first()));
  const total=counts.reduce((n,x)=>n+Number(x&&x.total||0),0);
  const [amounts,completed,pending,rejected]=await Promise.all([
    database(env).prepare("SELECT currency_code,COUNT(*) AS total,SUM(COALESCE(send_amount_num,CAST(sent_amount AS REAL),0)) AS amount FROM sham_exchanges WHERE telegram_id=?"+cond+" GROUP BY currency_code ORDER BY currency_code").bind(String(userId)).all(),
    database(env).prepare("SELECT COUNT(*) AS total FROM sham_exchanges WHERE telegram_id=? AND status IN ('completed','approved')"+cond).bind(String(userId)).first(),
    database(env).prepare("SELECT COUNT(*) AS total FROM sham_exchanges WHERE telegram_id=? AND status IN ('pending','processing','payment_review','pending_payment')"+cond).bind(String(userId)).first(),
    database(env).prepare("SELECT COUNT(*) AS total FROM sham_exchanges WHERE telegram_id=? AND status IN ('rejected','payment_rejected')"+cond).bind(String(userId)).first()
  ]);
  let out="📊 <b>"+(en?"Account Summary":"ملخص حسابي")+"</b>\n🗓️ "+labels[period]+"\n━━━━━━━━━━━━━━━━━━\n";
  out+=(en?"Total records":"إجمالي السجلات")+": <b>"+total+"</b>\n";
  out+=(en?"Completed exchanges":"عمليات التصريف المكتملة")+": <b>"+Number(completed&&completed.total||0)+"</b>\n";
  out+=(en?"Pending exchanges":"عمليات التصريف المعلقة")+": <b>"+Number(pending&&pending.total||0)+"</b>\n";
  out+=(en?"Rejected exchanges":"عمليات التصريف المرفوضة")+": <b>"+Number(rejected&&rejected.total||0)+"</b>\n\n";
  out+="<b>"+(en?"Sent amounts by currency":"المبالغ المرسلة حسب العملة")+"</b>\n";
  const rows=amounts.results||[];
  out+=rows.length?rows.map(x=>"• "+esc(x.currency_code)+": <b>"+fmt(Number(x.amount||0),2)+"</b> ("+Number(x.total||0)+")").join("\n"):(en?"No exchange amounts in this period.":"لا توجد مبالغ تصريف ضمن هذه الفترة.");
  return {text:out,keyboard:{inline_keyboard:[
    [{text:en?"Today 📅":"اليوم 📅",callback_data:"summary_day"},{text:en?"This month 📆":"هذا الشهر 📆",callback_data:"summary_month"}],
    [{text:en?"📚 All time":"كل المدة",callback_data:"summary_all"}],
    [{text:en?"🏠 Home":"🏠 الرئيسية",callback_data:"home"}]
  ]}};
}


async function searchOperationView(env,userId,query,lang="ar"){
  const en=lang==="en", raw=String(query||"").trim(), value=normalizeDigits(raw);
  const idMatch=/^\d+$/.test(value)?Number(value):0;
  const amount=Number(value), hasAmount=value!==""&&Number.isFinite(amount)&&amount>0;
  if(!raw||raw.length>80)return {text:en?"Enter a valid operation number or amount.":"أدخل رقم عملية أو مبلغاً صحيحاً.",keyboard:{inline_keyboard:[[{text:en?"🏠 Home":"🏠 الرئيسية",callback_data:"home"}]]}};
  const specs=[["sham","sham_exchanges","id,sent_amount,currency_code,status,created_at"],["ad","ad_requests","id,price_amount,price_currency,price_text,status,created_at"],["support","support_messages","id,status,created_at"],["alert","price_alerts","id,currency_code,target_price,active,triggered_at,created_at"]];
  const found=[];
  for(const spec of specs){
    const kind=spec[0],table=spec[1],fields=spec[2];
    if(idMatch){
      const r=await database(env).prepare("SELECT "+fields+" FROM "+table+" WHERE telegram_id=? AND id=? LIMIT 1").bind(String(userId),idMatch).all();
      for(const x of r.results||[])found.push({kind,...x});
    }
    if(hasAmount&&kind==="sham"){
      const r=await database(env).prepare("SELECT "+fields+" FROM "+table+" WHERE telegram_id=? AND (CAST(sent_amount AS REAL)=? OR send_amount_num=?) ORDER BY id DESC LIMIT 5").bind(String(userId),amount,amount).all();
      for(const x of r.results||[])if(!found.some(y=>y.kind===kind&&y.id===x.id))found.push({kind,...x});
    }
    if(hasAmount&&kind==="ad"){
      const r=await database(env).prepare("SELECT "+fields+" FROM "+table+" WHERE telegram_id=? AND price_amount=? ORDER BY id DESC LIMIT 5").bind(String(userId),amount).all();
      for(const x of r.results||[])if(!found.some(y=>y.kind===kind&&y.id===x.id))found.push({kind,...x});
    }
  }
  found.sort((a,b)=>String(b.created_at||"").localeCompare(String(a.created_at||"")));
  const results=found.slice(0,10);
  if(!results.length)return {text:en?"🔎 No matching operations found. Try another number or amount.":"🔎 لم نعثر على عملية مطابقة. جرّب رقم عملية أو مبلغاً آخر.",keyboard:{inline_keyboard:[[{text:en?"🔎 Search again":"🔎 بحث جديد",callback_data:"operation_search"}],[{text:en?"🏠 Home":"🏠 الرئيسية",callback_data:"home"}]]}};
  const resultButtons=results.map(x=>({text:(x.kind==="sham"?"💸 ":x.kind==="ad"?"📣 ":x.kind==="support"?"💬 ":"🎯 ")+(en?"Record ":"عملية ")+x.id+" · "+String(x.status||"").slice(0,12),callback_data:"op_"+x.kind+"_"+x.id}));
  const rows=[];
  for(let i=0;i<resultButtons.length;i+=2)rows.push(resultButtons.slice(i,i+2));
  rows.push([{text:en?"🔎 Search again":"🔎 بحث جديد",callback_data:"operation_search"}],[{text:en?"🏠 Home":"🏠 الرئيسية",callback_data:"home"}]);
  return {text:(en?"🔎 <b>Search Results</b>":"🔎 <b>نتائج البحث</b>")+"\n"+(en?"Matches":"النتائج")+": "+results.length,keyboard:{inline_keyboard:rows}};
}


const FAVORITE_SERVICES=[
  {key:"rates",ar:"💱 أسعار العملات",en:"💱 Currency rates",callback:"rates",feature:"rates"},
  {key:"gold",ar:"🥇 أسعار الذهب",en:"🥇 Gold prices",callback:"gold",feature:"gold"},
  {key:"calc",ar:"🧮 حاسبة العملات",en:"🧮 Currency calculator",callback:"calc",feature:"calc"},
  {key:"goldcalc",ar:"⚖️ حاسبة الذهب",en:"⚖️ Gold calculator",callback:"goldcalc",feature:"goldcalc"},
  {key:"sham_exchange",ar:"💸 تصريف شام كاش",en:"💸 Sham Cash exchange",callback:"sham_exchange",feature:"sham_exchange"},
  {key:"hub_alerts",ar:"🎯 التنبيهات",en:"🎯 Price alerts",callback:"hub_alerts",feature:"alerts"},
  {key:"hub_ads",ar:"📣 الإعلانات",en:"📣 Sponsored ads",callback:"hub_ads",feature:"ads"},
  {key:"hub_bots",ar:"🤖 البوتات والخدمات",en:"🤖 Bots & services",callback:"hub_bots",feature:"make_bot"}
];

async function favoritesView(env,userId,lang="ar",manage=false){
  const en=lang==="en";
  const r=await database(env).prepare("SELECT service_key FROM user_favorite_services WHERE telegram_id=? ORDER BY created_at DESC").bind(String(userId)).all();
  const saved=new Set((r.results||[]).map(x=>x.service_key));
  const flags=await featuresEnabled(env,["rates","gold","calc","goldcalc","sham_exchange","alerts","ads","make_bot"]);
  const available=FAVORITE_SERVICES.filter(x=>flags[x.feature]);
  const rows=[];
  if(manage){
    for(let i=0;i<available.length;i+=2){
      rows.push(available.slice(i,i+2).map(item=>({text:(saved.has(item.key)?"⭐ ":"☆ ")+(en?item.en:item.ar),callback_data:"fav_toggle_"+item.key})));
    }
    rows.push([{text:en?"↩️ Back":"↩️ رجوع",callback_data:"my_favorites"}]);
    return {text:en?"⭐ <b>Manage Favorites</b>\nTap a service to add or remove it.":"⭐ <b>إدارة الخدمات المفضلة</b>\nاضغط على الخدمة لإضافتها إلى المفضلة أو إزالتها.",keyboard:{inline_keyboard:rows}};
  }
  const savedItems=available.filter(x=>saved.has(x.key));
  for(let i=0;i<savedItems.length;i+=2){
    rows.push(savedItems.slice(i,i+2).map(item=>({text:en?item.en:item.ar,callback_data:item.callback})));
  }
  if(!rows.length)rows.push([{text:en?"No favorites yet":"لم تضف خدمات للمفضلة بعد",callback_data:"favorites_manage"}]);
  rows.push([{text:en?"⚙️ Manage favorites":"⚙️ إدارة المفضلة",callback_data:"favorites_manage"}]);
  rows.push([{text:en?"🏠 Home":"🏠 الرئيسية",callback_data:"home"}]);
  return {text:en?"⭐ <b>My Favorites</b>\nYour frequently used services in one place.":"⭐ <b>خدماتي المفضلة</b>\nخدماتك الأكثر استخداماً في مكان واحد.",keyboard:{inline_keyboard:rows}};
}

async function toggleFavorite(env,userId,key){
  if(!FAVORITE_SERVICES.some(x=>x.key===key))return;
  const existing=await database(env).prepare("SELECT 1 AS ok FROM user_favorite_services WHERE telegram_id=? AND service_key=?").bind(String(userId),key).first();
  if(existing)await database(env).prepare("DELETE FROM user_favorite_services WHERE telegram_id=? AND service_key=?").bind(String(userId),key).run();
  else await database(env).prepare("INSERT OR IGNORE INTO user_favorite_services(telegram_id,service_key) VALUES(?,?)").bind(String(userId),key).run();
}

function operationsSectionKeyboard(lang="ar"){
  const en=lang==="en";
  return {inline_keyboard:[
    [{text:en?"↩️ Back to my operations":"العودة إلى سجل عملياتي",callback_data:"my_operations"}],
    [{text:en?"🏠 Home":"العودة إلى الرئيسية",callback_data:"home"}]
  ]};
}

function operationsPeriodKeyboard(kind,lang="ar"){
  const en=lang==="en";
  return {inline_keyboard:[
    [{text:en?"Today 📅":"اليوم 📅",callback_data:"ops_period_"+kind+"_day"},{text:en?"This week 🗓️":"هذا الأسبوع 🗓️",callback_data:"ops_period_"+kind+"_week"}],
    [{text:en?"This month 📆":"هذا الشهر 📆",callback_data:"ops_period_"+kind+"_month"},{text:en?"This year 📊":"هذه السنة 📊",callback_data:"ops_period_"+kind+"_year"}],
    [{text:en?"All operations 📚":"كل العمليات 📚",callback_data:"ops_period_"+kind+"_all"}],
    [{text:en?"↩️ Back to my operations":"العودة إلى سجل عملياتي",callback_data:"my_operations"}],
    [{text:en?"🏠 Back to main menu":"العودة إلى الرئيسية",callback_data:"home"}]
  ]};
}

async function userShamStatusView(env,userId,lang="ar"){
  const en=lang==="en";
  const [pending,completed,rejected,refunded]=await Promise.all([
    database(env).prepare("SELECT COUNT(*) AS n FROM sham_exchanges WHERE telegram_id=? AND status IN ('pending','processing','payment_review','pending_payment')").bind(String(userId)).first(),
    database(env).prepare("SELECT COUNT(*) AS n FROM sham_exchanges WHERE telegram_id=? AND status IN ('completed','approved')").bind(String(userId)).first(),
    database(env).prepare("SELECT COUNT(*) AS n FROM sham_exchanges WHERE telegram_id=? AND status IN ('rejected','payment_rejected') AND COALESCE(refund_status,'pending')='pending'").bind(String(userId)).first(),
    database(env).prepare("SELECT COUNT(*) AS n FROM sham_exchanges WHERE telegram_id=? AND status IN ('rejected','payment_rejected') AND refund_status='refunded'").bind(String(userId)).first()
  ]);
  const counts={pending:Number(pending?.n||0),completed:Number(completed?.n||0),rejected:Number(rejected?.n||0),refunded:Number(refunded?.n||0)};
  return {
    text:en?"💸 <b>My Sham Cash exchanges</b>\nChoose an operation status.":"📋 <b>سجل عمليات تصريف شام كاش</b>\nاختر حالة العمليات التي تريد عرضها.",
    keyboard:{inline_keyboard:[
      [{text:(en?"⏳ Under review":"⏳ قيد المراجعة")+" ("+counts.pending+")",callback_data:"ops_sham_status_pending"},{text:(en?"✅ Completed":"✅ مكتملة")+" ("+counts.completed+")",callback_data:"ops_sham_status_completed"}],
      [{text:(en?"❌ Rejected":"❌ مرفوضة")+" ("+counts.rejected+")",callback_data:"ops_sham_status_rejected"},{text:(en?"💚 Refund completed":"💚 تمت إعادة المبلغ")+" ("+counts.refunded+")",callback_data:"ops_sham_status_refunded"}],
      [{text:en?"↩️ Back to my operations":"العودة إلى سجل عملياتي",callback_data:"my_operations"}],
      [{text:en?"🏠 Home":"العودة إلى الرئيسية",callback_data:"home"}]
    ]}
  };
}
function userShamStatusPeriodKeyboard(status,lang="ar",showPeriods=true){
  const en=lang==="en";
  const rows=[];
  if(showPeriods){
    rows.push(
      [{text:en?"Today 📅":"اليوم 📅",callback_data:"ops_sham_period_"+status+"_day"},{text:en?"This week 🗓️":"هذا الأسبوع 🗓️",callback_data:"ops_sham_period_"+status+"_week"}],
      [{text:en?"This month 📆":"هذا الشهر 📆",callback_data:"ops_sham_period_"+status+"_month"},{text:en?"This year 📊":"هذه السنة 📊",callback_data:"ops_sham_period_"+status+"_year"}],
      [{text:en?"All operations 📚":"كل العمليات 📚",callback_data:"ops_sham_period_"+status+"_all"}]
    );
  }else{
    rows.push(
      [{text:en?"⏳ Under review":"⏳ قيد المراجعة",callback_data:"ops_sham_status_pending"},{text:en?"✅ Completed":"✅ مكتملة",callback_data:"ops_sham_status_completed"}],
      [{text:en?"❌ Rejected":"❌ مرفوضة",callback_data:"ops_sham_status_rejected"},{text:en?"💚 Refund completed":"💚 تمت إعادة المبلغ",callback_data:"ops_sham_status_refunded"}]
    );
  }
  rows.push([{text:en?"↩️ Back to my operations":"العودة إلى سجل عملياتي",callback_data:"my_operations"}]);
  rows.push([{text:en?"🏠 Back to main menu":"العودة إلى الرئيسية",callback_data:"home"}]);
  return {inline_keyboard:rows};
}
async function userShamStatusPeriodView(env,userId,status,lang="ar"){
  const en=lang==="en";
  const allowed=["pending","completed","rejected","refunded"];
  if(!allowed.includes(status))return {text:en?"Invalid status.":"حالة غير صالحة.",keyboard:(await userShamStatusView(env,userId,lang)).keyboard};
  const titles={pending:en?"⏳ Under review":"⏳ قيد المراجعة",completed:en?"✅ Completed":"✅ مكتملة",rejected:en?"❌ Rejected":"❌ مرفوضة",refunded:en?"💚 Refund completed":"💚 تمت إعادة المبلغ"};
  return {text:"📋 <b>"+(en?"My Sham Cash exchanges":"سجل عمليات تصريف شام كاش")+"</b>\n"+titles[status]+"\n"+(en?"Choose a time period to view matching operations.":"اختر الفترة الزمنية لعرض العمليات المطابقة."),keyboard:userShamStatusPeriodKeyboard(status,lang,true)};
}
async function userOperationsSectionView(env,userId,kind,lang="ar"){
  const en=lang==="en";
  const titles={
    sham:en?"💸 <b>Sham Cash exchanges</b>":"💸 <b>عمليات تصريف شام كاش</b>",
    ad:en?"📣 <b>Sponsored ads</b>":"📣 <b>طلبات الإعلانات</b>",
    support:en?"💬 <b>Support requests</b>":"💬 <b>طلبات الدعم</b>",
    alert:en?"🎯 <b>Price alerts</b>":"🎯 <b>تنبيهات الأسعار</b>"
  };
  if(!titles[kind])return {text:en?"Section not found.":"القسم غير موجود.",keyboard:operationsSectionKeyboard(lang)};
  if(kind==="sham")return await userShamStatusView(env,userId,lang);
  return {text:titles[kind]+"\n"+(en?"Choose a time period to view matching records.":"اختر الفترة الزمنية لعرض العمليات التابعة لها."),keyboard:operationsPeriodKeyboard(kind,lang)};
}

async function userOperationsPeriodView(env,userId,kind,period,lang="ar",statusFilter="all"){
  const en=lang==="en";
  const configs={
    sham:{table:"sham_exchanges",fields:"id,sent_amount,currency_code,status,refund_status",title:en?"💸 Exchanges":"💸 التصريف"},
    ad:{table:"ad_requests",fields:"id,duration_label,price_text,status",title:en?"📣 Ads":"📣 الإعلانات"},
    support:{table:"support_messages",fields:"id,status",title:en?"💬 Support":"💬 الدعم"},
    alert:{table:"price_alerts",fields:"id,currency_code,target_price,direction,active,triggered_at",title:en?"🎯 Alerts":"🎯 التنبيهات"}
  };
  const cfg=configs[kind],allowed=["day","week","month","year","all"];
  if(!cfg||!allowed.includes(period))return {text:en?"Invalid selection.":"اختيار غير صالح.",keyboard:operationsSectionKeyboard(lang)};
  let dateCondition="";
  if(period==="day")dateCondition=" AND date(created_at,'+3 hours')=date('now','+3 hours')";
  if(period==="week")dateCondition=" AND date(created_at,'+3 hours')>=date('now','+3 hours','-'||((CAST(strftime('%w',datetime('now','+3 hours')) AS INTEGER)+6)%7)||' days') AND date(created_at,'+3 hours')<date('now','+3 hours','+'||(7-((CAST(strftime('%w',datetime('now','+3 hours')) AS INTEGER)+6)%7))||' days')";
  if(period==="month")dateCondition=" AND date(created_at,'+3 hours')>=date('now','+3 hours','start of month') AND date(created_at,'+3 hours')<date('now','+3 hours','start of month','+1 month')";
  if(period==="year")dateCondition=" AND date(created_at,'+3 hours')>=date('now','+3 hours','start of year') AND date(created_at,'+3 hours')<date('now','+3 hours','start of year','+1 year')";
  let statusCondition="";
  if(kind==="sham"){
    const filters={
      pending:"status IN ('pending','processing','payment_review','pending_payment')",
      completed:"status IN ('completed','approved')",
      rejected:"status IN ('rejected','payment_rejected') AND COALESCE(refund_status,'pending')='pending'",
      refunded:"status IN ('rejected','payment_rejected') AND refund_status='refunded'"
    };
    if(!filters[statusFilter])return {text:en?"Invalid status.":"حالة غير صالحة.",keyboard:(await userShamStatusView(env,userId,lang)).keyboard};
    statusCondition=" AND "+filters[statusFilter];
  }
  const r=await database(env).prepare("SELECT "+cfg.fields+" FROM "+cfg.table+" WHERE telegram_id=?"+statusCondition+dateCondition+" ORDER BY id DESC LIMIT 30").bind(String(userId)).all();
  const items=r.results||[];
  const labels={day:en?"Today":"اليوم",week:en?"This week":"هذا الأسبوع",month:en?"This month":"هذا الشهر",year:en?"This year":"هذه السنة",all:en?"All operations":"كل الفترات"};
  const statusTitles={pending:en?"Under review":"قيد المراجعة",completed:en?"Completed":"مكتملة",rejected:en?"Rejected":"مرفوضة",refunded:en?"Refund completed":"تمت إعادة المبلغ"};
  const heading=cfg.title+(kind==="sham"?" · "+statusTitles[statusFilter]:"")+" · "+labels[period];
  const shamKeyboard=()=>userShamStatusPeriodKeyboard(statusFilter,lang,false);
  if(!items.length)return {text:heading+"\n\n"+(en?"No records found for this period.":"لا توجد عمليات ضمن هذه الفترة."),keyboard:kind==="sham"?shamKeyboard():operationsPeriodKeyboard(kind,lang)};
  const statusMark=status=>{
    if(["completed","approved","replied"].includes(String(status)))return "🟢";
    if(["rejected","payment_rejected"].includes(String(status)))return "🔴";
    if(["pending","new","pending_payment","payment_review","processing","needs_review"].includes(String(status)))return "🟡";
    return "⚪";
  };
  const shortAmount=value=>{
    const n=Number(value);
    if(!Number.isFinite(n))return String(value??"").slice(0,6);
    if(Math.abs(n)>=1000000)return (n/1000000).toFixed(n%1000000===0?0:1)+"M";
    if(Math.abs(n)>=1000)return (n/1000).toFixed(n%1000===0?0:1)+"K";
    return String(n);
  };
  const buttonText=x=>{
    let detail="",mark="⚪";
    if(kind==="sham"){detail=[shortAmount(x.sent_amount),String(x.currency_code||"").slice(0,3)].filter(Boolean).join(" ");mark=statusFilter==="refunded"?"💚":statusFilter==="rejected"?"🔴":statusMark(x.status);}
    else if(kind==="ad"){detail=String(x.duration_label||x.price_text||(en?"Ad":"إعلان")).replace(/\s+/g," ").trim().slice(0,9);mark=statusMark(x.status);}
    else if(kind==="support"){detail=en?"Support":"دعم";mark=statusMark(x.status);}
    else if(kind==="alert"){detail=[String(x.currency_code||"").slice(0,3),shortAmount(x.target_price)].filter(Boolean).join(" ");mark=x.triggered_at?"🔔":Number(x.active)===1?"🟢":"⚪";}
    return (detail||(en?"Record":"طلب"))+" "+mark;
  };
  const rows=[];
  for(let i=0;i<items.length;i+=2)rows.push(items.slice(i,i+2).map(x=>({text:buttonText(x),callback_data:"op_"+kind+"_"+x.id})));
  if(kind==="sham")rows.push(...shamKeyboard().inline_keyboard);
  else{
    rows.push([{text:en?"↩️ Periods":"↩️ الفترات",callback_data:"ops_section_"+kind}]);
    rows.push(...operationsSectionKeyboard(lang).inline_keyboard);
  }
  return {text:heading+"\n"+(en?"Select a record to view its full details.":"اختر العملية لعرض تفاصيلها الكاملة.")+"\n\n"+(en?"Total":"الإجمالي")+": "+items.length,keyboard:{inline_keyboard:rows}};
}
async function userSupportHistoryView(env,userId,lang="ar") {
  const en=lang==="en";
  const r=await database(env).prepare("SELECT id,message,admin_reply,status,created_at,replied_at FROM support_messages WHERE telegram_id=? ORDER BY id DESC LIMIT 5").bind(String(userId)).all();
  const list=r.results||[];
  if(!list.length)return {text:en?"💬 You have no support requests yet.":"💬 ليس لديك طلبات دعم سابقة.",keyboard:actionBar(lang,{back:"hub_help",cancel:false,includeHome:true})};
  let text=en?"💬 <b>My Support Requests</b>":"💬 <b>طلبات الدعم الخاصة بي</b>";
  const rows=[];
  for(const x of list){
    const status=x.status==="replied"?(en?"Replied":"تم الرد"):(en?"Awaiting reply":"بانتظار الرد");
    text+="\n\n━━━━━━━━━━━━━━━━━━\n💬 <b>"+(en?"Support request":"طلب دعم")+" #"+x.id+"</b>\n📌 "+(en?"Status":"الحالة")+": <b>"+esc(status)+"</b>\n📝 "+esc(String(x.message||"").replace(/\s+/g," ").slice(0,150))+"\n🕒 "+esc(fmtSyriaTime(x.created_at))+(x.replied_at?"\n📩 "+(en?"Replied":"تاريخ الرد")+": "+esc(fmtSyriaTime(x.replied_at)):"");
    rows.push({text:en?"🔎 View request #"+x.id:"🔎 عرض الطلب #"+x.id,callback_data:"op_support_"+x.id});
  }
  const requestRows=[];
  for(let i=0;i<rows.length;i+=2)requestRows.push(rows.slice(i,i+2));
  requestRows.push(...actionBar(lang,{back:"hub_help",cancel:false,includeHome:true}).inline_keyboard);
  return {text:safeHtmlSlice(text,3900),keyboard:{inline_keyboard:requestRows}};
}

function operationDetailKeyboard(lang,backData,receiptText="",receiptUrl=""){
  const en=lang==="en";
  const rows=[];
  if(receiptText){
    const plain=String(receiptText).replace(/<[^>]*>/g,"").replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">");
    const copyText=plain.slice(0,240);
    rows.push([
      {text:en?"📋 Copy summary":"📋 نسخ ملخص الإيصال",copy_text:{text:copyText}},
      {text:en?"📤 Share receipt":"📤 مشاركة الإيصال",url:"https://t.me/share/url?text="+encodeURIComponent(plain)}
    ]);
  }
  if(receiptUrl) rows.push([{text:en?"🧾 Open receipt in Telegram":"🧾 عرض الإيصال داخل Telegram",web_app:{url:receiptUrl}}]);
  rows.push([
    {text:en?"↩️ Back":"↩️ رجوع",callback_data:backData},
    {text:en?"🏠 Home":"🏠 الرئيسية",callback_data:"home"}
  ]);
  return {inline_keyboard:rows};
}
async function createReceiptToken(env,userId,receipt,origin){
  const bytes=new Uint8Array(24); crypto.getRandomValues(bytes);
  const token=[...bytes].map(v=>v.toString(16).padStart(2,"0")).join("");
  const expiresAt=new Date(Date.now()+10*60*1000).toISOString();
  await database(env).prepare("INSERT INTO receipt_tokens(token,telegram_id,receipt_json,expires_at) VALUES(?,?,?,?)")
    .bind(token,String(userId),JSON.stringify(receipt),expiresAt).run();
  await database(env).prepare("DELETE FROM receipt_tokens WHERE expires_at<?").bind(new Date(Date.now()-24*60*60*1000).toISOString()).run();
  await database(env).prepare("DELETE FROM receipt_downloads WHERE expires_at<?").bind(new Date().toISOString()).run();
  return String(origin||"").replace(/\/$/,"")+"/receipt/"+token;
}
async function userOperationDetailView(env,userId,kind,itemId,lang="ar",origin="",isAdmin=false) {
  const en=lang==="en", id=Number(itemId);
  if(!Number.isInteger(id)||id<=0)return {text:en?"Operation not found.":"العملية غير موجودة.",keyboard:operationDetailKeyboard(lang,"my_operations")};
  let x=null, title="", money=null, feeMode="";
  if(kind==="sham"){x=isAdmin?await database(env).prepare("SELECT * FROM sham_exchanges WHERE id=?").bind(id).first():await database(env).prepare("SELECT * FROM sham_exchanges WHERE id=? AND telegram_id=?").bind(id,String(userId)).first();title=en?"Sham Cash exchange":"تصريف شام كاش";}
  else if(kind==="ad"){x=await database(env).prepare("SELECT * FROM ad_requests WHERE id=? AND telegram_id=?").bind(id,String(userId)).first();title=en?"Sponsored ad":"إعلان ممول";}
  else if(kind==="support"){x=await database(env).prepare("SELECT * FROM support_messages WHERE id=? AND telegram_id=?").bind(id,String(userId)).first();title=en?"Support request":"طلب دعم";}
  else if(kind==="alert"){x=await database(env).prepare("SELECT * FROM price_alerts WHERE id=? AND telegram_id=?").bind(id,String(userId)).first();title=en?"Price alert":"تنبيه سعر";}
  if(!x)return {text:en?"Operation not found or not yours.":"العملية غير موجودة أو لا تخصك.",keyboard:operationDetailKeyboard(lang,`ops_section_${kind}`)};
  const statuses={pending:en?"Under review":"قيد المراجعة",completed:en?"Completed":"مكتملة",rejected:en?"Rejected":"مرفوضة",pending_payment:en?"Awaiting payment":"بانتظار الدفع",payment_review:en?"Payment under review":"التحقق من الدفع",payment_rejected:en?"Payment rejected":"إثبات الدفع مرفوض",approved:en?"Published":"تم النشر",processing:en?"Processing":"قيد المعالجة",needs_review:en?"Needs review":"تحتاج مراجعة",new:en?"Awaiting reply":"بانتظار الرد",replied:en?"Replied":"تم الرد"};
  const section=(icon,label,value)=>icon+" <b>"+label+"</b>\n"+value;
  const divider="━━━━━━━━━━━━━━━━━━";
  let body="🔎 <b>"+title+" #"+id+"</b>\n"+divider+"\n\n"+
    section("📌",en?"STATUS":"حالة العملية","<b>"+esc(statuses[x.status]||x.status||"—")+"</b>")+"\n\n"+
    section("🕒",en?"DATE":"التاريخ",esc(fmtSyriaTime(x.created_at)));
  if(kind==="sham"){
    const from=String(x.from_currency||x.currency_code||"").trim()||"—";
    const to=String(x.to_currency||"").trim()||"—";
    const status=String(x.status||"").toLowerCase();
    const rejected=status==="rejected"||status==="payment_rejected";
    const completed=status==="completed";
    const currencyName=code=>({SYP:en?"Syrian pound (SYP)":"ليرة سورية (SYP)",USD:en?"US dollar (USD)":"دولار أمريكي (USD)",TRY:en?"Turkish lira (TRY)":"ليرة تركية (TRY)"}[String(code||"").toUpperCase()]||String(code||"—"));
    money=(value,code)=>{
      if(value===null||value===undefined||String(value).trim()==="")return en?"Not specified":"غير محدد";
      const n=Number(value),decimals=shamCurrencyDecimals(String(code||"").toUpperCase());
      const amount=Number.isFinite(n)?fmt(n,decimals):String(value);
      return amount+" "+currencyName(code);
    };
    feeMode=x.fee_mode==="separate"?(en?"Paid separately":"تُدفع بشكل منفصل"):x.fee_mode==="deduct"?(en?"Deducted from sent amount":"مخصومة من المبلغ المُرسل"):(en?"Not specified":"غير محددة");
    const deliveredLabel=completed
      ? money(x.delivered_amount,to)
      : rejected
        ? (en?"Not transferred — request rejected":"لم يتم التحويل — العملية مرفوضة")
        : (en?"Not transferred yet — awaiting processing":"لم يتم التحويل بعد — بانتظار التنفيذ");
    const customerTotalLabel=completed
      ? (en?"TOTAL RECEIVED FROM CUSTOMER (INCLUDING FEES)":"إجمالي المبلغ المستلم من العميل (شاملاً الأجور)")
      : rejected
        ? (en?"FULL AMOUNT TO BE REFUNDED":"إجمالي المبلغ المُعاد للعميل")
        : (en?"TOTAL DUE FROM CUSTOMER (INCLUDING FEES)":"إجمالي المبلغ المطلوب من العميل (شاملاً الأجور)");
    const refundDone=String(x.refund_status||"").toLowerCase()==="refunded";
    const refundLabel=refundDone
      ? (en?"Full refund completed":"تم إرجاع كامل المبلغ للعميل")
      : (en?"Refund pending — full amount will be returned":"بانتظار إعادة المبلغ بالكامل دون اقتطاع");
    const field=(label,value)=>"▪️ <b>"+label+"</b>\n"+value;
    body="💱 <b>"+(en?"CURRENCY EXCHANGE":"تفاصيل عملية الصرافة")+" #"+id+"</b>\n"+divider+"\n\n"+
      section("📌",en?"STATUS":"حالة العملية","<b>"+esc(statuses[x.status]||x.status||"—")+"</b>")+"\n\n"+
      section("🕒",en?"DATE":"تاريخ العملية",esc(fmtSyriaTime(x.created_at)))+"\n"+
      divider+"\n\n"+
      "📤 <b>"+(en?"CUSTOMER PAYMENT & FEES":"المبلغ المدفوع والأجور")+"</b>\n\n"+
      field(en?"Base amount":"المبلغ الأساسي","<b>"+money(x.sent_amount,from)+"</b>")+"\n\n"+
      field(en?"Exchange fees":"أجور التصريف","<b>"+money(x.fee_amount,x.fee_currency||from)+"</b>")+"\n\n"+
      field(en?"Fee payment method":"طريقة دفع الأجور",esc(feeMode))+"\n\n"+
      field(en?"Amount used for exchange":"المبلغ الخاضع للتصريف","<b>"+money(x.conversion_amount??x.send_amount_num??x.sent_amount,from)+"</b>")+"\n\n"+
      divider+"\n\n"+
      "💰 <b>"+esc(customerTotalLabel)+"</b>\n<b>🟡 "+money(x.total_to_send??x.sent_amount,from)+"</b>\n"+(rejected?"\n"+section("↩️",en?"REFUND STATUS":"حالة إعادة المبلغ","<b>"+(refundDone?"🟢 ":"🟡 ")+esc(refundLabel)+"</b>")+"\n":"\n")+
      divider+"\n\n"+
      "💱 <b>"+(en?"TRANSFER DETAILS":"تفاصيل التحويل")+"</b>\n\n"+
      field(en?"Expected amount":"المبلغ المتوقع","<b>"+money(x.expected_receive,to)+"</b>")+"\n\n"+
      field(en?"Actually transferred":"المبلغ المحوّل فعلياً","<b>"+esc(deliveredLabel)+"</b>")+"\n\n"+
      field(en?"Exchange rate":"سعر التحويل","<code>"+(x.applied_rate===null||x.applied_rate===undefined?"—":"1 "+esc(from)+" = "+esc(fmt(x.applied_rate,8))+" "+esc(to))+"</code>")+"\n\n"+
      divider+"\n\n"+
      section("🧾",en?"TRANSACTION REFERENCE":"مرجع العملية","<code>"+esc(x.tx_id||"—")+"</code>");
  }
  if(kind==="ad"){
    body+="\n\n"+divider+"\n\n"+
      section("📦",en?"AD PLAN":"الباقة","<b>"+esc(x.duration_label||"—")+"</b>")+"\n\n"+
      section("💵",en?"AD FEE":"رسوم الإعلان","<b>"+esc(x.price_text||"—")+"</b>")+"\n\n"+
      section("🧾",en?"PAYMENT REFERENCE":"مرجع الدفع","<code>"+esc(x.payment_tx_id||"—")+"</code>")+
      (x.post_url?"\n\n🔗 <a href=\""+esc(x.post_url)+"\">"+(en?"Published post":"عرض الإعلان المنشور")+"</a>":"");
  }
  if(kind==="support"){
    body+="\n\n"+divider+"\n\n"+
      section("💬",en?"YOUR MESSAGE":"رسالتك",esc(x.message||"—"))+"\n\n"+
      section("📩",en?"ADMIN REPLY":"رد الإدارة",x.admin_reply?esc(x.admin_reply):(en?"No reply yet.":"لم يصل رد بعد."));
  }
  if(kind==="alert"){
    body+="\n\n"+divider+"\n\n"+
      section("💱",en?"CURRENCY":"العملة","<b>"+esc(x.currency_code)+"</b>")+"\n\n"+
      section("🎯",en?"TARGET PRICE":"السعر المطلوب للتنبيه","<b>"+fmt(x.target_price)+" SYP</b>")+"\n\n"+
      section("↕️",en?"DIRECTION":"الاتجاه","<b>"+esc(x.direction)+"</b>")+"\n\n"+
      section("📌",en?"ALERT STATUS":"حالة التنبيه","<b>"+(Number(x.paused)===1?(en?"Paused":"متوقف مؤقتاً"):Number(x.active)===1?(en?"Active":"نشط"):(en?"Triggered":"تم تفعيله"))+"</b>")+"\n\n"+
      section("🕒",en?"LAST UPDATE":"آخر تحديث",esc(fmtSyriaTime(x.triggered_at||x.created_at)));
  }
  // Create a short-lived, owner-bound image receipt only when the user opens an operation.
  const statusCode=String(x.status||"pending").toLowerCase();
  const receiptDetails=[];
  let receipt={
    kind,number:id,date:fmtSyriaTime(x.created_at),statusCode,
    status:statuses[x.status]||x.status|| (en?"Pending":"قيد المراجعة"),
    language:lang,title:kind==="sham"?(en?"Currency exchange receipt":"إيصال صرافة"):title,
    details:receiptDetails
  };
  if(kind==="sham"){
    receipt.sentAmount=x.sent_amount;
    receipt.totalAmount=x.total_to_send??x.sent_amount;
    receipt.refundStatus=statusCode==="rejected"?(String(x.refund_status||"").toLowerCase()==="refunded"?"refunded":"pending"):"not_applicable";
    receipt.refundAmount=statusCode==="rejected"?(x.total_to_send??x.sent_amount):null;
    receipt.fromCurrency=x.from_currency||x.currency_code||"";
    receipt.toCurrency=x.to_currency||"";
    receipt.expectedAmount=x.expected_receive;
    receipt.deliveredAmount=statusCode==="completed"?x.delivered_amount:null;
    receiptDetails.push(
      [en?"Exchange fees":"أجور التصريف",money(x.fee_amount,x.fee_currency||receipt.fromCurrency)],
      [en?"Fee method":"طريقة دفع الأجور",feeMode],
      [en?"Amount used for exchange":"المبلغ الخاضع للتصريف",money(x.conversion_amount??x.send_amount_num??x.sent_amount,receipt.fromCurrency)],
      [statusCode==="completed"?(en?"Total received including fees":"إجمالي المبلغ المستلم شاملاً الأجور"):statusCode==="rejected"?(en?"Full amount to be refunded":"إجمالي المبلغ المُعاد للعميل"):(en?"Total due including fees":"إجمالي المبلغ المطلوب شاملاً الأجور"),money(x.total_to_send??x.sent_amount,receipt.fromCurrency)],
      ...(statusCode==="rejected"?[[en?"Refund status":"حالة إعادة المبلغ",String(x.refund_status||"").toLowerCase()==="refunded"?(en?"Full refund completed":"تم إرجاع كامل المبلغ للعميل"):(en?"Pending — full amount will be returned":"بانتظار إعادة المبلغ بالكامل دون اقتطاع")]]:[]),
      [en?"Expected amount":"المبلغ المتوقع",money(x.expected_receive,receipt.toCurrency)],
      [en?"Delivered amount":"المبلغ المستلم فعلياً",statusCode==="completed"?money(x.delivered_amount,receipt.toCurrency):(en?"Not transferred":"لم يتم التحويل")],
      [en?"Exchange rate":"سعر التحويل",x.applied_rate===null||x.applied_rate===undefined?"—":"1 "+receipt.fromCurrency+" = "+fmt(x.applied_rate,8)+" "+receipt.toCurrency],
      [en?"Transaction reference":"مرجع العملية",x.tx_id||"—"]
    );
  }else if(kind==="ad"){
    receiptDetails.push(
      [en?"Plan":"الباقة",x.duration_label||"—"],
      [en?"Fee":"الرسوم",x.price_text||"—"],
      [en?"Payment reference":"رقم الدفع",x.payment_tx_id||"—"]
    );
  }else if(kind==="support"){
    receiptDetails.push(
      [en?"Your message":"رسالتك",String(x.message||"—").slice(0,500)],
      [en?"Admin reply":"رد الإدارة",String(x.admin_reply|| (en?"No reply yet":"لم يصل رد بعد")).slice(0,500)]
    );
  }else if(kind==="alert"){
    receiptDetails.push(
      [en?"Currency":"العملة",x.currency_code||"—"],
      [en?"Target price":"السعر المطلوب للتنبيه",fmt(x.target_price)+" SYP"],
      [en?"Direction":"الاتجاه",x.direction||"—"],
      [en?"Alert status":"حالة التنبيه",Number(x.paused)===1?(en?"Paused":"متوقف مؤقتاً"):Number(x.active)===1?(en?"Active":"نشط"):(en?"Triggered":"تم تفعيله")]
    );
  }
  const receiptUrl=await createReceiptToken(env,userId,receipt,origin);
  return {text:safeHtmlSlice(body,3900),keyboard:operationDetailKeyboard(lang,`ops_section_${kind}`,body,receiptUrl)};
}

async function tg(env, method, payload) {
  if (!env.BOT_TOKEN) throw Error("BOT_TOKEN secret is missing");

  const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20000)
  });

  const d = await r.json().catch(() => null);
  if (!d) throw Error(`Telegram HTTP ${r.status}`);

  if (!d.ok) {
    const err = new Error(d.description || "Telegram API error");
    err.code = d.error_code || r.status;
    err.retryAfter = d.parameters?.retry_after || 0;
    throw err;
  }
  return d.result;
}

function getAdminIds(env) {
  const raw = String(env.ADMIN_ID || "").trim();
  if (!raw) return [];
  return [...new Set(
    raw.split(",")
      .map(s => s.trim())
      .filter(s => /^\d+$/.test(s))
  )];
}

async function sendToAdmins(env, text, keyboard) {
  const ids = getAdminIds(env);
  if (!ids.length) return [];
  return Promise.allSettled(
    ids.map(aid => send(env, aid, text, keyboard))
  );
}

function styledKeyboard(keyboard) {
  if (!keyboard || !Array.isArray(keyboard.inline_keyboard)) return keyboard;
  return { ...keyboard, inline_keyboard: keyboard.inline_keyboard.map(row => row.map(button => {
    if (!button || button.style || !button.callback_data) return button;
    const data = String(button.callback_data);
    if (/^ops_sham_status_(?:completed|refunded)$/.test(data)) return { ...button, style: "success" };
    if (/^ops_sham_status_rejected$/.test(data)) return { ...button, style: "danger" };
    if (/^ops_sham_status_pending$/.test(data)) return { ...button, style: "primary" };

    // Customer-facing visual identity: market = green, calculators = red,
    // Sham Cash = blue. Other customer actions remain neutral by default.
    if (/^(?:hub_market|rates|gold|allrates)$/.test(data)) return { ...button, style: "success" };
    if (/^(?:hub_calculators|calc|goldcalc)$/.test(data) || /^(?:src|dst|goldk)_/.test(data)) {
      return { ...button, style: "danger" };
    }
    if (/^(?:sham_exchange|shamfrom_|shamto_|sham_back_|shamfee_|sham_|ops_sham_period_|points_(?:topup|redeem))/.test(data)) {
      return { ...button, style: "primary" };
    }

    if (/^adm_sham_(?:list|status)_completed(?:_|$)/.test(data)) return { ...button, style: "success" };
    if (/^adm_sham_(?:list|status)_rejected(?:_|$)/.test(data)) return { ...button, style: "danger" };
    if (/^adm_sham_(?:list|status)_pending(?:_|$)/.test(data)) return { ...button, style: "primary" };
    if (/^(sham_confirm_yes|ad_finish_photos)$/.test(data) || /^adm_ad_payok_/.test(data)) return { ...button, style: "success" };
    if (/^(cancel|ad_clear_photos)$/.test(data) || (!/^(?:adm_sham_period_|ops_sham_period_)/.test(data) && /(?:reject|delete|remove|ban|reset|payno)/i.test(data))) return { ...button, style: "danger" };
    return button;
  })) };
}

async function send(env, chat, text, keyboard) {
  const p = {
    chat_id: chat,
    text: safeHtmlSlice(text, 4050),
    parse_mode: "HTML",
    disable_web_page_preview: true
  };
  if (keyboard) p.reply_markup = styledKeyboard(keyboard);
  return tg(env, "sendMessage", p);
}

// إرسال صورة مع كابشن موحد: إذا تجاوز الكابشن 1000 حرف نرسل نص الإعلان كاملاً أولاً ثم الصورة مع الأزرار في الأسفل
async function sendPhotoMsg(env, chat, photoFileId, caption, keyboard) {
  const fullText = String(caption || "");
  if (fullText.length > 1000) {
    await send(env, chat, fullText, keyboard);
    try {
      return await tg(env, "sendPhoto", { chat_id: chat, photo: photoFileId });
    } catch (e) {
      e.partialDelivery = true;
      throw e;
    }
  }
  const p = {
    chat_id: chat,
    photo: photoFileId,
    caption: safeHtmlSlice(fullText, 1000),
    parse_mode: "HTML"
  };
  if (keyboard) p.reply_markup = styledKeyboard(keyboard);
  return tg(env, "sendPhoto", p);
}

async function edit(env, chat, messageId, text, keyboard) {
  if (!messageId) return send(env, chat, text, keyboard);
  const p = {
    chat_id: chat,
    message_id: messageId,
    text: safeHtmlSlice(text, 4050),
    parse_mode: "HTML",
    disable_web_page_preview: true
  };
  if (keyboard) p.reply_markup = styledKeyboard(keyboard);

  try {
    return await tg(env, "editMessageText", p);
  } catch (e) {
    if (String(e.message).includes("message is not modified")) return null;
    return send(env, chat, text, keyboard);
  }
}

async function answerCallback(env, c, text = "", url = "") {
  try {
    await tg(env, "answerCallbackQuery", {
      callback_query_id: c.id,
      text: text || undefined,
      url: url || undefined
    });
  } catch (e) {
    console.error("answerCallbackQuery failed", e);
  }
}

async function banUser(env, targetId, reason = "") {
  const uid = String(targetId || "").trim();
  if (!/^\d+$/.test(uid)) return { ok: false, error: "معرف المستخدم غير صالح" };
  const bannedAt = now();
  const cleanReason = String(reason || "").trim().slice(0, 500);

  await database(env).prepare(`
    INSERT INTO users(telegram_id, username, first_name, language, is_banned, ban_reason, banned_at)
    VALUES(?, '', '', 'ar', 1, ?, ?)
    ON CONFLICT(telegram_id) DO UPDATE SET
      is_banned = 1,
      ban_reason = ?,
      banned_at = ?
  `).bind(uid, cleanReason, bannedAt, cleanReason, bannedAt).run();

  await database(env).prepare("DELETE FROM user_states WHERE telegram_id=?").bind(uid).run();
  await database(env).prepare("UPDATE price_alerts SET active=0 WHERE telegram_id=?").bind(uid).run();
  await log(env, "user_ban", `user=${uid};reason=${cleanReason}`);

  try {
    await send(
      env,
      uid,
      `🚫 <b>تم حظر حسابك من استخدام البوت</b>${cleanReason ? `\nالسبب: ${esc(cleanReason)}` : ""}\nإذا كنت تعتقد أن ذلك بالخطأ يمكنك التواصل مع الإدارة.`
    );
  } catch {}

  return { ok: true, user_id: uid, banned_at: bannedAt };
}

async function unbanUser(env, targetId) {
  const uid = String(targetId || "").trim();
  if (!/^\d+$/.test(uid)) return { ok: false, error: "معرف المستخدم غير صالح" };

  const res = await database(env).prepare(`
    UPDATE users
    SET is_banned = 0, ban_reason = '', banned_at = NULL
    WHERE telegram_id = ?
  `).bind(uid).run();

  if (!res.meta?.changes) {
    return { ok: false, error: "المستخدم غير موجود" };
  }

  await log(env, "user_unban", `user=${uid}`);
  try {
    await send(env, uid, `✅ <b>تم رفع الحظر عن حسابك</b>، يمكنك الآن استخدام خدمات البوت مجدداً.`);
  } catch {}

  return { ok: true, user_id: uid };
}

async function removeUser(env, targetId) {
  const uid = String(targetId || "").trim();
  if (!/^\d+$/.test(uid)) return { ok: false, error: "معرف المستخدم غير صالح" };

  const existing = await database(env).prepare("SELECT telegram_id FROM users WHERE telegram_id=?").bind(uid).first();
  if (!existing) return { ok: false, error: "المستخدم غير موجود" };

  await database(env).batch([
    database(env).prepare("DELETE FROM user_states WHERE telegram_id=?").bind(uid),
    database(env).prepare("DELETE FROM user_activity WHERE telegram_id=?").bind(uid),
    database(env).prepare("DELETE FROM price_alerts WHERE telegram_id=?").bind(uid),
    database(env).prepare("DELETE FROM users WHERE telegram_id=?").bind(uid)
  ]);

  await log(env, "user_remove", `user=${uid}`);
  return { ok: true, user_id: uid };
}

async function isUserBanned(env, targetId) {
  const r = await database(env).prepare(
    "SELECT is_banned, ban_reason FROM users WHERE telegram_id=?"
  ).bind(String(targetId)).first();
  return r && Number(r.is_banned) === 1 ? { banned: true, reason: r.ban_reason || "" } : { banned: false, reason: "" };
}

async function enqueueBroadcastJob(env, {
  kind = "admin_broadcast",
  adRequestId = null,
  messageHtml,
  photoFileId = "",
  extraPhotos = [],
  keyboard = null,
  channelMessageHtml = ""
}) {
  const totalRes = await database(env).prepare("SELECT COUNT(*) n FROM users WHERE is_banned=0").first();
  const totalTargets = Number(totalRes?.n || 0);

  let channelSent = 0;
  if (channelMessageHtml) {
    const { ch } = await getChannelTarget(env);
    if (ch) {
      try {
        if (photoFileId) {
          await sendPhotoMsg(env, ch, photoFileId, channelMessageHtml, keyboard);
        } else {
          await send(env, ch, channelMessageHtml, keyboard);
        }
        channelSent = 1;
      } catch (e) {
        await log(env, "broadcast_channel_fail", e.message);
      }
    }
  }

  const cleanExtraPhotos = Array.isArray(extraPhotos) ? extraPhotos.filter(Boolean).slice(0, 4) : [];
  const stamp = now();
  const insertSql = `
    INSERT INTO broadcast_jobs(
      kind, ad_request_id, message_html, photo_file_id, extra_photos_json, keyboard_json, cursor_id,
      total_targets, sent_count, blocked_count, failed_count,
      channel_sent, status, created_at, updated_at
    ) VALUES(?,?,?,?,?,?, '', ?,0,0,0, ?, 'queued', ?, ?)
  `;
  const insertArgs = [kind, adRequestId, safeHtmlSlice(messageHtml, 4050), String(photoFileId || ""), JSON.stringify(cleanExtraPhotos), keyboard ? JSON.stringify(keyboard) : null, totalTargets, channelSent, stamp, stamp];
  let ins;
  if (kind === "sponsored_ad" && adRequestId !== null && adRequestId !== undefined) {
    ins = await database(env).prepare(`
      INSERT INTO broadcast_jobs(
        kind, ad_request_id, message_html, photo_file_id, extra_photos_json, keyboard_json, cursor_id,
        total_targets, sent_count, blocked_count, failed_count,
        channel_sent, status, created_at, updated_at
      ) SELECT ?,?,?,?,?,?, '', ?,0,0,0, ?, 'queued', ?, ?
      WHERE NOT EXISTS (SELECT 1 FROM broadcast_jobs WHERE kind='sponsored_ad' AND ad_request_id=?)
    `).bind(...insertArgs, adRequestId).run();
  } else {
    ins = await database(env).prepare(insertSql).bind(...insertArgs).run();
  }
  let jobId = Number(ins.meta?.last_row_id || 0);
  if (!jobId && kind === "sponsored_ad" && adRequestId !== null && adRequestId !== undefined) {
    const existing = await database(env).prepare("SELECT id,total_targets,channel_sent FROM broadcast_jobs WHERE kind='sponsored_ad' AND ad_request_id=? ORDER BY id DESC LIMIT 1").bind(adRequestId).first();
    jobId = Number(existing?.id || 0);
    if (existing) {
      await log(env, "broadcast_duplicate_prevented", `ad=${adRequestId};job=${jobId}`);
      return { jobId, totalTargets: Number(existing.total_targets || 0), channelSent: Number(existing.channel_sent || 0), reused: true };
    }
  }
  await log(env, "broadcast_queued", `job=${jobId};kind=${kind};targets=${totalTargets};channel=${channelSent};photo=${photoFileId ? "yes" : "no"};extra=${cleanExtraPhotos.length}`);
  return { jobId, totalTargets, channelSent };
}

async function deliverBroadcastToUser(env, uid, job, keyboard) {
  if (job.photo_file_id) {
    const mainRes = await sendPhotoMsg(env, uid, job.photo_file_id, job.message_html, keyboard);
    let extra = [];
    try {
      const parsed = JSON.parse(job.extra_photos_json || "[]");
      if (Array.isArray(parsed)) extra = parsed.filter(Boolean).slice(0, 4);
    } catch {}
    for (const pId of extra) {
      try {
        await tg(env, "sendPhoto", { chat_id: uid, photo: pId, reply_to_message_id: mainRes?.message_id || undefined });
      } catch (e) {
        e.partialDelivery = true;
        throw e;
      }
    }
    return mainRes;
  }
  return send(env, uid, job.message_html, keyboard);
}

async function deliverBroadcastOnce(env, uid, job, keyboard) {
  const db = database(env);
  await db.prepare(`
    INSERT OR IGNORE INTO broadcast_deliveries(job_id, telegram_id, status, updated_at)
    VALUES(?, ?, 'pending', ?)
  `).bind(job.id, uid, now()).run();

  const claimed = await db.prepare(`
    UPDATE broadcast_deliveries
    SET status='sending', attempts=attempts+1, updated_at=?, last_error=''
    WHERE job_id=? AND telegram_id=? AND status='pending'
  `).bind(now(), job.id, uid).run();

  if (!claimed.meta?.changes) {
    const prior = await db.prepare(
      "SELECT status FROM broadcast_deliveries WHERE job_id=? AND telegram_id=?"
    ).bind(job.id, uid).first();
    if (prior?.status === 'sent') return { status: 'already_sent', duplicate: true };
    if (prior?.status === 'blocked') return { status: 'already_blocked', duplicate: true };
    if (prior?.status === 'sending') {
      // Another Worker may still be delivering this recipient; never steal a live claim.
      return { status: 'in_progress', duplicate: true };
    }
    return { status: prior?.status || 'uncertain', duplicate: true };
  }

  try {
    await deliverBroadcastToUser(env, uid, job, keyboard);
    await db.prepare("UPDATE broadcast_deliveries SET status='sent', updated_at=? WHERE job_id=? AND telegram_id=? AND status='sending'").bind(now(), job.id, uid).run();
    return { status: 'sent' };
  } catch (e) {
    const msg = String(e.message || '').toLowerCase();
    const blocked = e.code === 403 || msg.includes('blocked') || msg.includes('deactivated') || msg.includes('chat not found');
    const uncertain = Boolean(e.partialDelivery) || !Number.isFinite(Number(e.code)) || Number(e.code) >= 500;
    const status = blocked && !e.partialDelivery ? 'blocked' : uncertain ? 'uncertain' : Number(e.code) === 429 ? 'pending' : 'failed';
    await db.prepare("UPDATE broadcast_deliveries SET status=?, last_error=?, updated_at=? WHERE job_id=? AND telegram_id=? AND status='sending'").bind(status, String(e.message || 'send failed').slice(0,250), now(), job.id, uid).run();
    if (status === 'blocked') return { status: 'blocked' };
    if (status === 'uncertain') return { status: 'uncertain' };
    if (status === 'pending') { e.telegramId = uid; throw e; }
    return { status: 'failed' };
  }
}

async function processBroadcastJobs(env, maxRuntimeMs = BROADCAST_MAX_MS) {
  const startedAt = Date.now();
  const safeBudgetMs = Math.max(2000, Number(maxRuntimeMs || BROADCAST_MAX_MS) - 1500);
  const PAGE_SIZE = 80;
  const BATCH_SIZE = 20;
  let processedAny = false;

  // A send left in this state for 10+ minutes has an unknown Telegram outcome.
  // Mark it for manual review rather than automatically risking a duplicate message.
  await database(env).prepare(`
    UPDATE broadcast_deliveries
    SET status='uncertain', last_error='نتيجة الإرسال السابقة غير مؤكدة بعد انقطاع التنفيذ', updated_at=?
    WHERE status='sending' AND julianday(updated_at) <= julianday('now', '-10 minutes')
  `).bind(now()).run();

  while (Date.now() - startedAt < safeBudgetMs) {
    const job = await database(env).prepare(`
      SELECT * FROM broadcast_jobs
      WHERE status IN ('queued', 'running')
      ORDER BY CASE status WHEN 'running' THEN 0 ELSE 1 END, id ASC
      LIMIT 1
    `).first();

    if (!job) break;
    processedAny = true;

    let keyboard = undefined;
    if (job.keyboard_json) {
      try { keyboard = JSON.parse(job.keyboard_json); }
      catch { keyboard = undefined; }
    }

    if (job.status === "queued") {
      await database(env).prepare(
        "UPDATE broadcast_jobs SET status='running', updated_at=? WHERE id=?"
      ).bind(now(), job.id).run();
    }

    let cursorId = String(job.cursor_id || "");
    let jobSent = Number(job.sent_count || 0);
    let jobBlocked = Number(job.blocked_count || 0);
    let jobFailed = Number(job.failed_count || 0);
    let lastErr = String(job.last_error || "");
    let completedJob = false;
    let pauseJobForRetryOrInFlight = false;

    while (Date.now() - startedAt < safeBudgetMs) {
      const page = await database(env).prepare(
        "SELECT telegram_id FROM users WHERE is_banned=0 AND telegram_id > ? ORDER BY telegram_id ASC LIMIT ?"
      ).bind(cursorId, PAGE_SIZE).all();

      const rows = page.results || [];
      if (!rows.length) {
        // A concurrent Worker may still own a delivery, or a previous 429 may
        // have left a recipient pending. Never complete while either exists.
        const outstanding = await database(env).prepare(`
          SELECT COUNT(*) AS n FROM broadcast_deliveries
          WHERE job_id=? AND status IN ('pending','sending')
        `).bind(job.id).first();
        if (Number(outstanding?.n || 0) > 0) {
          cursorId = '';
          pauseJobForRetryOrInFlight = true;
          await database(env).prepare(`
            UPDATE broadcast_jobs SET cursor_id='', updated_at=? WHERE id=?
          `).bind(now(), job.id).run();
        } else {
          completedJob = true;
        }
        break;
      }

      const ids = rows.map(u => String(u.telegram_id)).filter(Boolean);
      let nextCursor = cursorId;

      for (let i = 0; i < ids.length; i += BATCH_SIZE) {
        const remainingBudget = safeBudgetMs - (Date.now() - startedAt);
        if (remainingBudget <= 300) break;

        const batch = ids.slice(i, i + BATCH_SIZE);
        let maxRetryAfter = 0;

        const results = await Promise.allSettled(
          batch.map(async uid => {
            try {
              return await deliverBroadcastOnce(env, uid, job, keyboard);
            } catch (e) {
              if (e.code === 429 && e.retryAfter > 0) {
                if (e.retryAfter > maxRetryAfter) maxRetryAfter = e.retryAfter;
                const rem = safeBudgetMs - (Date.now() - startedAt);
                if (e.retryAfter <= 10 && e.retryAfter * 1000 + 500 < rem - 500) {
                  await sleep((e.retryAfter + 0.5) * 1000);
                  return await deliverBroadcastOnce(env, uid, job, keyboard);
                }
              }
              lastErr = String(e.message || "send failed").slice(0, 250);
              throw e;
            }
          })
        );

        let earliestHeldId = null;
        for (let ri = 0; ri < results.length; ri++) {
          const r = results[ri];
          if (r.status === "fulfilled") {
            if (r.value.status === "blocked") jobBlocked++;
            else if (r.value.status === "sent") jobSent++;
            else if (r.value.status === "failed" || r.value.status === "uncertain") jobFailed++;
            // Another invocation currently owns this delivery. Keep the cursor
            // before it so the next run can verify the final delivery state.
            if (r.value.status === "in_progress") {
              const heldId = batch[ri];
              if (earliestHeldId === null || ids.indexOf(heldId) < ids.indexOf(earliestHeldId)) earliestHeldId = heldId;
            }
          } else {
            if (r.reason?.code !== 429) jobFailed++;
            if (r.reason?.code === 429 && r.reason?.telegramId) {
              const failedId = String(r.reason.telegramId);
              if (earliestHeldId === null || ids.indexOf(failedId) < ids.indexOf(earliestHeldId)) earliestHeldId = failedId;
            }
          }
        }
        if (earliestHeldId !== null) {
          const heldIndex = ids.indexOf(earliestHeldId);
          nextCursor = heldIndex > 0 ? ids[heldIndex - 1] : cursorId;
          pauseJobForRetryOrInFlight = true;
          break;
        }
        nextCursor = batch[batch.length - 1];

        const remAfterBatch = safeBudgetMs - (Date.now() - startedAt);
        if (i + BATCH_SIZE < ids.length && remAfterBatch > 1400) {
          const desiredWait = maxRetryAfter > 0 ? Math.min(maxRetryAfter * 1000, 10000) : 900;
          await sleep(Math.min(desiredWait, remAfterBatch - 300));
        }
      }

      cursorId = nextCursor;
      await database(env).prepare(`
        UPDATE broadcast_jobs
        SET cursor_id=?, sent_count=?, blocked_count=?, failed_count=?, last_error=?, updated_at=?
        WHERE id=?
      `).bind(cursorId, jobSent, jobBlocked, jobFailed, lastErr, now(), job.id).run();

      if (pauseJobForRetryOrInFlight || Date.now() - startedAt >= safeBudgetMs) break;
    }

    if (completedJob) {
      const doneAt = now();
      const finalized = await database(env).prepare(`
        UPDATE broadcast_jobs
        SET status='completed', sent_count=?, blocked_count=?, failed_count=?, last_error=?, updated_at=?, completed_at=?
        WHERE id=? AND status='running'
          AND NOT EXISTS (
            SELECT 1 FROM broadcast_deliveries
            WHERE job_id=? AND status IN ('pending','sending')
          )
      `).bind(jobSent, jobBlocked, jobFailed, lastErr, doneAt, doneAt, job.id, job.id).run();

      if (!finalized.meta?.changes) {
        await database(env).prepare("UPDATE broadcast_jobs SET cursor_id='', updated_at=? WHERE id=? AND status='running'").bind(now(), job.id).run();
        continue;
      }

      await log(
        env,
        "broadcast_completed",
        `job=${job.id};kind=${job.kind};sent=${jobSent};blocked=${jobBlocked};failed=${jobFailed}`
      );
    }
  }

  return processedAny;
}

async function botLink(env) {
  let username = String(env.BOT_USERNAME || "").trim().replace(/^@/, "");
  if (!/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(username)) {
    try {
      const me = await tg(env, "getMe", {});
      username = String(me?.username || "").trim();
    } catch {
      username = "";
    }
  }
  return /^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(username)
    ? `https://t.me/${username}`
    : "";
}

async function referralBotLink(env) {
  const me = await tg(env, "getMe", {});
  const username = String(me?.username || "").trim();
  if (!me?.is_bot || !/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(username)) {
    throw new Error("Telegram did not return a valid bot username");
  }
  return `https://t.me/${username}`;
}

// Convert Telegram HTML bulletin content into readable plain text for WhatsApp.
function htmlToShareText(html) {
  return String(html || "")
    .replace(/<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, url, label) => `${label.replace(/<[^>]*>/g, "")}: ${url}`)
    .replace(/<\/(?:b|strong|i|em|u|code|pre)>/gi, "")
    .replace(/<br\s*\/?\s*>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function createWhatsAppShareLink(env, origin, text) {
  const message = String(text || "").trim();
  if (!message || message.length > 12000) throw new Error("WhatsApp share message is empty or too long");

  // Short messages can use WhatsApp directly without creating a D1 share record.
  const directUrl = `https://wa.me/?text=${encodeURIComponent(message)}`;
  if (directUrl.length <= 1800) return directUrl;

  // Longer bulletins keep the temporary-link flow to avoid oversized button URLs.
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const token = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
  const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
  await database(env).prepare(
    "INSERT INTO whatsapp_share_links(token,message,expires_at) VALUES(?,?,?)"
  ).bind(token, message, expiresAt).run();
  // Keep the table small; links are temporary and expire after 48 hours.
  await database(env).prepare("DELETE FROM whatsapp_share_links WHERE expires_at < ?").bind(new Date().toISOString()).run();
  return `${String(origin || "").replace(/\/$/, "")}/w/${token}`;
}

function removeRepeatedShareLinks(text, urls) {
  let out = String(text || "");
  for (const url of [...new Set(urls.filter(Boolean))]) {
    for (const label of ["القناة الرسمية", "القناة", "افتح البوت", "البوت"]) {
      out = out.split(`${label}: ${url}`).join("");
      out = out.split(`${label} : ${url}`).join("");
    }
    out = out.split(url).join("");
  }
  return out
    .replace(/[ \t]+:[ \t]*/g, ": ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/^[ \t]*[|•·–—-][ \t]*$/gm, "")
    .replace(/^[ \t]*$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function bulletinShareText(env, html) {
  const bot = await botLink(env);
  const { url: channel } = await getChannelTarget(env);
  const plain = removeRepeatedShareLinks(htmlToShareText(html), [bot, channel]);
  return `${plain}\n\n📲 Syria Cash\n🤖 البوت: ${bot}\n📢 القناة: ${channel}`;
}
async function getChannelTarget(env) {
  const ch = String(await setting(env, "force_sub_channel", env.CHANNEL_ID || "@DCo_Sy") || "@DCo_Sy").trim();
  const rawUrl = String(await setting(env, "force_sub_url", env.CHANNEL_URL || CHANNEL_DEFAULT) || CHANNEL_DEFAULT).trim();
  const url = safeHttpUrl(rawUrl, CHANNEL_DEFAULT);
  let slug = "";
  if (ch.startsWith("@")) slug = ch.slice(1);
  else {
    const m = url.match(/t\.me\/([A-Za-z0-9_]+)/);
    if (m && m[1] && m[1] !== "c" && m[1] !== "joinchat") slug = m[1];
  }
  return { ch, url, slug };
}

function buildChannelPostUrl(slug, msgId) {
  if (!slug || !msgId) return "";
  return `https://t.me/${slug}/${msgId}`;
}

async function bulletinLinks(env) {
  const bot = await botLink(env);
  const { url: channel, slug } = await getChannelTarget(env);
  let out = `\n\n🔗 <a href="${esc(channel)}">القناة الرسمية</a> | <a href="${esc(bot)}">افتح البوت</a>`;

  const digestMsgId = String(await setting(env, "ad_digest_msg_id", "") || "").trim();
  const digestUrl = buildChannelPostUrl(slug, digestMsgId);
  if (digestUrl) {
    out += `\n📣 <a href="${esc(digestUrl)}">النشرة الإعلانية المجمّعة في القناة</a>`;
  }
  return out;
}

async function checkForceSub(env, userId, admin) {
  if (admin) return { ok: true };
  const enabled = (await setting(env, "force_sub_enabled", "0")) === "1";
  if (!enabled) return { ok: true };

  const { ch: channel, url } = await getChannelTarget(env);
  if (!channel) return { ok: true };

  try {
    const member = await tg(env, "getChatMember", {
      chat_id: channel,
      user_id: Number(userId)
    });
    const status = String(member?.status || "");
    if (["member", "administrator", "creator"].includes(status)) {
      return { ok: true };
    }
    return { ok: false, channel, url };
  } catch (e) {
    console.error("forceSub check error:", e.message);
    return { ok: false, channel, url, verificationError: true };
  }
}

function forceSubPrompt(lang, url, verificationError = false) {
  const en = lang === "en";
  const safeUrl = safeHttpUrl(url, CHANNEL_DEFAULT);
  return {
    text: en
      ? (verificationError
        ? "⚠️ <b>Subscription verification is temporarily unavailable.</b>\n\nPlease try again shortly. Make sure the bot is an administrator in the official channel."
        : "📢 <b>Channel Subscription Required</b>\n\nPlease join our official channel first to use the bot, then press <b>Verify Subscription</b>.")
      : (verificationError
        ? "⚠️ <b>تعذر التحقق من الاشتراك مؤقتاً.</b>\n\nيرجى المحاولة بعد قليل، والتأكد من إضافة البوت مشرفاً في القناة الرسمية."
        : "📢 <b>الاشتراك الإجباري في القناة</b>\n\nيرجى الاشتراك في قناتنا الرسمية أولاً لتتمكن من استخدام خدمات البوت، ثم اضغط على <b>تحقق من الاشتراك</b>:") ,
    keyboard: {
      inline_keyboard: [
        [{ text: en ? "📢 Join Channel" : "📢 اشترك في القناة الآن", url: safeUrl }],
        [{ text: en ? "✅ Verify Subscription" : "✅ تحقق من الاشتراك", callback_data: "check_sub" }]
      ]
    }
  };
}

function actionBar(lang = "ar", { back = "home", retry = null, cancel = false, includeHome = true } = {}) {
  const en = lang === "en";
  const rows = [];
  const nav = [];

  if (back) nav.push({ text: en ? "⬅️ Back" : "⬅️ رجوع", callback_data: back });
  if (retry) nav.push({ text: en ? "🔄 Retry" : "🔄 إعادة المحاولة", callback_data: retry });
  if (nav.length) rows.push(nav);

  const util = [];
  if (includeHome) util.push({ text: en ? "🏠 Home" : "🏠 الرئيسية", callback_data: "home" });
  if (cancel) util.push({ text: en ? "✖️ Cancel" : "✖️ إلغاء", callback_data: "cancel" });
  if (util.length) rows.push(util);

  return { inline_keyboard: rows };
}

function currencyPicker(prefix, lang = "ar", includeSyp = true, backData = "home", retryData = null, cancel = true) {
  const codes = includeSyp ? ["SYP", ...Object.keys(CURRENCIES)] : Object.keys(CURRENCIES);
  const rows = [];

  for (let i = 0; i < codes.length; i += 2) {
    rows.push(codes.slice(i, i + 2).map(code => ({
      text: code === "SYP" ? "🇸🇾 SYP" : `${CURRENCIES[code][2]} ${code}`,
      callback_data: `${prefix}_${code}`
    })));
  }

  const bar = actionBar(lang, { back: backData, retry: retryData, cancel, includeHome: true });
  rows.push(...bar.inline_keyboard);

  return { inline_keyboard: rows };
}

async function menu(env, lang = "ar") {
  const showMenu = await setting(env, "show_menu", "1");
  const en = lang === "en";
  const { url: chUrl } = await getChannelTarget(env);

  if (showMenu === "0") {
    return {
      inline_keyboard: [[
        { text: en ? "📋 Show Menu" : "📋 إظهار القائمة", callback_data: "restore_menu" }
      ]]
    };
  }

  const flags = await featuresEnabled(env, [
    "rates", "gold", "calc", "goldcalc", "sham_exchange", "alerts", "ads",
    "make_bot", "my_bots", "allrates", "faq", "support", "contact",
    "support_bot", "language", "share", "channel", "referrals"
  ]);
  const {
    rates: fRates, gold: fGold, calc: fCalc, goldcalc: fGoldCalc,
    sham_exchange: fSham, alerts: fAlerts, ads: fAds,
    make_bot: fMakeBot, my_bots: fMyBots, allrates: fAllRates,
    faq: fFaq, support: fSupport, contact: fContact, support_bot: fSupportBot,
    language: fLang, share: fShare, channel: fChannel, referrals: fReferrals
  } = flags;

  const fBotsHub = fMakeBot || fMyBots;
  const fHelpHub = fFaq || fSupport || fContact || fSupportBot;
  const fSettingsHub = fLang || fShare;
  const fMarketHub = fRates || fGold || fAllRates;
  const fCalcHub = fCalc || fGoldCalc;

  const items = [];
  if (fMarketHub) items.push({ text: en ? "📈 Market Prices" : "📈 أسعار السوق", callback_data: "hub_market", style: "success" });
  if (fCalcHub) items.push({ text: en ? "🧮 Financial Calculators" : "🧮 الحاسبات المالية", callback_data: "hub_calculators", style: "danger" });
  if (fSham) items.push({ text: en ? "💸 Sham Cash Exchange" : "💸 تصريف شام كاش", callback_data: "sham_exchange", style: "primary" });
  if ((await setting(env,"ui_points_wallet_visible","1"))==="1") items.push({ text: en ? "⭐ My Points Wallet" : "⭐ محفظة نقاطي", callback_data: "my_points" });
  if ((await setting(env,"ui_my_prizes_visible","1"))==="1") items.push({ text: en ? "🎁 My Prizes" : "🎁 جوائزي", callback_data: "my_prizes" });
  if ((await setting(env, "raffles_enabled", "0")) === "1" && (await setting(env,"ui_raffles_visible","1"))==="1") items.push({ text: en ? "🎟 Raffles & Tickets" : "🎟 المسابقات والتذاكر", callback_data: "raffles_list" });
  if ((await setting(env,"wheel_enabled","0")) === "1" || (await setting(env,"scratch_enabled","0")) === "1" || (await setting(env,"golden_tree_enabled","0")) === "1") items.push({ text: en ? "🎮 Games" : "🎮 الألعاب", callback_data: "games_open" });
  if (fReferrals) items.push({ text: en ? "👥 Invite Friends" : "👥 دعوة الأصدقاء", callback_data: "my_referrals" });
  items.push({ text: en ? "📋 My Operations" : "📋 عملياتي", callback_data: "my_operations" });
  items.push({ text: en ? "⭐ Favorites" : "⭐ المفضلة", callback_data: "my_favorites" });
  items.push({ text: en ? "👤 My Account" : "👤 حسابي", callback_data: "hub_account" });
  if (fAlerts) items.push({ text: en ? "🎯 Alerts" : "🎯 التنبيهات", callback_data: "hub_alerts" });
  if (fAds) items.push({ text: en ? "📣 Ads" : "📣 الإعلانات", callback_data: "hub_ads" });
  if (fBotsHub) items.push({ text: en ? "🤖 Bots & Services" : "🤖 البوتات والخدمات", callback_data: "hub_bots" });
  if (fHelpHub) items.push({ text: en ? "ℹ️ Help & Support" : "ℹ️ المساعدة والدعم", callback_data: "hub_help" });
  if (fSettingsHub) items.push({ text: en ? "⚙️ Settings" : "⚙️ الإعدادات", callback_data: "hub_settings" });

  const rows = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  if (fChannel) {
    rows.push([{ text: en ? "📢 Official Channel" : "📢 القناة الرسمية", url: chUrl }]);
  }

  return { inline_keyboard: rows };
}

function alertsHubKeyboard(lang = "ar") {
  const en = lang === "en";
  const bar = actionBar(lang, { back: "home", cancel: false, includeHome: true });
  return {
    inline_keyboard: [
      [
        { text: en ? "🎯 New price alert" : "🎯 إنشاء تنبيه جديد", callback_data: "alert" },
        { text: en ? "🔔 My alerts" : "🔔 تنبيهاتي النشطة", callback_data: "my_alerts" }
      ],
      ...bar.inline_keyboard
    ]
  };
}

function adsHubKeyboard(lang = "ar") {
  const en = lang === "en";
  const bar = actionBar(lang, { back: "home", cancel: false, includeHome: true });
  return {
    inline_keyboard: [
      [
        { text: en ? "🛒 Order sponsored ad" : "🛒 طلب إعلان ممول", callback_data: "sponsored_ad" },
        { text: en ? "📋 My ads" : "📋 إعلاناتي", callback_data: "my_ads" }
      ],
      ...bar.inline_keyboard
    ]
  };
}

function marketHubKeyboard(lang = "ar", flags = {}) {
  const en = lang === "en";
  const items = [];
  if (flags.rates) items.push({ text: en ? "💱 Main currency rates" : "💱 أسعار العملات الرئيسية", callback_data: "rates" });
  if (flags.gold) items.push({ text: en ? "🥇 Gold prices" : "🥇 أسعار الذهب", callback_data: "gold" });
  if (flags.allrates) items.push({ text: en ? "🌍 More currencies" : "🌍 باقي العملات", callback_data: "allrates" });

  const rows = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  rows.push(...actionBar(lang, { back: "home", cancel: false, includeHome: true }).inline_keyboard);
  return { inline_keyboard: rows };
}

async function calculatorsHubKeyboard(env, lang = "ar") {
  const en = lang === "en", flags = await featuresEnabled(env, ["calc", "goldcalc"]), items = [];
  if (flags.calc) items.push({ text: en ? "🧮 Currency calculator" : "🧮 حاسبة العملات", callback_data: "calc" });
  if (flags.goldcalc) items.push({ text: en ? "⚖️ Gold calculator" : "⚖️ حاسبة الذهب", callback_data: "goldcalc" });
  const rows = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  rows.push(...actionBar(lang, { back: "home", cancel: false, includeHome: true }).inline_keyboard);
  return { inline_keyboard: rows };
}

function accountHubKeyboard(lang = "ar") {
  const en = lang === "en";
  return { inline_keyboard: [
    [
      { text: en ? "📊 Account summary" : "📊 ملخص حسابي", callback_data: "account_summary" },
      { text: en ? "🔎 Find an operation" : "🔎 البحث عن عملية", callback_data: "operation_search" }
    ],
    ...actionBar(lang, { back: "home", cancel: false, includeHome: true }).inline_keyboard
  ] };
}

async function botsHubKeyboard(env, lang = "ar") {
  const en = lang === "en";
  const bar = actionBar(lang, { back: "home", cancel: false, includeHome: true });
  const flags = await featuresEnabled(env, ["make_bot", "my_bots"]);
  const items = [];
  if (flags.make_bot) items.push({ text: en ? "🤖 Order custom bot" : "🤖 اطلب صناعة بوت", callback_data: "make_bot" });
  if (flags.my_bots) items.push({ text: en ? "📂 My bots" : "📂 بوتاتي", callback_data: "my_bots" });
  const rows = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  rows.push(...bar.inline_keyboard);
  return { inline_keyboard: rows };
}

async function helpHubKeyboard(env, lang = "ar") {
  const en = lang === "en";
  const bar = actionBar(lang, { back: "home", cancel: false, includeHome: true });
  const flags = await featuresEnabled(env, ["faq", "support", "contact", "support_bot"]);
  const items = [];
  if (flags.faq) items.push({ text: en ? "❓ FAQ" : "❓ الأسئلة الشائعة", callback_data: "faq" });
  if (flags.support) { items.push({ text: en ? "💬 Send support" : "💬 إرسال رسالة دعم", callback_data: "support" }); items.push({ text: en ? "📂 My support requests" : "📂 طلبات الدعم الخاصة بي", callback_data: "my_support" }); }
  if (flags.contact) items.push({ text: en ? "📞 Contact admin" : "📞 التواصل مع الإدارة", callback_data: "contact" });
  if (flags.support_bot) items.push({ text: en ? "💝 Support bot" : "💝 دعم البوت", callback_data: "support_bot" });
  const rows = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  rows.push(...bar.inline_keyboard);
  return { inline_keyboard: rows };
}

async function settingsHubKeyboard(env, lang = "ar") {
  const en = lang === "en";
  const bar = actionBar(lang, { back: "home", cancel: false, includeHome: true });
  const flags = await featuresEnabled(env, ["language", "share"]);
  const items = [];
  if (flags.language) items.push({ text: en ? "🌐 Language" : "🌐 اللغة", callback_data: "language" });
  if (flags.share) items.push({ text: en ? "📤 Share bot" : "📤 مشاركة البوت", callback_data: "share" });
  const rows = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  rows.push(...bar.inline_keyboard);
  return { inline_keyboard: rows };
}

async function adminKeyboard(env) {
  const maint = await setting(env, "maintenance_mode", "0") === "1";
  const showMenu = await setting(env, "show_menu", "1") === "1";
  const adEnabled = await setting(env, "ad_enabled", "0") === "1";
  const fSub = await setting(env, "force_sub_enabled", "0") === "1";
  const fluctOn = await setting(env, "fluct_alert_enabled", "1") === "1";

  return {
    inline_keyboard: [
      [
        { text: "📊 الإحصائيات والسجلات", callback_data: "adm_section_reports" },
        { text: "👥 إدارة المستخدمين", callback_data: "adm_section_users" }
      ],
      [
        { text: "💱 الصرافة وشام كاش", callback_data: "adm_section_sham" },
        { text: "💹 الأسعار والعملات والذهب", callback_data: "adm_section_rates" }
      ],
      [
        { text: "📢 الإعلانات الممولة", callback_data: "adm_section_ads" },
        { text: "🤖 إدارة البوتات", callback_data: "adm_section_bots" }
      ],
      [
        { text: "🔔 التنبيهات ورسائل الدعم", callback_data: "adm_section_support" },
        { text: "⚙️ إعدادات البوت", callback_data: "adm_section_settings" }
      ],
      [{ text: "⭐ إدارة النقاط", callback_data: "adm_section_points" }],
      [{ text: "🎟 إدارة المسابقات", callback_data: "adm_section_raffles" }],
      [{ text: "🎁 مطالبات وتسليم الجوائز", callback_data: "adm_prize_claims" }],
      [{ text: "🔐 مخزون الأكواد الرقمية", callback_data: "adm_digital_inventory" }],
      [{ text: "🗑️ تصفير بيانات البوت", callback_data: "adm_section_data" }],
      [
        { text: "🏠 القائمة الرئيسية", callback_data: "home" }
      ]
    ]
  };
}

async function raffleCustomerListView(env, lang = "ar") {
  const en = lang === "en";
  const enabled = (await setting(env, "raffles_enabled", "0")) === "1";
  if (!enabled) return {text: en ? "🎟 Raffles are currently unavailable." : "🎟 المسابقات غير متاحة حالياً.", keyboard: actionBar(lang,{back:"home",cancel:false,includeHome:true})};
  const stamp=now();
  const rows = await database(env).prepare("SELECT id,title,description,ticket_price_points,max_tickets_total,genuine_tickets_sold,starts_at,ends_at,status FROM raffles WHERE status IN ('published','sales_open') AND starts_at<=? AND ends_at>? ORDER BY id DESC LIMIT 15").bind(stamp,stamp).all();
  const list = rows.results || [];
  const buttons = [];
  for(let i=0;i<list.length;i+=2){
    buttons.push(list.slice(i,i+2).map(r=>({text:"🎟 "+String(r.title||"").slice(0,38),callback_data:"raffle_customer_"+r.id})));
  }
  buttons.push([{text:en?"🎫 My tickets":"🎫 تذاكري",callback_data:"raffle_my_tickets"}]);
  buttons.push([{text:en?"⬅️ Back":"⬅️ رجوع",callback_data:"home"}]);
  const lines = list.map(r => "• <b>"+esc(r.title)+"</b> — "+fmt(r.ticket_price_points)+" "+(en?"points":"نقطة")+" | "+fmt(r.genuine_tickets_sold)+"/"+fmt(r.max_tickets_total));
  return {text:(en?"🎟 <b>Available raffles</b>":"🎟 <b>المسابقات المتاحة</b>")+"\n━━━━━━━━━━━━━━━━━━\n"+(lines.join("\n")||(en?"No published raffles at the moment.":"لا توجد مسابقات منشورة حالياً.")),keyboard:{inline_keyboard:buttons}};
}
async function raffleCustomerDetailView(env, raffleId, userId, lang = "ar") {
  const en=lang==="en";
  const r=await database(env).prepare("SELECT id,title,description,ticket_price_points,max_tickets_per_user,max_tickets_total,genuine_tickets_sold,starts_at,ends_at,status FROM raffles WHERE id=? AND status IN ('published','sales_open')").bind(raffleId).first();
  if(!r) return null;
  const salesOpen=!!r.starts_at&&!!r.ends_at&&Date.parse(r.starts_at)<=Date.now()&&Date.parse(r.ends_at)>Date.now()&&(await setting(env,"raffles_enabled","0"))==="1"&&(await setting(env,"raffle_ticket_sales_enabled","0"))==="1";
  const prizes=await database(env).prepare("SELECT prize_rank,title,description,winner_count FROM raffle_prizes WHERE raffle_id=? ORDER BY prize_rank").bind(raffleId).all();
  const mine=await database(env).prepare("SELECT COUNT(*) AS n FROM raffle_tickets WHERE raffle_id=? AND telegram_id=? AND is_test=0 AND ticket_type='paid'").bind(raffleId,String(userId)).first();
  const prizeLines=(prizes.results||[]).map(p=>"• "+esc(p.title)+" — "+fmt(p.winner_count)+(en?" winner(s)":" فائز"));
  return {raffle:r,salesOpen,text:"🎟 <b>"+esc(r.title)+"</b>\n━━━━━━━━━━━━━━━━━━\n"+esc(r.description||"")+
    "\n\n💳 "+(en?"Ticket price: ":"سعر التذكرة: ")+"<b>"+fmt(r.ticket_price_points)+" "+(en?"points":"نقطة")+"</b>"+
    "\n🎫 "+(en?"Sold: ":"المباع: ")+fmt(r.genuine_tickets_sold)+"/"+fmt(r.max_tickets_total)+
    "\n👤 "+(en?"Your tickets: ":"تذاكرك: ")+fmt(mine?.n||0)+"/"+fmt(r.max_tickets_per_user)+
    "\n\n🎁 <b>"+(en?"Prizes":"الجوائز")+"</b>\n"+(prizeLines.join("\n")||(en?"Prizes will be announced.":"سيتم إعلان الجوائز."))+
    "\n\n"+(en?"Sales: ":"البيع: ")+esc(r.starts_at||"—")+" → "+esc(r.ends_at||"—"),
    keyboard:{inline_keyboard:[
    ...(salesOpen?[[{text:en?"🛒 Buy tickets":"🛒 شراء تذاكر",callback_data:"raffle_buy_"+r.id}]]:[]),
    [{text:en?"⬅️ Back to raffles":"⬅️ العودة للمسابقات",callback_data:"raffles_list"},{text:en?"🎫 My tickets":"🎫 تذاكري",callback_data:"raffle_my_tickets"}]
  ]}};
}
async function raffleMyWinsView(env,userId,lang="ar") {
  const en=lang==="en";
  const rows=await database(env).prepare("SELECT r.title,w.prize_rank,w.selection_method,w.created_at,p.title AS prize_title,t.ticket_number FROM raffle_winners w JOIN raffles r ON r.id=w.raffle_id LEFT JOIN raffle_prizes p ON p.id=w.prize_id LEFT JOIN raffle_tickets t ON t.id=w.ticket_id WHERE w.telegram_id=? ORDER BY w.id DESC LIMIT 30").bind(String(userId)).all();
  const lines=(rows.results||[]).map(w=>"🏆 <b>"+esc(w.prize_title||((en?"Prize ":"الجائزة ")+w.prize_rank))+"</b> — "+esc(w.title)+"\n"+(en?"Ticket: ":"التذكرة: ")+"<code>"+esc(w.ticket_number||"—")+"</code>\n"+(en?(w.selection_method==="admin_selected"?"Admin-selected":"Random draw"):(w.selection_method==="admin_selected"?"تحديد إداري معلن":"سحب عشوائي"))+" | "+esc(w.created_at||""));
  return {text:(en?"🏆 <b>My winning history</b>":"🏆 <b>سجل فوزي بالمسابقات</b>")+"\n━━━━━━━━━━━━━━━━━━\n"+(lines.join("\n\n")||(en?"No prizes won yet. Good luck next time!":"لا توجد جوائز فزت بها حتى الآن. نتمنى لك التوفيق!")),keyboard:{inline_keyboard:[
    [{text:en?"🎫 My tickets":"🎫 تذاكري",callback_data:"raffle_my_tickets"},{text:en?"⬅️ Back to raffles":"⬅️ العودة للمسابقات",callback_data:"raffles_list"}],
    [{text:en?"🏠 Home":"🏠 الرئيسية",callback_data:"home"}]
  ]}};
}

async function digitalPrizeKey(env){
 const secret=String(env.DIGITAL_PRIZE_ENCRYPTION_KEY||"");
 if(secret.length<32)throw new Error("DIGITAL_PRIZE_ENCRYPTION_KEY must contain at least 32 characters");
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(secret));
 return crypto.subtle.importKey("raw",digest,{name:"AES-GCM"},false,["encrypt","decrypt"]);
}
function bytesToB64(bytes){let bin="";for(const b of bytes)bin+=String.fromCharCode(b);return btoa(bin);}
function b64ToBytes(value){const bin=atob(value);return Uint8Array.from(bin,c=>c.charCodeAt(0));}
async function encryptDigitalPrizeCode(env,plain){
 const iv=crypto.getRandomValues(new Uint8Array(12)),key=await digitalPrizeKey(env);
 const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(plain));
 return "v1."+bytesToB64(iv)+"."+bytesToB64(new Uint8Array(cipher));
}
async function decryptDigitalPrizeCode(env,payload){
 const parts=String(payload||"").split(".");if(parts.length!==3||parts[0]!=="v1")throw new Error("Invalid encrypted prize payload");
 const key=await digitalPrizeKey(env),plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:b64ToBytes(parts[1])},key,b64ToBytes(parts[2]));
 return new TextDecoder().decode(plain);
}
async function sha256Hex(value){
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(String(value)));
 return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");
}
async function digitalPrizeInventoryView(env){
 const rows=await database(env).prepare("SELECT p.id,p.title,COUNT(i.id) AS total,SUM(CASE WHEN i.status='available' THEN 1 ELSE 0 END) AS available,SUM(CASE WHEN i.status IN ('assigned','delivered') THEN 1 ELSE 0 END) AS used FROM raffle_prizes p LEFT JOIN digital_prize_inventory i ON i.prize_id=p.id WHERE p.prize_type='digital' GROUP BY p.id,p.title ORDER BY p.id DESC LIMIT 30").all();
 const buttons=[],lines=[];
 for(const x of rows.results||[]){lines.push("• <b>"+esc(x.title)+"</b> — الإجمالي: "+fmt(x.total||0)+" | المتاح: <b>"+fmt(x.available||0)+"</b> | المخصص/المسلّم: "+fmt(x.used||0));buttons.push([{text:"➕ إضافة كود — "+String(x.title).slice(0,30),callback_data:"adm_digital_add_"+x.id},...(Number(x.available||0)>0?[{text:"🗑 حذف المتبقي ("+fmt(x.available)+")",callback_data:"adm_digital_delete_available_"+x.id}]:[])]);}
 buttons.push([{text:"📨 الأكواد المسلّمة وإعادة الإرسال الإدارية",callback_data:"adm_digital_delivered"}],[{text:"⬅️ مطالبات وتسليم الجوائز",callback_data:"adm_prize_claims"}],[{text:"⬅️ لوحة الإدارة",callback_data:"adm_panel"}]);
 return {text:"🔐 <b>مخزون الأكواد الرقمية</b>\n━━━━━━━━━━━━━━━━━━\n"+(lines.join("\n\n")||"لا توجد جوائز رقمية معرفة. أنشئ جائزة رقمية من إعدادات المسابقة أولاً.")+"\n\nالأكواد محفوظة مشفّرة ولا تظهر في قوائم الإدارة. الحذف يطال المتاح فقط، ولا يمس الأكواد المخصصة أو المسلّمة.",keyboard:{inline_keyboard:buttons}};
}
async function adminDeliveredDigitalPrizesView(env){
 const rows=await database(env).prepare("SELECT e.id,e.telegram_id,e.title_snapshot,e.updated_at FROM winner_prize_entitlements e JOIN digital_prize_inventory i ON i.assigned_entitlement_id=e.id WHERE e.prize_type='digital' AND e.status='delivered' AND i.status='delivered' ORDER BY e.updated_at DESC LIMIT 20").all();
 const buttons=[],lines=[];
 for(const x of rows.results||[]){lines.push("• <b>#"+x.id+" — "+esc(x.title_snapshot)+"</b>\nالفائز: <code>"+esc(x.telegram_id)+"</code> | "+esc(x.updated_at||""));buttons.push([{text:"📨 إعادة إرسال #"+x.id,callback_data:"adm_digital_resend_"+x.id}]);}
 buttons.push([{text:"⬅️ مخزون الأكواد",callback_data:"adm_digital_inventory"}]);
 return {text:"📨 <b>الأكواد الرقمية المسلّمة</b>\n━━━━━━━━━━━━━━━━━━\n"+(lines.join("\n\n")||"لا توجد أكواد رقمية مسلّمة بعد.")+"\n\nإعادة الإرسال إدارية فقط إلى حساب الفائز الأصلي.",keyboard:{inline_keyboard:buttons}};
}
async function maybeAutoArchiveRaffle(env,raffleId,adminId="system"){
 const rid=Number(raffleId),ready=await database(env).prepare("SELECT r.id FROM raffles r WHERE r.id=? AND r.status='drawn' AND EXISTS(SELECT 1 FROM raffle_draws d WHERE d.raffle_id=r.id AND d.status='finalized') AND NOT EXISTS(SELECT 1 FROM raffle_winners w LEFT JOIN winner_prize_entitlements e ON e.winner_id=w.id WHERE w.raffle_id=r.id AND (e.id IS NULL OR e.status<>'delivered'))").bind(rid).first();
 if(!ready)return false;
 const changed=await database(env).prepare("UPDATE raffles SET status='archived',archived_at=?,archived_by=? WHERE id=? AND status='drawn'").bind(now(),String(adminId),rid).run();
 if(Number(changed.meta?.changes||0)===1){await database(env).prepare("INSERT INTO raffle_audit(raffle_id,admin_id,action,private_details) VALUES(?,?,?,?)").bind(rid,String(adminId),"raffle_auto_archived","all_prizes_resolved").run();return true;}return false;
}
async function raffleMyPrizesView(env,userId,lang="ar") {
  const rows=await database(env).prepare("SELECT id,title_snapshot,prize_type,status,created_at FROM winner_prize_entitlements WHERE telegram_id=? ORDER BY id DESC LIMIT 30").bind(String(userId)).all();
  const labels={physical:"جائزة مادية",digital:"جائزة رقمية",cash:"جائزة نقدية",points:"نقاط"};
  const statuses={pending_claim:"بانتظار المطالبة",claim_submitted:"تم إرسال المطالبة",processing:"قيد التجهيز",ready:"جاهزة",delivered:"تم التسليم",rejected:"مرفوضة",cancelled:"ملغاة"};
  const actionButtons=[],lines=[];
  for(const x of rows.results||[]){
    lines.push("🎁 <b>"+esc(x.title_snapshot)+"</b> — "+(labels[x.prize_type]||esc(x.prize_type))+"\nالحالة: <b>"+(statuses[x.status]||esc(x.status))+"</b>");
    if(x.status==="pending_claim")actionButtons.push({text:"📩 المطالبة بالجائزة #"+x.id,callback_data:"prize_claim_"+x.id});
    if(x.prize_type==="digital"&&x.status==="ready")actionButtons.push({text:"🔐 استلام الكود الرقمي #"+x.id,callback_data:"digital_prize_reveal_"+x.id});
  }
  const buttons=[];
  for(let i=0;i<actionButtons.length;i+=2)buttons.push(actionButtons.slice(i,i+2));
  buttons.push([{text:"🏆 سجل الفوز",callback_data:"raffle_my_wins"}],[{text:"🏠 الرئيسية",callback_data:"home"}]);
  return {text:"🎁 <b>جوائزي ومطالباتي</b>\n━━━━━━━━━━━━━━━━━━\n"+(lines.join("\n\n")||"لا توجد جوائز مستحقة لك حالياً."),keyboard:{inline_keyboard:buttons}};
}
async function adminPrizeClaimsView(env) {
  const rows=await database(env).prepare("SELECT c.id,c.telegram_id,e.title_snapshot,e.prize_type,c.submitted_at FROM prize_claims c JOIN winner_prize_entitlements e ON e.id=c.entitlement_id WHERE c.status='submitted' ORDER BY c.id DESC LIMIT 20").all();
  const buttons=[],lines=[];
  for(const x of rows.results||[]){
    lines.push("• <b>مطالبة #"+x.id+"</b> — "+esc(x.title_snapshot)+"\nالمستخدم: <code>"+esc(x.telegram_id)+"</code> | "+esc(x.submitted_at||""));
    buttons.push([{text:"📄 مراجعة المطالبة #"+x.id,callback_data:"adm_prize_claim_view_"+x.id}]);
  }
  buttons.push([{text:"⬅️ لوحة الإدارة",callback_data:"adm_panel"}]);
  return {text:"🎁 <b>مطالبات الجوائز</b>\n━━━━━━━━━━━━━━━━━━\n"+(lines.join("\n\n")||"لا توجد مطالبات جديدة."),keyboard:{inline_keyboard:buttons}};
}
async function adminPrizeClaimDetailView(env,claimId) {
  const x=await database(env).prepare("SELECT c.id,c.entitlement_id,c.telegram_id,c.claim_data_json,c.status,e.title_snapshot,e.prize_type,e.status AS entitlement_status FROM prize_claims c JOIN winner_prize_entitlements e ON e.id=c.entitlement_id WHERE c.id=?").bind(Number(claimId)).first();
  if(!x)return null;
  let details="";try{const parsed=JSON.parse(x.claim_data_json||"{}");details=String(parsed.details||"");}catch{}
  const rows=[];
  if(x.status==="submitted")rows.push([{text:"✅ قبول وبدء التجهيز",callback_data:"adm_prize_claim_accept_"+x.id},{text:"❌ رفض المطالبة",callback_data:"adm_prize_claim_reject_"+x.id}]);
  if(x.status==="accepted"&&x.entitlement_status==="processing")rows.push([{text:"📦 تأكيد التسليم",callback_data:"adm_prize_deliver_"+x.entitlement_id}]);
  rows.push([{text:"⬅️ قائمة المطالبات",callback_data:"adm_prize_claims"}]);
  return {claim:x,text:"🎁 <b>مراجعة مطالبة الجائزة #"+x.id+"</b>\n━━━━━━━━━━━━━━━━━━\nالجائزة: <b>"+esc(x.title_snapshot)+"</b>\nالنوع: "+esc(x.prize_type)+"\nالمستخدم: <code>"+esc(x.telegram_id)+"</code>\nالحالة: <b>"+esc(x.status)+"</b>\n\n<b>بيانات الفائز:</b>\n"+esc(details||"—"),keyboard:{inline_keyboard:rows}};
}

async function raffleMyTicketsView(env,userId,lang="ar",page=0,status="all"){
 const en=lang==="en",p=Math.max(0,Number(page)||0),size=30,stamp=now();
 const extra=status==="active"?" AND r.status='published' AND (r.ends_at IS NULL OR r.ends_at>?)":status==="ended"?" AND (r.status<>'published' OR (r.ends_at IS NOT NULL AND r.ends_at<=?))":"";
 const binds=status==="all"?[String(userId),size+1,p*size]:[String(userId),stamp,size+1,p*size];
 const q=await database(env).prepare("SELECT t.id,t.ticket_number,t.created_at,r.title FROM raffle_tickets t JOIN raffles r ON r.id=t.raffle_id WHERE t.telegram_id=? AND t.is_test=0 AND t.ticket_type='paid'"+extra+" ORDER BY t.id DESC LIMIT ? OFFSET ?").bind(...binds).all(),list=q.results||[],items=list.slice(0,size),buttons=[];
 buttons.push([{text:(status==="all"?"● ":"")+(en?"All":"الكل"),callback_data:"raffle_tickets_page_0_all",style:status==="all"?"success":"primary"},{text:(status==="active"?"● ":"")+(en?"Ongoing":"جارية"),callback_data:"raffle_tickets_page_0_active",style:status==="active"?"success":"primary"},{text:(status==="ended"?"● ":"")+(en?"Ended":"منتهية"),callback_data:"raffle_tickets_page_0_ended",style:status==="ended"?"success":"primary"}]);
 for(let i=0;i<items.length;i+=6){buttons.push(items.slice(i,i+6).map((t,j)=>({text:String(i+j+1+p*size),callback_data:"raffle_ticket_view_"+t.id+"_"+p+"_"+status,style:"primary"})));}
 const nav=[];if(p)nav.push({text:en?"⬅️ Previous":"⬅️ السابق",callback_data:"raffle_tickets_page_"+(p-1)+"_"+status});if(list.length>size)nav.push({text:en?"Next ➡️":"التالي ➡️",callback_data:"raffle_tickets_page_"+(p+1)+"_"+status});if(nav.length)buttons.push(nav);
 buttons.push([{text:en?"🏆 My wins":"🏆 سجل فوزي",callback_data:"raffle_my_wins"},{text:en?"⬅️ Raffles":"⬅️ المسابقات",callback_data:"raffles_list"}],...actionBar(lang,{back:"home",cancel:false,includeHome:true}).inline_keyboard);
 return {text:(en?"🎫 <b>My tickets</b>":"🎫 <b>تذاكري</b>")+"\n━━━━━━━━━━━━━━━━━━\n"+(items.length?(en?"Select a ticket number to view its details.":"اختر رقم التذكرة لعرض تفاصيلها."):(en?"No tickets in this category.":"لا توجد تذاكر ضمن هذا التصنيف."))+"\n"+(en?"Page ":"الصفحة ")+(p+1),keyboard:{inline_keyboard:buttons}};
}
async function raffleTicketDetailView(env,userId,ticketId,lang="ar",page=0,status="all"){
 const en=lang==="en",t=await database(env).prepare("SELECT t.ticket_number,t.created_at,r.title FROM raffle_tickets t JOIN raffles r ON r.id=t.raffle_id WHERE t.id=? AND t.telegram_id=? AND t.is_test=0 AND t.ticket_type='paid'").bind(Number(ticketId),String(userId)).first();
 if(!t)return null;
 return {text:(en?"🎫 <b>Ticket details</b>":"🎫 <b>تفاصيل التذكرة</b>")+"\n━━━━━━━━━━━━━━━━━━\n🏆 <b>"+esc(t.title)+"</b>\n"+(en?"Full ticket number:":"رقم التذكرة الكامل:")+"\n<code>"+esc(t.ticket_number)+"</code>\n🗓 "+esc(fmtSyriaShortDate(t.created_at,lang)),keyboard:{inline_keyboard:[[{text:en?"⬅️ Back":"⬅️ العودة لتذاكري",callback_data:"raffle_tickets_page_"+page+"_"+status}],[{text:en?"🏠 Home":"🏠 الرئيسية",callback_data:"home"}]]}};
}
async function createRaffleTicketPurchase(env,userId,raffleId,count,requestKey) {
  const uid=String(userId),rid=Number(raffleId),qty=Number(count),key=String(requestKey||"");
  if(!/^\d{1,20}$/.test(uid)||!Number.isSafeInteger(rid)||rid<=0||!Number.isSafeInteger(qty)||qty<1||qty>100||!/^[a-f0-9-]{36}$/i.test(key)) return {ok:false,error:"بيانات شراء التذاكر غير صالحة."};
  if((await setting(env,"raffles_enabled","0"))!=="1"||(await setting(env,"raffle_ticket_sales_enabled","0"))!=="1") return {ok:false,error:"شراء التذاكر متوقف حالياً."};
  const prior=await database(env).prepare("SELECT id,ticket_count,total_points,status FROM raffle_purchases WHERE request_key=?").bind(key).first();
  if(prior?.status==="completed") return {ok:true,already:true,purchaseId:Number(prior.id),count:Number(prior.ticket_count),total:Number(prior.total_points)};
  if(prior) return {ok:false,error:"هذا الطلب قيد المعالجة أو لم يكتمل. تواصل مع الدعم قبل إعادة المحاولة."};
  const raffle=await database(env).prepare("SELECT ticket_price_points,max_tickets_per_user,max_tickets_total,ends_at,status FROM raffles WHERE id=?").bind(rid).first();
  if(!raffle||raffle.status!=="published"||!Number.isSafeInteger(Number(raffle.ticket_price_points))||Number(raffle.ticket_price_points)<=0) return {ok:false,error:"المسابقة غير متاحة للبيع."};
  const unit=Number(raffle.ticket_price_points),total=unit*qty;
  if(!Number.isSafeInteger(total)||total<=0||total>1e12) return {ok:false,error:"إجمالي النقاط المطلوب غير صالح."};
  const bal=await database(env).prepare("SELECT cached_balance FROM points_accounts WHERE telegram_id=?").bind(uid).first();
  if(Number(bal?.cached_balance||0)<total) return {ok:false,error:"رصيد النقاط لا يكفي. المطلوب "+fmt(total)+" نقطة."};
  const stamp=now(),tickets=[];
  for(let i=0;i<qty;i++) tickets.push("SC-"+crypto.randomUUID().replace(/-/g,"").slice(0,20).toUpperCase());
  const stmts=[
    database(env).prepare("INSERT INTO raffle_purchases(raffle_id,telegram_id,request_key,ticket_count,unit_price_points,total_points,status,created_at) SELECT ?,?,?,?,?,?,'pending',? WHERE EXISTS(SELECT 1 FROM raffles r WHERE r.id=? AND r.status='published' AND r.ticket_price_points=? AND r.ends_at>? AND r.starts_at<=? AND r.genuine_tickets_sold+?<=r.max_tickets_total AND (SELECT COUNT(*) FROM raffle_tickets t WHERE t.raffle_id=r.id AND t.telegram_id=? AND t.is_test=0 AND t.ticket_type='paid')+?<=r.max_tickets_per_user AND EXISTS(SELECT 1 FROM points_accounts a WHERE a.telegram_id=? AND a.cached_balance>=?))").bind(rid,uid,key,qty,unit,total,stamp,rid,unit,stamp,stamp,qty,uid,qty,uid,total),
    database(env).prepare("UPDATE raffles SET genuine_tickets_sold=genuine_tickets_sold+? WHERE id=? AND status='published' AND genuine_tickets_sold+?<=max_tickets_total AND EXISTS(SELECT 1 FROM raffle_purchases p WHERE p.request_key=? AND p.status='pending')").bind(qty,rid,qty,key),
    database(env).prepare("UPDATE points_accounts SET cached_balance=cached_balance-?,updated_at=? WHERE telegram_id=? AND cached_balance>=? AND changes()=1").bind(total,stamp,uid,total),
    database(env).prepare("INSERT INTO points_ledger(telegram_id,amount_signed,operation_type,source_type,source_id,customer_description,idempotency_key,created_at) SELECT ?,?,'debit','raffle_purchase',?,'شراء تذاكر مسابقة','raffle_purchase:'||?,? WHERE changes()=1 AND EXISTS(SELECT 1 FROM raffle_purchases WHERE request_key=? AND status='pending')").bind(uid,-total,key,key,stamp,key)
  ];
  for(const ticket of tickets) stmts.push(database(env).prepare("INSERT INTO raffle_tickets(raffle_id,telegram_id,ticket_number,points_cost,ticket_type,is_test,ledger_entry_id,purchase_id,notification_status,created_at) SELECT ?,?,?,?,'paid',0,(SELECT id FROM points_ledger WHERE idempotency_key=?),(SELECT id FROM raffle_purchases WHERE request_key=?),'sent',? WHERE EXISTS(SELECT 1 FROM raffle_purchases p JOIN points_ledger l ON l.idempotency_key='raffle_purchase:'||p.request_key WHERE p.request_key=? AND p.status='pending')").bind(rid,uid,ticket,unit,"raffle_purchase:"+key,key,stamp,key));
  stmts.push(database(env).prepare("INSERT INTO raffle_participants(raffle_id,telegram_id,genuine_ticket_count,first_purchase_at,last_purchase_at) SELECT ?,?,?,?,? WHERE changes()=1 AND EXISTS(SELECT 1 FROM raffle_purchases WHERE request_key=? AND status='pending') ON CONFLICT(raffle_id,telegram_id) DO UPDATE SET genuine_ticket_count=raffle_participants.genuine_ticket_count+excluded.genuine_ticket_count,last_purchase_at=excluded.last_purchase_at").bind(rid,uid,qty,stamp,stamp,key));
  stmts.push(database(env).prepare("UPDATE raffles SET genuine_participant_count=(SELECT COUNT(*) FROM raffle_participants WHERE raffle_id=? AND genuine_ticket_count>0),multi_ticket_buyer_count=(SELECT COUNT(*) FROM raffle_participants WHERE raffle_id=? AND genuine_ticket_count>=2) WHERE id=? AND changes()=1").bind(rid,rid,rid));
  stmts.push(database(env).prepare("UPDATE raffle_purchases SET status='completed',ledger_entry_id=(SELECT id FROM points_ledger WHERE idempotency_key='raffle_purchase:'||?) WHERE request_key=? AND status='pending' AND changes()=1").bind(key,key));
  try { await database(env).batch(stmts); } catch(e) { await log(env,"raffle_purchase_failed","raffle_id="+rid+";user="+uid+";request="+key+";error="+String(e?.message||e).slice(0,160)).catch(()=>{}); return {ok:false,error:"تعذر إتمام الشراء ولم تُعتمد العملية. تحقق من سجل تذاكرك قبل إعادة المحاولة."}; }
  const done=await database(env).prepare("SELECT id,ticket_count,total_points,status FROM raffle_purchases WHERE request_key=?").bind(key).first();
  const actual=await database(env).prepare("SELECT COUNT(*) AS n FROM raffle_tickets WHERE purchase_id=?").bind(Number(done?.id||0)).first();
  if(done?.status!=="completed"||Number(actual?.n||0)!==qty) return {ok:false,error:"لم يكتمل تسجيل جميع التذاكر. لا تعاود الدفع؛ يرجى مراجعة الدعم."};
  await log(env,"raffle_tickets_purchased","raffle_id="+rid+";user="+uid+";count="+qty+";points="+total+";purchase="+done.id);
  return {ok:true,purchaseId:Number(done.id),count:qty,total};
}



function winnerPrizeEntitlementStatements(env,raffleId,stamp,ticketId,telegramId) {
  const drawSql="(SELECT id FROM raffle_draws WHERE raffle_id=? AND drawn_at=? AND status='draft' ORDER BY id DESC LIMIT 1)";
  const winnerFilter="w.draw_id="+drawSql+" AND w.ticket_id=? AND w.telegram_id=?";
  return [
    database(env).prepare("INSERT OR IGNORE INTO winner_prize_entitlements(winner_id,raffle_id,prize_id,telegram_id,prize_type,title_snapshot,description_snapshot,points_amount,cash_amount_minor,cash_currency,status) SELECT w.id,w.raffle_id,w.prize_id,w.telegram_id,p.prize_type,p.title,p.description,p.award_points,p.cash_amount_minor,p.cash_currency,CASE WHEN p.prize_type='points' THEN 'delivered' ELSE 'pending_claim' END FROM raffle_winners w JOIN raffle_prizes p ON p.id=w.prize_id WHERE "+winnerFilter).bind(raffleId,stamp,ticketId,String(telegramId)),
    database(env).prepare("INSERT OR IGNORE INTO points_accounts(telegram_id,cached_balance,updated_at) SELECT ?,0,? WHERE EXISTS(SELECT 1 FROM raffle_winners w JOIN raffle_prizes p ON p.id=w.prize_id WHERE "+winnerFilter+" AND p.prize_type='points' AND p.award_points>0)").bind(String(telegramId),stamp,raffleId,stamp,ticketId,String(telegramId)),
    database(env).prepare("INSERT OR IGNORE INTO points_ledger(telegram_id,amount_signed,operation_type,source_type,source_id,customer_description,admin_reason,admin_id,idempotency_key,created_at) SELECT w.telegram_id,p.award_points,'credit','raffle_prize_points',CAST(w.id AS TEXT),'جائزة نقاط من المسابقة','','','raffle_prize_points:'||w.id,? FROM raffle_winners w JOIN raffle_prizes p ON p.id=w.prize_id WHERE "+winnerFilter+" AND p.prize_type='points' AND p.award_points>0").bind(stamp,raffleId,stamp,ticketId,String(telegramId)),
    database(env).prepare("UPDATE points_accounts SET cached_balance=cached_balance+(SELECT amount_signed FROM points_ledger WHERE idempotency_key=(SELECT 'raffle_prize_points:'||w.id FROM raffle_winners w WHERE "+winnerFilter+")),updated_at=? WHERE telegram_id=? AND changes()=1 AND EXISTS(SELECT 1 FROM points_ledger WHERE idempotency_key=(SELECT 'raffle_prize_points:'||w.id FROM raffle_winners w WHERE "+winnerFilter+"))").bind(raffleId,stamp,ticketId,String(telegramId),stamp,String(telegramId),raffleId,stamp,ticketId,String(telegramId))
  ];
}

async function executeRaffleAdminDraw(env,adminId,raffleId,winners) {
  const rid=Number(raffleId),stamp=now();
  const raffle=await database(env).prepare("SELECT status,mode,ends_at,prevent_repeat_winners FROM raffles WHERE id=?").bind(rid).first();
  if(!raffle||raffle.status!=="published"||raffle.mode!=="admin_selected"||!raffle.ends_at||Date.parse(raffle.ends_at)>Date.parse(stamp)) return {ok:false,error:"المسابقة ليست جاهزة للتحديد الإداري."};
  const prior=await database(env).prepare("SELECT id FROM raffle_draws WHERE raffle_id=? AND status='finalized' LIMIT 1").bind(rid).first();
  if(prior)return {ok:false,error:"تم تثبيت نتيجة لهذه المسابقة مسبقاً."};
  if(!Array.isArray(winners)||!winners.length)return {ok:false,error:"قائمة الفائزين فارغة."};
  const prizes=await database(env).prepare("SELECT id,prize_rank,winner_count FROM raffle_prizes WHERE raffle_id=?").bind(rid).all();
  const expected=(prizes.results||[]).reduce((n,p)=>n+Number(p.winner_count||0),0);
  if(winners.length!==expected||new Set(winners.map(w=>Number(w.ticketId))).size!==winners.length)return {ok:false,error:"عدد التذاكر المختارة لا يطابق خطة الجوائز أو يحتوي تكراراً."};
  if(Number(raffle.prevent_repeat_winners??1)===1&&new Set(winners.map(w=>String(w.telegramId))).size!==winners.length)return {ok:false,error:"إعداد منع تكرار الفائزين مفعّل؛ لا يمكن اختيار المشترك نفسه لأكثر من جائزة."};
  const ids=winners.map(w=>Number(w.ticketId));
  const placeholders=ids.map(()=>"?").join(",");
  const valid=await database(env).prepare("SELECT id,telegram_id FROM raffle_tickets WHERE raffle_id=? AND is_test=0 AND ticket_type='paid' AND id IN ("+placeholders+")").bind(rid,...ids).all();
  const validRows=valid.results||[];
  if(validRows.length!==winners.length||winners.some(w=>!validRows.some(t=>Number(t.id)===Number(w.ticketId)&&String(t.telegram_id)===String(w.telegramId))))return {ok:false,error:"تغيرت إحدى التذاكر المختارة أو أن صاحب التذكرة لا يطابق بيانات الفائز."};
  const canonical=JSON.stringify({raffleId:rid,method:"admin_selected",adminId:String(adminId),winners:winners.map(w=>[w.ticketId,w.telegramId,w.prizeId])});
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(canonical));
  const hash=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");
  const stmts=[database(env).prepare("INSERT INTO raffle_draws(raffle_id,selection_method,eligible_ticket_count,winner_count,selected_by,drawn_at,result_hash,status) SELECT ?,'admin_selected',(SELECT COUNT(*) FROM raffle_tickets WHERE raffle_id=? AND is_test=0 AND ticket_type='paid'),?,?,?,?,'draft' WHERE EXISTS(SELECT 1 FROM raffles WHERE id=? AND status='published' AND mode='admin_selected' AND ends_at<=? AND NOT EXISTS(SELECT 1 FROM raffle_draws WHERE raffle_id=? AND status='finalized'))").bind(rid,rid,winners.length,String(adminId),stamp,hash,rid,stamp,rid)];
  for(const w of winners){
    stmts.push(database(env).prepare("INSERT INTO raffle_winners(raffle_id,telegram_id,ticket_id,prize_rank,selection_method,prize_id,draw_id,notification_status,created_at) SELECT ?,?,?,?,'admin_selected',?,(SELECT id FROM raffle_draws WHERE raffle_id=? AND status='draft' AND drawn_at=? ORDER BY id DESC LIMIT 1),'pending',? WHERE EXISTS(SELECT 1 FROM raffle_draws WHERE raffle_id=? AND status='draft' AND drawn_at=?)").bind(rid,String(w.telegramId),Number(w.ticketId),Number(w.prizeRank),Number(w.prizeId),rid,stamp,stamp,rid,stamp));
    stmts.push(...winnerPrizeEntitlementStatements(env,rid,stamp,Number(w.ticketId),String(w.telegramId)));
  }
  stmts.push(database(env).prepare("UPDATE raffle_draws SET status='finalized' WHERE raffle_id=? AND status='draft' AND drawn_at=? AND (SELECT COUNT(*) FROM raffle_winners WHERE draw_id=raffle_draws.id)=?").bind(rid,stamp,winners.length));
  stmts.push(database(env).prepare("UPDATE raffles SET status='drawn',drawn_at=? WHERE id=? AND status='published' AND changes()=1 AND EXISTS(SELECT 1 FROM raffle_draws WHERE raffle_id=? AND status='finalized' AND drawn_at=?)").bind(stamp,rid,rid,stamp));
  try{await database(env).batch(stmts);}catch(e){await log(env,"raffle_admin_draw_failed","raffle_id="+rid+";admin="+adminId+";error="+String(e?.message||e).slice(0,160)).catch(()=>{});return {ok:false,error:"تعذر تثبيت التحديد الإداري. راجع سجل المسابقة."};}
  const draw=await database(env).prepare("SELECT id,status FROM raffle_draws WHERE raffle_id=? AND drawn_at=? ORDER BY id DESC LIMIT 1").bind(rid,stamp).first();
  if(!draw||draw.status!=="finalized")return {ok:false,error:"لم يتم تثبيت نتيجة التحديد الإداري."};
  await log(env,"raffle_admin_draw_finalized","raffle_id="+rid+";draw_id="+draw.id+";winners="+winners.length+";admin="+adminId);
  await database(env).prepare("INSERT INTO raffle_audit(raffle_id,admin_id,action,private_details) VALUES(?,?,?,?)").bind(rid,String(adminId),"admin_selected_draw_finalized","draw_id="+draw.id+";winner_count="+winners.length+";sha256="+hash).run().catch(()=>{});
  return {ok:true,drawId:Number(draw.id),winners:winners.length};
}
function secureRandomIndex(max) {
  if(!Number.isSafeInteger(max)||max<=0||max>0x100000000) throw new Error("Invalid random range");
  const range=0x100000000,limit=Math.floor(range/max)*max,buf=new Uint32Array(1);
  for(let i=0;i<128;i++){crypto.getRandomValues(buf);if(buf[0]<limit)return buf[0]%max;}
  throw new Error("Secure random rejection limit reached");
}
async function executeRaffleRandomDraw(env,adminId,raffleId) {
  const rid=Number(raffleId),stamp=now();
  const raffle=await database(env).prepare("SELECT id,title,status,mode,ends_at,winner_count,prevent_repeat_winners FROM raffles WHERE id=?").bind(rid).first();
  if(!raffle||raffle.status!=="published"||raffle.mode!=="random"||!raffle.ends_at||Date.parse(raffle.ends_at)>Date.parse(stamp)) return {ok:false,error:"المسابقة غير جاهزة للسحب العشوائي أو لم ينتهِ وقت البيع."};
  const previous=await database(env).prepare("SELECT id FROM raffle_draws WHERE raffle_id=? AND status='finalized' LIMIT 1").bind(rid).first();
  if(previous) return {ok:false,error:"تم تنفيذ السحب لهذه المسابقة مسبقاً. لا يمكن استبدال النتيجة."};
  const prizeResult=await database(env).prepare("SELECT id,prize_rank,title,winner_count FROM raffle_prizes WHERE raffle_id=? ORDER BY prize_rank").bind(rid).all();
  const prizes=prizeResult.results||[],winnerCount=prizes.reduce((n,p)=>n+Number(p.winner_count||0),0);
  if(!prizes.length||winnerCount<1||winnerCount!==Number(raffle.winner_count)) return {ok:false,error:"خطة الجوائز غير مكتملة أو لا تطابق عدد الفائزين المحفوظ."};
  const countRow=await database(env).prepare("SELECT COUNT(*) AS n FROM raffle_tickets WHERE raffle_id=? AND is_test=0 AND ticket_type='paid'").bind(rid).first();
  const eligible=Number(countRow?.n||0),uniqueRow=await database(env).prepare("SELECT COUNT(DISTINCT telegram_id) AS n FROM raffle_tickets WHERE raffle_id=? AND is_test=0 AND ticket_type='paid'").bind(rid).first();
  const uniqueParticipants=Number(uniqueRow?.n||0),preventRepeat=Number(raffle.prevent_repeat_winners??1)===1;
  if(eligible<winnerCount) return {ok:false,error:"عدد التذاكر الحقيقية المؤهلة أقل من عدد الفائزين المحدد."};
  if(preventRepeat&&uniqueParticipants<winnerCount)return {ok:false,error:"منع تكرار الفائزين مفعّل، لكن عدد المشتركين الفريدين ("+uniqueParticipants+") أقل من عدد الفائزين المطلوب ("+winnerCount+"). لم تُثبت أي نتيجة."};
  const selected=[],usedTickets=new Set(),usedUsers=new Set();
  for(const prize of prizes){
    for(let i=0;i<Number(prize.winner_count);i++){
      const excluded=preventRepeat?[...usedUsers]:[...usedTickets];
      const clause=excluded.length?(preventRepeat?" AND telegram_id NOT IN (":" AND id NOT IN (")+excluded.map(()=>"?").join(",")+")":"";
      const remainingRow=await database(env).prepare("SELECT COUNT(*) AS n FROM raffle_tickets WHERE raffle_id=? AND is_test=0 AND ticket_type='paid'"+clause).bind(rid,...excluded).first();
      const available=Number(remainingRow?.n||0);
      if(available<1)return {ok:false,error:"لم يتبقَّ عدد كافٍ من التذاكر/المشتركين الفريدين. لم تُثبت أي نتيجة."};
      const offset=secureRandomIndex(available),sql="SELECT id,telegram_id,ticket_number FROM raffle_tickets WHERE raffle_id=? AND is_test=0 AND ticket_type='paid'"+clause+" ORDER BY id LIMIT 1 OFFSET ?";
      const row=await database(env).prepare(sql).bind(rid,...excluded,offset).first();
      if(!row) return {ok:false,error:"تعذر اختيار تذكرة مؤهلة. لم تُحفظ أي نتيجة."};
      usedTickets.add(Number(row.id));usedUsers.add(String(row.telegram_id));selected.push({ticketId:Number(row.id),telegramId:String(row.telegram_id),ticketNumber:String(row.ticket_number),prizeId:Number(prize.id),prizeRank:Number(prize.prize_rank),prizeTitle:String(prize.title)});
    }
  }
  const canonical=JSON.stringify({raffleId:rid,eligible,winners:selected.map(x=>[x.ticketId,x.telegramId,x.prizeId])});
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(canonical));
  const hash=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");
  const stmts=[database(env).prepare("INSERT INTO raffle_draws(raffle_id,selection_method,eligible_ticket_count,winner_count,selected_by,drawn_at,result_hash,status) SELECT ?,'random',?,?,?,?,?,'draft' WHERE EXISTS(SELECT 1 FROM raffles WHERE id=? AND status='published' AND mode='random' AND ends_at<=? AND NOT EXISTS(SELECT 1 FROM raffle_draws WHERE raffle_id=? AND status='finalized'))").bind(rid,eligible,winnerCount,String(adminId),stamp,hash,rid,stamp,rid)];
  for(const w of selected){
    stmts.push(database(env).prepare("INSERT INTO raffle_winners(raffle_id,telegram_id,ticket_id,prize_rank,selection_method,prize_id,draw_id,notification_status,created_at) SELECT ?,?,?,?,'random',?,(SELECT id FROM raffle_draws WHERE raffle_id=? AND status='draft' AND drawn_at=? ORDER BY id DESC LIMIT 1),'pending',? WHERE EXISTS(SELECT 1 FROM raffle_draws WHERE raffle_id=? AND status='draft' AND drawn_at=?)").bind(rid,w.telegramId,w.ticketId,w.prizeRank,w.prizeId,rid,stamp,stamp,rid,stamp));
    stmts.push(...winnerPrizeEntitlementStatements(env,rid,stamp,w.ticketId,w.telegramId));
  }
  stmts.push(database(env).prepare("UPDATE raffle_draws SET status='finalized' WHERE raffle_id=? AND status='draft' AND drawn_at=? AND (SELECT COUNT(*) FROM raffle_winners WHERE draw_id=raffle_draws.id)=?").bind(rid,stamp,winnerCount));
  stmts.push(database(env).prepare("UPDATE raffles SET status='drawn',drawn_at=? WHERE id=? AND status='published' AND changes()=1 AND EXISTS(SELECT 1 FROM raffle_draws WHERE raffle_id=? AND status='finalized' AND drawn_at=?)").bind(stamp,rid,rid,stamp));
  try{await database(env).batch(stmts);}catch(e){await log(env,"raffle_draw_failed","raffle_id="+rid+";admin="+adminId+";error="+String(e?.message||e).slice(0,180)).catch(()=>{});return {ok:false,error:"تعذر تثبيت نتيجة السحب. لم يتم اعتماد نتيجة بديلة."};}
  const draw=await database(env).prepare("SELECT id,eligible_ticket_count,winner_count,status FROM raffle_draws WHERE raffle_id=? AND drawn_at=? ORDER BY id DESC LIMIT 1").bind(rid,stamp).first();
  const saved=draw?.status==="finalized"?await database(env).prepare("SELECT w.telegram_id,w.ticket_id,w.prize_rank,w.prize_id,t.ticket_number,p.title AS prize_title FROM raffle_winners w JOIN raffle_tickets t ON t.id=w.ticket_id LEFT JOIN raffle_prizes p ON p.id=w.prize_id WHERE w.draw_id=? ORDER BY w.prize_rank,w.id").bind(Number(draw.id)).all():null;
  if(!draw||draw.status!=="finalized"||(saved?.results||[]).length!==winnerCount) return {ok:false,error:"لم يتم تثبيت نتيجة كاملة. راجع سجل المسابقة قبل أي إجراء آخر."};
  await log(env,"raffle_random_draw_finalized","raffle_id="+rid+";draw_id="+draw.id+";winners="+winnerCount+";admin="+adminId);
  await database(env).prepare("INSERT INTO raffle_audit(raffle_id,admin_id,action,private_details) VALUES(?,?,?,?)").bind(rid,String(adminId),"random_draw_finalized","draw_id="+draw.id+";eligible="+eligible+";winner_count="+winnerCount+";sha256="+hash).run().catch(()=>{});
  return {ok:true,drawId:Number(draw.id),eligible,winners:saved.results||[]};
}


async function sendRaffleWinnerNotifications(env,raffleId,limit=10) {
  const rid=Number(raffleId),cap=Math.max(1,Math.min(10,Number(limit)||10)),stamp=now();
  const stale=new Date(Date.now()-5*60*1000).toISOString();
  const rows=await database(env).prepare("SELECT w.id,w.telegram_id,w.ticket_id,w.prize_rank,t.ticket_number,p.title AS prize_title FROM raffle_winners w LEFT JOIN raffle_tickets t ON t.id=w.ticket_id LEFT JOIN raffle_prizes p ON p.id=w.prize_id WHERE w.raffle_id=? AND w.notification_status IN ('pending','failed') AND (w.notification_sent_at IS NULL OR w.notification_sent_at<?) ORDER BY w.prize_rank,w.id LIMIT ?").bind(rid,stale,cap).all();
  let sent=0,failed=0,claimed=0;
  for(const w of rows.results||[]){
    const claim=await database(env).prepare("UPDATE raffle_winners SET notification_sent_at=? WHERE id=? AND notification_status IN ('pending','failed') AND (notification_sent_at IS NULL OR notification_sent_at<?)").bind(stamp,Number(w.id),stale).run();
    if(Number(claim.meta?.changes||0)!==1) continue;
    claimed++;
    try{
      const lang=await userLang(env,w.telegram_id);
      const message=lang==="en"
        ?"🏆 <b>Congratulations! You won a raffle prize!</b>\nPrize: <b>"+esc(w.prize_title||("Prize "+w.prize_rank))+"</b>\nYour winning ticket: <code>"+esc(w.ticket_number||"—")+"</code>\nThank you for participating in Syria Cash."
        :"🏆 <b>مبارك! لقد فزت بإحدى جوائز المسابقة!</b>\nالجائزة: <b>"+esc(w.prize_title||("الجائزة "+w.prize_rank))+"</b>\nرقم تذكرتك الفائزة: <code>"+esc(w.ticket_number||"—")+"</code>\nشكراً لمشاركتك في سوريا كاش.";
      await send(env,w.telegram_id,message);
      await database(env).prepare("UPDATE raffle_winners SET notification_status='sent',notification_sent_at=?,notification_error='' WHERE id=? AND notification_sent_at=?").bind(now(),Number(w.id),stamp).run();
      sent++;
    }catch(e){
      await database(env).prepare("UPDATE raffle_winners SET notification_status='failed',notification_sent_at=NULL,notification_error=? WHERE id=? AND notification_sent_at=?").bind(String(e?.message||e).slice(0,500),Number(w.id),stamp).run().catch(()=>{});
      failed++;
    }
  }
  const left=await database(env).prepare("SELECT COUNT(*) AS n FROM raffle_winners WHERE raffle_id=? AND notification_status IN ('pending','failed')").bind(rid).first();
  return {sent,failed,claimed,remaining:Number(left?.n||0)};
}

function raffleAdminFilterMenu(d={}) {
 const f=d.filters||{};
 const labels={date:{all:"الكل",today:"اليوم","7d":"آخر 7 أيام","30d":"آخر 30 يوماً",range:(f.date_from||"")+" إلى "+(f.date_to||"")},draw:{all:"الكل",drawn:"تم السحب",not_drawn:"لم يتم السحب"},delivery:{all:"الكل",pending_claim:"بانتظار المطالبة",claim_submitted:"مطالبة مرسلة",processing:"قيد التجهيز",ready:"جاهزة",delivered:"تم التسليم",rejected:"مرفوضة",cancelled:"ملغاة"},type:{all:"الكل",digital:"رقمية",physical:"مادية",points:"نقاط",cash:"نقدية"}};
 const rows=[
  [{text:"📅 التاريخ: "+(labels.date[f.date||"all"]||"الكل"),callback_data:"adm_rf_date"}],
  [{text:"🎲 السحب: "+(labels.draw[f.draw||"all"]||"الكل"),callback_data:"adm_rf_draw"}],
  [{text:"🎁 التسليم: "+(labels.delivery[f.delivery||"all"]||"الكل"),callback_data:"adm_rf_delivery"}],
  [{text:"🏷 نوع الجائزة: "+(labels.type[f.type||"all"]||"الكل"),callback_data:"adm_rf_type"}],
  [{text:"✅ تطبيق",callback_data:"adm_rf_apply"},{text:"🧹 مسح",callback_data:"adm_rf_reset"}],
  [{text:"⬅️ رجوع",callback_data:"adm_raffles"}]
 ];
 return {text:"🔎 <b>تصفية سجلات المسابقات</b>\n━━━━━━━━━━━━━━━━━━\nيمكن الجمع بين الفلاتر الأربعة. التاريخ حسب تاريخ إنشاء المسابقة.",keyboard:{inline_keyboard:rows}};
}
function raffleAdminFilterOptions(kind) {
 const rows=[];
 if(kind==="date"){
  rows.push([{text:"الكل",callback_data:"adm_rf_set_date_all"},{text:"اليوم",callback_data:"adm_rf_set_date_today"}]);
  rows.push([{text:"7 أيام",callback_data:"adm_rf_set_date_7d"},{text:"30 يوماً",callback_data:"adm_rf_set_date_30d"}]);
  rows.push([{text:"📆 تاريخ مخصص",callback_data:"adm_rf_date_custom"}]);
 } else if(kind==="draw") rows.push([{text:"الكل",callback_data:"adm_rf_set_draw_all"},{text:"تم السحب",callback_data:"adm_rf_set_draw_drawn"},{text:"لم يتم",callback_data:"adm_rf_set_draw_not_drawn"}]);
 else if(kind==="delivery"){
  rows.push([{text:"الكل",callback_data:"adm_rf_set_delivery_all"},{text:"بانتظار المطالبة",callback_data:"adm_rf_set_delivery_pending_claim"}]);
  rows.push([{text:"مطالبة مرسلة",callback_data:"adm_rf_set_delivery_claim_submitted"},{text:"قيد التجهيز",callback_data:"adm_rf_set_delivery_processing"}]);
  rows.push([{text:"جاهزة",callback_data:"adm_rf_set_delivery_ready"},{text:"تم التسليم",callback_data:"adm_rf_set_delivery_delivered"}]);
  rows.push([{text:"مرفوضة",callback_data:"adm_rf_set_delivery_rejected"},{text:"ملغاة",callback_data:"adm_rf_set_delivery_cancelled"}]);
 } else if(kind==="type"){
  rows.push([{text:"الكل",callback_data:"adm_rf_set_type_all"},{text:"رقمية",callback_data:"adm_rf_set_type_digital"}]);
  rows.push([{text:"مادية",callback_data:"adm_rf_set_type_physical"},{text:"نقاط",callback_data:"adm_rf_set_type_points"},{text:"نقدية",callback_data:"adm_rf_set_type_cash"}]);
 }
 rows.push([{text:"⬅️ رجوع للفلاتر",callback_data:"adm_rf_menu"}]);
 const title={date:"التاريخ",draw:"حالة السحب",delivery:"حالة تسليم الجوائز",type:"نوع الجائزة"}[kind]||"الفلاتر";
 return {text:"🔎 <b>اختر "+title+"</b>",keyboard:{inline_keyboard:rows}};
}

async function raffleAdminView(env,filter="active",search="",filters={}) {
 const mode=["active","archived","all"].includes(filter)?filter:"active",needle=String(search||"").trim().slice(0,80),f=filters||{};
 const where=mode==="archived"?"r.status='archived'":mode==="active"?"r.status<>'archived'":"1=1";
 const cond=[where,"(?='' OR r.title LIKE ? OR CAST(r.id AS TEXT)=?)"],args=[needle,needle?"%"+needle+"%":"",needle];
 const date=String(f.date||"all"),draw=String(f.draw||"all"),delivery=String(f.delivery||"all"),type=String(f.type||"all");
 if(date==="today")cond.push("date(r.created_at)=date('now')");
 else if(date==="7d")cond.push("date(r.created_at)>=date('now','-6 days')");
 else if(date==="30d")cond.push("date(r.created_at)>=date('now','-29 days')");
 else if(date==="range" && /^\d{4}-\d{2}-\d{2}$/.test(String(f.date_from||"")) && /^\d{4}-\d{2}-\d{2}$/.test(String(f.date_to||""))){cond.push("date(r.created_at)>=date(?) AND date(r.created_at)<=date(?)");args.push(f.date_from,f.date_to);}
 if(draw==="drawn")cond.push("EXISTS(SELECT 1 FROM raffle_draws d WHERE d.raffle_id=r.id AND d.status='finalized')");
 else if(draw==="not_drawn")cond.push("NOT EXISTS(SELECT 1 FROM raffle_draws d WHERE d.raffle_id=r.id AND d.status='finalized')");
 const ds=["pending_claim","claim_submitted","processing","ready","delivered","rejected","cancelled"];
 if(ds.includes(delivery)){cond.push("EXISTS(SELECT 1 FROM winner_prize_entitlements e WHERE e.raffle_id=r.id AND e.status=?)");args.push(delivery);}
 const ts=["digital","physical","points","cash"];
 if(ts.includes(type)){cond.push("EXISTS(SELECT 1 FROM raffle_prizes p WHERE p.raffle_id=r.id AND p.prize_type=?)");args.push(type);}
 const result=await database(env).prepare("SELECT r.id,r.title,r.status,r.mode,r.genuine_participant_count,r.genuine_tickets_sold FROM raffles r WHERE "+cond.join(" AND ")+" ORDER BY r.id DESC LIMIT 30").bind(...args).all();
 const rows=[[{text:"➕ إنشاء مسابقة جديدة",callback_data:"adm_raffle_create"}]],raffleEnabled=(await setting(env,"raffles_enabled","0"))==="1",salesEnabled=(await setting(env,"raffle_ticket_sales_enabled","0"))==="1";
 rows.push([{text:(raffleEnabled?"🔴 إيقاف":"🟢 تفعيل")+" نظام المسابقات",callback_data:"adm_raffle_toggle_enabled"}],[{text:(salesEnabled?"🔴 إيقاف":"🟢 تفعيل")+" شراء التذاكر",callback_data:"adm_raffle_toggle_sales"}]);
 rows.push([{text:"النشطة",callback_data:"adm_raffles_filter_active"},{text:"المؤرشفة",callback_data:"adm_raffles_filter_archived"},{text:"الكل",callback_data:"adm_raffles_filter_all"}],[{text:"🔎 بحث بالاسم أو الرقم",callback_data:"adm_raffles_search"},{text:"🧰 تصفية متقدمة",callback_data:"adm_raffle_filters"}]);
 const activeFilters=[date!=="all",draw!=="all",delivery!=="all",type!=="all"].filter(Boolean).length;
 let text="🎟 <b>إدارة المسابقات</b>\n━━━━━━━━━━━━━━━━━━\nالقائمة: <b>"+({active:"النشطة",archived:"المؤرشفة",all:"الكل"}[mode])+"</b>"+(needle?"\nالبحث: <code>"+esc(needle)+"</code>":"")+"\nالفلاتر النشطة: <b>"+activeFilters+"</b>\n";
 const list=result.results||[];if(!list.length)text+="\nلا توجد نتائج مطابقة.\n";
 for(const r of list){text+="\n<b>#"+r.id+" — "+esc(r.title)+"</b>\nالحالة: "+esc(r.status)+" | الاختيار: "+(r.mode==="admin_selected"?"تحديد إداري معلن":"سحب عشوائي")+"\nالتذاكر: "+fmt(r.genuine_tickets_sold)+" | المشاركون: "+fmt(r.genuine_participant_count)+"\n";rows.push([{text:"⚙️ إدارة المسابقة #"+r.id,callback_data:"adm_raffle_view_"+r.id}]);}
 rows.push([{text:"⬅️ رجوع إلى لوحة الإدارة",callback_data:"adm_panel"}]);return {text:safeHtmlSlice(text,3900),keyboard:{inline_keyboard:rows}};
}
async function raffleAnnouncementKeyboard(env,raffle){
 const cfg=raffleAnnouncementConfig(raffle);
 return styledKeyboard({inline_keyboard:cfg.visibility.cta?[ [{text:"🎟 فتح البوت",url:await botLink(env)}] ]:[]});
}
async function refreshRaffleAnnouncement(env, raffleId) {
  const view=await raffleCampaignView(env,raffleId),r=view?.raffle;
  if(!r || !r.channel_id || !Number(r.channel_message_id||0) || !["published","drawn","archived"].includes(r.status)) return {ok:false};
  try {
    const ended=r.status==="published" && r.ends_at && Date.parse(r.ends_at)<=Date.now();
    const isWinners=r.status==="drawn" || r.status==="archived";
    let announcement="",stageText="🚀 <b>بدأت المسابقة!</b>";
    if(ended){announcement=raffleAnnouncementText(r,view.prizes)+"\n\n⏳ <b>انتهت المسابقة – بانتظار إعلان النتائج</b>";stageText="⏳ <b>انتهت المسابقة</b>\nبانتظار إعلان النتائج.";}
    else if(isWinners){
      const winners=await database(env).prepare("SELECT w.prize_rank,w.telegram_id,t.ticket_number,p.title AS prize_title,u.first_name,u.username FROM raffle_winners w LEFT JOIN raffle_tickets t ON t.id=w.ticket_id LEFT JOIN raffle_prizes p ON p.id=w.prize_id LEFT JOIN users u ON u.telegram_id=w.telegram_id WHERE w.raffle_id=? ORDER BY w.prize_rank,w.id").bind(Number(raffleId)).all();
      const lines=(winners.results||[]).map((w,i)=>{const name=String(w.first_name||"").trim() || (w.username?"@"+String(w.username).replace(/^@/,""):"الفائز "+(i+1));return "🏆 <b>"+esc(w.prize_title||("الجائزة "+w.prize_rank))+"</b>\n👤 "+esc(name)+"\n🎫 التذكرة: <code>"+esc(w.ticket_number||"—")+"</code>";});
      announcement=raffleAnnouncementText(r,view.prizes)+"\n\n🏆 <b>نتائج المسابقة – الفائزون</b>\n\n"+(lines.join("\n\n")||"سيتم إعلان النتائج لاحقاً.")+"\n\n🎉 مبارك للفائزين، وشكراً لجميع المشاركين في سوريا كاش!";
      stageText="🏆 <b>تم إعلان نتائج المسابقة</b>\nمبارك للفائزين!";
    }else announcement=raffleAnnouncementText(r,view.prizes);

    const media=await database(env).prepare("SELECT * FROM raffle_stage_media WHERE raffle_id=?").bind(Number(raffleId)).first();
    if(media?.text_message_id && media?.details_message_id){
      const selectedFile=isWinners?media.winners_file_id:(ended?media.end_file_id:media.start_file_id);
      const introText=isWinners?"🏆 <b>أُعلنت نتائج المسابقة!</b>":ended?"⏳ <b>انتهت المسابقة – بانتظار إعلان النتائج</b>":"🎟 <b>"+esc(r.title)+"</b>\n━━━━━━━━━━━━━━━━━━\n🚀 <b>بدأت المسابقة!</b>\nشارك الآن واربح جوائز رائعة من Syria Cash.";
      await tg(env,"editMessageText",{chat_id:r.channel_id,message_id:Number(media.text_message_id),text:safeHtmlSlice(introText,3900),parse_mode:"HTML",disable_web_page_preview:true});
      await tg(env,"editMessageText",{chat_id:r.channel_id,message_id:Number(media.details_message_id),text:safeHtmlSlice(announcement,3900),parse_mode:"HTML",disable_web_page_preview:true,reply_markup:await raffleAnnouncementKeyboard(env,r)});
      if(media.media_message_id && selectedFile){
        await tg(env,"editMessageMedia",{chat_id:r.channel_id,message_id:Number(media.media_message_id),media:{type:"photo",media:selectedFile}});
      }else if(media.media_message_id && !selectedFile){
        await tg(env,"deleteMessage",{chat_id:r.channel_id,message_id:Number(media.media_message_id)});
        await database(env).prepare("UPDATE raffle_stage_media SET media_message_id=NULL,updated_at=? WHERE raffle_id=?").bind(now(),Number(raffleId)).run();
      }else if(!media.media_message_id && selectedFile){
        const photo=await tg(env,"sendPhoto",{chat_id:r.channel_id,photo:selectedFile});
        const replacement=await tg(env,"sendMessage",{chat_id:r.channel_id,text:safeHtmlSlice(announcement,3900),parse_mode:"HTML",disable_web_page_preview:true,reply_markup:await raffleAnnouncementKeyboard(env,r)});
        await tg(env,"deleteMessage",{chat_id:r.channel_id,message_id:Number(media.details_message_id)}).catch(()=>{});
        await database(env).prepare("UPDATE raffle_stage_media SET media_message_id=?,details_message_id=?,updated_at=? WHERE raffle_id=?").bind(Number(photo?.message_id||0)||null,Number(replacement?.message_id||0)||null,now(),Number(raffleId)).run();
      }
    }else{
      await tg(env,"editMessageText",{chat_id:r.channel_id,message_id:Number(r.channel_message_id),text:safeHtmlSlice(announcement,3900),parse_mode:"HTML",disable_web_page_preview:true,reply_markup:await raffleAnnouncementKeyboard(env,r)});
    }
    return {ok:true};
  } catch(e) { return {ok:false,reason:String(e?.message||e).slice(0,180)}; }
}

async function processRaffleDeadlineAnnouncements(env) {
  const due=await database(env).prepare(`
    SELECT r.id
    FROM raffles r
    WHERE r.status='published'
      AND r.ends_at IS NOT NULL
      AND r.ends_at<=?
      AND NOT EXISTS (
        SELECT 1 FROM raffle_audit a
        WHERE a.raffle_id=r.id AND a.action='deadline_announcement_updated'
      )
    ORDER BY r.ends_at,r.id
    LIMIT 20
  `).bind(now()).all();
  for(const row of due.results||[]){
    const rid=Number(row.id);
    try{
      const result=await refreshRaffleAnnouncement(env,rid);
      if(result.ok){
        await database(env).prepare("INSERT INTO raffle_audit(raffle_id,admin_id,action,private_details) VALUES(?,?,?,?)")
          .bind(rid,"system","deadline_announcement_updated","existing 10-minute scheduled trigger").run();
      }else{
        await log(env,"raffle_deadline_announcement_failed","raffle_id="+rid+";reason="+String(result.reason||"not_updated").slice(0,160)).catch(()=>{});
      }
    }catch(e){
      await log(env,"raffle_deadline_announcement_failed","raffle_id="+rid+";error="+String(e?.message||e).slice(0,160)).catch(()=>{});
    }
  }
}

async function raffleHasFinalDraw(env, raffleId) {
  const row=await database(env).prepare("SELECT id FROM raffle_draws WHERE raffle_id=? AND status='finalized' LIMIT 1").bind(Number(raffleId)).first();
  return !!row;
}
async function raffleCampaignView(env, raffleId) {
  const raffle = await database(env).prepare("SELECT * FROM raffles WHERE id=?").bind(raffleId).first();
  if (!raffle) return null;
  const result = await database(env).prepare("SELECT * FROM raffle_prizes WHERE raffle_id=? ORDER BY prize_rank").bind(raffleId).all();
  const prizes = result.results || [];
  let text = "🎟 <b>"+esc(raffle.title)+"</b>\n━━━━━━━━━━━━━━━━━━\nالوصف: "+esc(raffle.description||"—")+"\nالسعر: <b>"+fmt(raffle.ticket_price_points)+" نقطة</b> | الحد: <b>"+fmt(raffle.max_tickets_total)+"</b> | حد اللاعب: <b>"+fmt(raffle.max_tickets_per_user)+"</b>\nطريقة الاختيار: <b>"+(raffle.mode==="admin_selected"?"تحديد إداري معلن":"سحب عشوائي حقيقي")+"</b>\nالفائز لكل مشترك: <b>"+(Number(raffle.prevent_repeat_winners??1)===1?"مرة واحدة كحد أقصى":"يمكنه الفوز بأكثر من مرة")+"</b>\nالبداية: <code>"+esc(raffle.starts_at||"—")+"</code>\nالنهاية: <code>"+esc(raffle.ends_at||"—")+"</code>\nالقناة: <code>"+esc(raffle.channel_id||"—")+"</code>\nالحالة: <b>"+esc(raffle.status)+"</b>\n\n🎁 <b>الجوائز</b>\n";
  if(!prizes.length) text+="لم تُضف جوائز بعد.\n";
  for(const p of prizes) text+="• "+esc(p.prize_rank)+". "+esc(p.title)+" — "+fmt(p.winner_count)+" فائز\n";
  const rows=[];
  if(raffle.status==="published"&&raffle.mode==="admin_selected"&&raffle.ends_at&&Date.parse(raffle.ends_at)<=Date.now()){
    const existing=await database(env).prepare("SELECT id FROM raffle_draws WHERE raffle_id=? AND status='finalized' LIMIT 1").bind(raffleId).first();
    if(!existing) rows.push([{text:"🧑‍⚖️ تحديد الفائزين إدارياً",callback_data:"adm_raffle_manual_start_"+raffleId,style:"success"}]);
  }
  if(raffle.status==="published"&&raffle.mode==="random"&&raffle.ends_at&&Date.parse(raffle.ends_at)<=Date.now()){
    const existing=await database(env).prepare("SELECT id FROM raffle_draws WHERE raffle_id=? AND status='finalized' LIMIT 1").bind(raffleId).first();
    if(!existing) rows.push([{text:"🎲 تنفيذ السحب العشوائي",callback_data:"adm_raffle_draw_start_"+raffleId,style:"success"}]);
  }
  if(raffle.status==="drawn"||raffle.status==="archived"){
    const notificationStats=await database(env).prepare("SELECT SUM(CASE WHEN notification_status='sent' THEN 1 ELSE 0 END) AS sent,SUM(CASE WHEN notification_status IN ('pending','failed') THEN 1 ELSE 0 END) AS remaining FROM raffle_winners WHERE raffle_id=?").bind(raffleId).first();
    text+="\n📨 إشعارات الفائزين: <b>"+fmt(notificationStats?.sent||0)+" مرسلة</b> | <b>"+fmt(notificationStats?.remaining||0)+" متبقية</b>\n";
    if(Number(notificationStats?.remaining||0)>0) rows.push([{text:"📨 إرسال/إعادة محاولة إشعارات الفائزين",callback_data:"adm_raffle_notify_"+raffleId}]);
    const winners=await database(env).prepare("SELECT w.telegram_id,w.prize_rank,t.ticket_number,p.title AS prize_title FROM raffle_winners w LEFT JOIN raffle_tickets t ON t.id=w.ticket_id LEFT JOIN raffle_prizes p ON p.id=w.prize_id WHERE w.raffle_id=? ORDER BY w.prize_rank,w.id").bind(raffleId).all();
    text+="\n🏆 <b>نتيجة السحب المثبتة</b>\n";
    for(const w of winners.results||[]) text+="\n• الجائزة: <b>"+esc(w.prize_title||("رقم "+w.prize_rank))+"</b>\nالفائز: <code>"+esc(w.telegram_id)+"</code>\nالتذكرة: <code>"+esc(w.ticket_number||"—")+"</code>\n";
  }
  const finalizedDraw=await raffleHasFinalDraw(env,raffleId);
  if(raffle.status==="drawn"){
    const pending=await database(env).prepare("SELECT COUNT(*) AS n FROM raffle_winners w LEFT JOIN winner_prize_entitlements e ON e.winner_id=w.id WHERE w.raffle_id=? AND (e.id IS NULL OR e.status<>'delivered')").bind(raffleId).first();
    if(Number(pending?.n||0)===0)rows.push([{text:"📦 أرشفة المسابقة",callback_data:"adm_raffle_archive_"+raffleId}]);
    else text+="\\n📦 لا يمكن الأرشفة قبل حسم جميع الجوائز. المتبقي: <b>"+fmt(pending.n)+"</b>\\n";
  }
  if(raffle.status==="archived")rows.push([{text:"↩️ استعادة إلى المسابقات النشطة",callback_data:"adm_raffle_restore_"+raffleId}]);
  if((raffle.status==="draft"||raffle.status==="published")&&!finalizedDraw) {
    rows.push([{text:"🛠 تعديل بيانات المسابقة",callback_data:"adm_raffle_edit_menu_"+raffleId}]);
    rows.push([{text:"🎛 التحكم بعناصر الإعلان",callback_data:"adm_raffle_visibility_menu_"+raffleId}]);
    rows.push([{text:"🕒 تعديل نهاية البيع",callback_data:"adm_raffle_edit_ends_"+raffleId},...(raffle.status==="draft"?[{text:"🕒 تعديل بداية البيع",callback_data:"adm_raffle_edit_starts_"+raffleId}]:[])]);
    for(const p of prizes) rows.push([{text:"🎁 تعديل الجائزة #"+p.prize_rank+" — "+String(p.title||"").slice(0,24),callback_data:"adm_raffle_prize_edit_menu_"+p.id}]);
  }
  if(raffle.status==="draft") {
    rows.push([{text:"🖼️ صور المسابقة (اختياري)",callback_data:"adm_raffle_media_"+raffleId}]);
    rows.push([{text:"➕ إضافة جائزة",callback_data:"adm_raffle_prize_"+raffleId}]);
    rows.push([{text:"📝 تعديل نص الإعلان",callback_data:"adm_raffle_template_"+raffleId}]);
    rows.push([{text:(raffle.show_participant_count?"🙈 إخفاء":"👁 إظهار")+" عدد المشاركين",callback_data:"adm_raffle_visibility_participants_"+raffleId},{text:(raffle.show_tickets_sold?"🙈 إخفاء":"👁 إظهار")+" التذاكر المباعة",callback_data:"adm_raffle_visibility_tickets_"+raffleId}]);
    rows.push([{text:(raffle.show_multi_ticket_buyers?"🙈 إخفاء":"👁 إظهار")+" مشتري عدة تذاكر",callback_data:"adm_raffle_visibility_multi_"+raffleId},{text:(raffle.show_ticket_price?"🙈 إخفاء":"👁 إظهار")+" سعر التذكرة",callback_data:"adm_raffle_visibility_price_"+raffleId}]);
    rows.push([{text:(raffle.show_prizes?"🙈 إخفاء":"👁 إظهار")+" الجوائز",callback_data:"adm_raffle_visibility_prizes_"+raffleId}]);
    rows.push([{text:"👁 معاينة إعلان المسابقة",callback_data:"adm_raffle_preview_"+raffleId}]);
    if(raffle.announcement_status==="previewed") rows.push([{text:"📢 نشر الإعلان في القناة",callback_data:"adm_raffle_publish_"+raffleId,style:"success"}]);
  }
  rows.push([{text:"⬅️ قائمة المسابقات",callback_data:"adm_raffles"}]);
  return {text:safeHtmlSlice(text,3900),keyboard:{inline_keyboard:rows},raffle,prizes};
}
const RAFFLE_VIS_PREFIX="__SYRIA_CASH_ANNOUNCEMENT_V2__";
const RAFFLE_VIS_KEYS=["title","description","prizes","ticket_price","total_limit","per_user_limit","participants","tickets_sold","multi","selection","starts","ends","cta","footer"];
const RAFFLE_VIS_LABELS={title:"العنوان",description:"الوصف",prizes:"الجوائز",ticket_price:"سعر التذكرة",total_limit:"الحد الإجمالي للتذاكر",per_user_limit:"حد اللاعب",participants:"عدد المشاركين",tickets_sold:"التذاكر المباعة",multi:"مشترو عدة تذاكر",selection:"طريقة الاختيار",starts:"موعد البداية",ends:"موعد النهاية",cta:"زر فتح البوت",footer:"النص الإضافي"};
function raffleAnnouncementConfig(raffle){
 const raw=String(raffle.announcement_template||"");let saved=null,template=raw;
 if(raw.startsWith(RAFFLE_VIS_PREFIX)){try{saved=JSON.parse(raw.slice(RAFFLE_VIS_PREFIX.length));template=String(saved.template||"");}catch{saved=null;template="";}}
 const visibility={title:1,description:1,prizes:raffle.show_prizes===0?0:1,ticket_price:raffle.show_ticket_price===0?0:1,total_limit:1,per_user_limit:1,participants:raffle.show_participant_count===0?0:1,tickets_sold:raffle.show_tickets_sold===0?0:1,multi:raffle.show_multi_ticket_buyers===0?0:1,selection:1,starts:1,ends:1,cta:1,footer:1,...(saved?.visibility||{})};
 for(const k of RAFFLE_VIS_KEYS)visibility[k]=visibility[k]===0?0:1;
 return {template,visibility,footer:String(saved?.footer||"")};
}
function packRaffleAnnouncementConfig(c){return RAFFLE_VIS_PREFIX+JSON.stringify({template:String(c.template||""),visibility:c.visibility||{},footer:String(c.footer||"")});}
function raffleAnnouncementText(raffle, prizes) {
 const c=raffleAnnouncementConfig(raffle),on=k=>c.visibility[k]===1;
 const values={title:esc(raffle.title),description:esc(raffle.description||""),prizes:prizes.map((p,i)=>(i+1)+". "+esc(p.title)+" — "+p.winner_count+" فائز").join("\n"),ticket_price:fmt(raffle.ticket_price_points),total_limit:fmt(raffle.max_tickets_total),per_user_limit:fmt(raffle.max_tickets_per_user),participants:fmt(raffle.genuine_participant_count||0),tickets_sold:fmt(raffle.genuine_tickets_sold||0),multi_ticket_buyers:fmt(raffle.multi_ticket_buyer_count||0),selection_method:raffle.mode==="admin_selected"?"تحديد إداري معلن":"سحب عشوائي حقيقي",starts_at:esc(raffle.starts_at||"—"),ends_at:esc(raffle.ends_at||"—"),footer:esc(c.footer)};
 const lines=[on("title")?"🎟 <b>{title}</b>":"",on("description")?"{description}":"",on("prizes")?"🎁 <b>الجوائز</b>\n{prizes}":"",on("ticket_price")?"💳 سعر التذكرة: <b>{ticket_price} نقطة</b>":"",on("total_limit")?"🎫 الحد الإجمالي: <b>{total_limit}</b>":"",on("per_user_limit")?"👤 حد اللاعب: <b>{per_user_limit}</b>":"",on("participants")?"👥 المشاركون: <b>{participants}</b>":"",on("tickets_sold")?"🎟 التذاكر المباعة: <b>{tickets_sold}</b>":"",on("multi")?"👥 مشترو عدة تذاكر: <b>{multi_ticket_buyers}</b>":"",on("selection")?"آلية الاختيار: <b>{selection_method}</b>":"",on("starts")?"تبدأ المبيعات: {starts_at}":"",on("ends")?"تنتهي المبيعات: {ends_at}":"",on("footer")?"{footer}":""].filter(Boolean);
 const template=c.template?esc(c.template):lines.join("\n");
 const keys={title:"title",description:"description",prizes:"prizes",ticket_price:"ticket_price",total_limit:"total_limit",per_user_limit:"per_user_limit",participants:"participants",tickets_sold:"tickets_sold",multi_ticket_buyers:"multi",selection_method:"selection",starts_at:"starts",ends_at:"ends",footer:"footer"};
 const vals={title:"title",description:"description",prizes:"prizes",ticket_price:"ticket_price",total_limit:"total_limit",per_user_limit:"per_user_limit",participants:"participants",tickets_sold:"tickets_sold",multi_ticket_buyers:"multi_ticket_buyers",selection_method:"selection_method",starts_at:"starts_at",ends_at:"ends_at",footer:"footer"};
 return template.replace(/\{(title|description|prizes|ticket_price|total_limit|per_user_limit|participants|tickets_sold|multi_ticket_buyers|selection_method|starts_at|ends_at|footer)\}/g,(_,k)=>on(keys[k])?values[vals[k]]:"");
}

function rafflePickerKeyboard(draft={},stage="date") {
  if(stage==="hour"){const rows=[];for(let h=0;h<24;h+=6)rows.push(Array.from({length:6},(_,i)=>{const v=h+i;return {text:String(v).padStart(2,"0"),callback_data:"adm_rwf_hour_"+String(v).padStart(2,"0")};}));rows.push([{text:"⬅️ رجوع للتاريخ",callback_data:"adm_rwf_picker_date"},{text:"❌ إلغاء",callback_data:"adm_rwf_cancel"}]);return {inline_keyboard:rows};}
  if(stage==="minute")return {inline_keyboard:[[0,15,30,45].map(v=>({text:String(v).padStart(2,"0"),callback_data:"adm_rwf_minute_"+String(v).padStart(2,"0")})),[{text:"⬅️ رجوع للساعة",callback_data:"adm_rwf_picker_hour"},{text:"❌ إلغاء",callback_data:"adm_rwf_cancel"}]]};
  const month=draft._picker_month||new Intl.DateTimeFormat("en-CA",{timeZone:SYRIA_TZ,year:"numeric",month:"2-digit"}).format(new Date()).slice(0,7),[year,mon]=month.split("-").map(Number),first=new Date(Date.UTC(year,mon-1,1)),count=new Date(Date.UTC(year,mon,0)).getUTCDate(),offset=(first.getUTCDay()+6)%7;
  const rows=[[{text:"‹",callback_data:"adm_rwf_month_prev"},{text:year+" / "+String(mon).padStart(2,"0"),callback_data:"adm_rwf_month_today"},{text:"›",callback_data:"adm_rwf_month_next"}],["إث","ث","ر","خ","ج","س","أح"].map(v=>({text:v,callback_data:"adm_rwf_picker_noop"}))];let week=[];
  for(let i=0;i<offset;i++)week.push({text:"·",callback_data:"adm_rwf_picker_noop"});
  for(let day=1;day<=count;day++){const iso=year+"-"+String(mon).padStart(2,"0")+"-"+String(day).padStart(2,"0");week.push({text:String(day),callback_data:"adm_rwf_date_"+iso});if(week.length===7){rows.push(week);week=[];}}
  if(week.length){while(week.length<7)week.push({text:"·",callback_data:"adm_rwf_picker_noop"});rows.push(week);}rows.push([{text:"❌ إلغاء الإنشاء",callback_data:"adm_rwf_cancel"}]);return {inline_keyboard:rows};
}
function rafflePickerLocalIso(dateText,hour,minute) {
  const [y,m,d]=dateText.split("-").map(Number),wall=Date.UTC(y,m-1,d,Number(hour),Number(minute),0);
  const parts=new Intl.DateTimeFormat("en-GB",{timeZone:SYRIA_TZ,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).formatToParts(new Date(wall)),p=Object.fromEntries(parts.map(x=>[x.type,x.value])),represented=Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);
  return new Date(wall-(represented-wall)).toISOString();
}
function rafflePickerLabel(iso){return new Intl.DateTimeFormat("ar-SY",{timeZone:SYRIA_TZ,year:"numeric",month:"long",day:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(iso))+" (توقيت سوريا)";}
function parseRaffleManualDateTime(input){
  const value=normalizeDigits(String(input||"").trim()).replace(/ +/g," ").toUpperCase();
  let match=value.match(/^([0-9]{4})-([0-9]{2})-([0-9]{2}) ([0-9]{1,2}):([0-9]{2}) (AM|PM)$/);
  let ys,ms,ds,hs,mins,meridiem;
  if(match){[,ys,ms,ds,hs,mins,meridiem]=match;}
  else{
    match=value.match(/^([0-9]{1,2})-([0-9]{1,2})-([0-9]{4}) ([0-9]{1,2}):([0-9]{2}) (AM|PM)$/);
    if(match){let day,month;[,day,month,ys,hs,mins,meridiem]=match;ds=day.padStart(2,"0");ms=month.padStart(2,"0");}
    else{
      match=value.match(/^(AM|PM) ([0-9]{1,2}):([0-9]{2}) ([0-9]{1,2})-([0-9]{1,2})-([0-9]{4})$/);
      if(!match)return null;
      let day,month;[,meridiem,hs,mins,day,month,ys]=match;ds=day.padStart(2,"0");ms=month.padStart(2,"0");
    }
  }
  const y=Number(ys),m=Number(ms),day=Number(ds),hour12=Number(hs),minute=Number(mins);
  const check=new Date(Date.UTC(y,m-1,day));
  if(check.getUTCFullYear()!==y||check.getUTCMonth()!==m-1||check.getUTCDate()!==day||hour12<1||hour12>12||minute<0||minute>59)return null;
  const hour24=(hour12%12)+(meridiem==="PM"?12:0);
  return rafflePickerLocalIso(ys+"-"+ms+"-"+ds,hour24,minute);
}
function raffleWizardView(step,draft={}){
  const labels={title:"عنوان المسابقة",description:"وصف المسابقة",price:"سعر التذكرة بالنقاط",total:"الحد الإجمالي للتذاكر",per_user:"حد التذاكر لكل لاعب",starts:"موعد بداية البيع",ends:"موعد نهاية البيع",channel:"معرف قناة النشر",mode:"طريقة اختيار الفائز",prizes:"الجوائز",prize_rank:"ترتيب الجائزة",prize_title:"اسم الجائزة",prize_type:"نوع الجائزة",prize_description:"وصف الجائزة",prize_count:"عدد الفائزين بهذه الجائزة",review:"مراجعة المسابقة"};
  const prompts={
    title:"أدخل عنوان المسابقة فقط (حتى 120 حرفاً).",
    description:"أدخل وصف المسابقة فقط (حتى 800 حرف).",
    price:"أدخل سعر التذكرة بالنقاط كرقم صحيح موجب.",
    total:"أدخل الحد الإجمالي للتذاكر (من 1 إلى 1,000,000).",
    per_user:"أدخل الحد الأقصى للتذاكر لكل لاعب.",
    starts:"أدخل موعد بداية البيع بصيغة ISO مع المنطقة الزمنية، مثال: 2026-12-01T12:00:00Z.",
    ends:"أدخل موعد نهاية البيع بصيغة ISO مع المنطقة الزمنية، ويجب أن يكون بعد البداية.",
    channel:"أدخل معرف قناة النشر مثل @MyChannel أو المعرف الرقمي الذي يبدأ بـ -100.",
    prize_rank:"أدخل ترتيب الجائزة كرقم من 1 إلى 100.",
    prize_title:"أدخل اسم الجائزة فقط (حتى 120 حرفاً).",
    prize_type:"اختر نوع الجائزة من الأزرار أدناه.",
    prize_description:"أدخل وصف الجائزة فقط (حتى 500 حرف)، أو اضغط تخطي إذا لم يوجد وصف.",
    prize_count:"أدخل عدد الفائزين بهذه الجائزة (من 1 إلى 100)."
  };
  const valueMap={title:draft.title,description:draft.description,price:draft.price,total:draft.total,per_user:draft.per_user,starts:draft.starts_at,ends:draft.ends_at,channel:draft.channel,prize_rank:draft.current_prize?.rank,prize_title:draft.current_prize?.title,prize_type:draft.current_prize?.prize_type,prize_description:draft.current_prize?.description,prize_count:draft.current_prize?.winner_count};
  if(step==="starts"||step==="ends"){const stage=draft._picker_stage||"date",keyboard=rafflePickerKeyboard(draft,stage);if(stage==="date"){keyboard.inline_keyboard.splice(keyboard.inline_keyboard.length-1,0,[{text:"⌨️ إدخال التاريخ والوقت يدوياً",callback_data:"adm_rwf_manual_time"},{text:"⬅️ رجوع",callback_data:step==="starts"?"adm_rwf_back_per_user":"adm_rwf_back_starts"}]);}return {text:"🎟 <b>"+(step==="starts"?"موعد بداية البيع":"موعد نهاية البيع")+"</b>\n━━━━━━━━━━━━━━━━━━\n"+(stage==="date"?"اختر اليوم من التقويم أو أدخل الموعد يدوياً.":stage==="hour"?"التاريخ المحدد: <b>"+esc(draft._picker_date||"")+"</b>\nاختر الساعة.":"التاريخ: <b>"+esc(draft._picker_date||"")+"</b> — الساعة: <b>"+esc(draft._picker_hour||"")+"</b>\nاختر الدقائق.")+"\n\n🕒 جميع المواعيد بتوقيت سوريا (Asia/Damascus).",keyboard};}
  let text="🎟 <b>معالج إنشاء المسابقة — "+(labels[step]||"")+" </b>\n━━━━━━━━━━━━━━━━━━\n";
  if(step==="mode"){
    text+="اختر طريقة تحديد الفائز. سيظهر الاختيار بوضوح للمشاركين ولا يجوز وصف التحديد الإداري بأنه سحب عشوائي.";
  }else if(step==="prize_type"){
    text+="اختر نوع الجائزة. الأكواد الرقمية ستظهر في مخزون الأكواد بعد حفظ المسابقة كمسودة.";
  }else if(step==="prizes"){
    const prizes=draft.prizes||[];text+="تم إعداد <b>"+prizes.length+"</b> جائزة.\n";
    for(const p of prizes)text+="• الترتيب "+p.rank+": "+esc(p.title)+" — "+fmt(p.winner_count)+" فائز"+"\n";
    text+="\nأضف جائزة أخرى أو انتقل إلى المراجعة النهائية.";
  }else if(step==="review"){
    const prizes=draft.prizes||[];text+="<b>التفاصيل الأساسية</b>\nالعنوان: "+esc(draft.title)+"\nالوصف: "+esc(draft.description||"—")+"\nسعر التذكرة: "+fmt(draft.price)+" نقطة\nالحد الإجمالي: "+fmt(draft.total)+"\nحد اللاعب: "+fmt(draft.per_user)+"\nبداية البيع: <b>"+esc(rafflePickerLabel(draft.starts_at))+"</b>\nنهاية البيع: <b>"+esc(rafflePickerLabel(draft.ends_at))+"</b>\nالقناة: <code>"+esc(draft.channel)+"</code>\nطريقة الاختيار: <b>"+(draft.mode==="admin_selected"?"تحديد إداري معلن":"سحب عشوائي")+"</b>\n\n<b>الجوائز</b>\n";
    for(const p of prizes)text+="• "+p.rank+". "+esc(p.title)+" — "+(p.prize_type==="digital"?"🔐 رقمية":"🎁 مادية")+" — "+fmt(p.winner_count)+" فائز"+(p.description?" — "+esc(p.description):"")+"\n";
    text+="\nلن تُنشأ المسابقة إلا بعد التأكيد. ستبقى مسودة ولن تُنشر ولن تُفتح المبيعات.";
  }else{
    text+="<b>الخطوة "+({title:1,description:2,price:3,total:4,per_user:5,starts:6,ends:7,channel:8,mode:9,prizes:10,prize_rank:1,prize_title:2,prize_description:3,prize_count:4}[step]||"")+" </b>\n"+prompts[step];
    if(valueMap[step]!==undefined&&valueMap[step]!==null&&valueMap[step]!=="")text+="\nالقيمة المحفوظة: <b>"+esc(String(valueMap[step]))+"</b>";
  }
  const rows=[];
  if(step==="mode"){rows.push([{text:"🎲 سحب عشوائي",callback_data:"adm_rwf_mode_random"},{text:"👤 تحديد إداري معلن",callback_data:"adm_rwf_mode_admin"}]);rows.push([{text:"⬅️ رجوع",callback_data:"adm_rwf_back_channel"}]);}
  else if(step==="prize_type")rows.push([{text:"🔐 جائزة رقمية",callback_data:"adm_rwf_type_digital"},{text:"🎁 جائزة مادية",callback_data:"adm_rwf_type_physical"}]);
  else if(step==="prizes")rows.push([{text:"➕ إضافة جائزة",callback_data:"adm_rwf_add_prize"},{text:"✅ مراجعة المسابقة",callback_data:"adm_rwf_review"}]);
  else if(step==="review"){
    rows.push([{text:"✏️ العنوان",callback_data:"adm_rwf_edit_title"},{text:"✏️ الوصف",callback_data:"adm_rwf_edit_description"}]);
    rows.push([{text:"✏️ السعر",callback_data:"adm_rwf_edit_price"},{text:"✏️ الحد الإجمالي",callback_data:"adm_rwf_edit_total"}]);
    rows.push([{text:"✏️ حد اللاعب",callback_data:"adm_rwf_edit_per_user"},{text:"✏️ بداية البيع",callback_data:"adm_rwf_edit_starts"}]);
    rows.push([{text:"✏️ نهاية البيع",callback_data:"adm_rwf_edit_ends"},{text:"✏️ القناة",callback_data:"adm_rwf_edit_channel"}]);
    rows.push([{text:"✏️ طريقة الاختيار",callback_data:"adm_rwf_edit_mode"},{text:"✏️ الجوائز",callback_data:"adm_rwf_edit_prizes"}]);
    rows.push([{text:"✅ تأكيد إنشاء المسابقة كمسودة",callback_data:"adm_rwf_confirm"}]);
  }else{
    if(step==="description")rows.push([{text:"⏭️ بدون وصف",callback_data:"adm_rwf_skip_description"}]);
    if(step==="prize_description")rows.push([{text:"⏭️ تخطي الوصف",callback_data:"adm_rwf_skip_prize_description"}]);
    const prev={description:"title",price:"description",total:"price",per_user:"total",starts:"per_user",ends:"starts",channel:"ends",prize_rank:draft.raffle_id?null:"prizes",prize_title:"prize_rank",prize_type:"prize_title",prize_description:"prize_type",prize_count:"prize_description"}[step];
    if(prev)rows.push([{text:"⬅️ رجوع",callback_data:"adm_rwf_back_"+prev}]);
    if(valueMap[step]!==undefined&&valueMap[step]!==null&&valueMap[step]!=="")rows.push([{text:"➡️ الاحتفاظ بالقيمة الحالية",callback_data:"adm_rwf_keep_"+step}]);
  }
  if(step==="prizes")rows.push([{text:"⬅️ رجوع إلى طريقة الاختيار",callback_data:"adm_rwf_back_mode"}]);
  if(step==="prize_rank"&&draft.raffle_id)rows.push([{text:"⬅️ رجوع إلى المسابقة",callback_data:"adm_rwf_back_existing"}]);
  if(draft._return_to_review&&step!=="review")rows.push([{text:"↩️ العودة إلى المراجعة",callback_data:"adm_rwf_return_review"}]);
  if(step==="review")rows.push([{text:"⬅️ رجوع إلى الجوائز",callback_data:"adm_rwf_back_prizes"}]);
  rows.push([{text:"❌ إلغاء الإنشاء",callback_data:"adm_rwf_cancel"}]);
  return {text,keyboard:{inline_keyboard:rows}};
}

async function adminUserUiView(env) {
  const items=[
    ["ui_my_prizes_visible","🎁 جوائزي"],
    ["ui_points_wallet_visible","⭐ محفظة نقاطي"],
    ["ui_raffles_visible","🎟 المسابقات والتذاكر"]
  ];
  const rows=[];
  for(const [key,label] of items){
    const visible=(await setting(env,key,"1"))==="1";
    rows.push([{text:(visible?"✅ إظهار ":"🙈 إخفاء ")+label,callback_data:"adm_user_ui_toggle_"+key}]);
  }
  rows.push([{text:"⬅️ رجوع إلى إعدادات البوت",callback_data:"adm_section_settings"}]);
  return {text:"👁️‍🗨️ <b>التحكم بأقسام واجهة المستخدم</b>\\n━━━━━━━━━━━━━━━━━━\\nاختر القسم لتبديل ظهوره للمستخدمين.\\n\\nالإخفاء يؤثر على القائمة والأزرار المباشرة، ولا يحذف أي بيانات أو أرصدة أو تذاكر.",keyboard:{inline_keyboard:rows}};
}

async function adminSectionKeyboard(env, section) {
  const maint = await setting(env, "maintenance_mode", "0") === "1";
  const showMenu = await setting(env, "show_menu", "1") === "1";
  const adEnabled = await setting(env, "ad_enabled", "0") === "1";
  const fSub = await setting(env, "force_sub_enabled", "0") === "1";
  const fluctOn = await setting(env, "fluct_alert_enabled", "1") === "1";
  const sections = {
    reports: [
      [{ text: "📊 الإحصائيات", callback_data: "adm_stats" }, { text: "🧾 السجلات", callback_data: "adm_logs" }]
    ],
    raffles: [
      [{ text: "🎟 إدارة المسابقات", callback_data: "adm_raffles" }]
    ],
    points: [
      [{ text: "⭐ أرصدة النقاط والتعديلات", callback_data: "adm_points_home" }],
      [{ text: "💳 إعدادات شحن النقاط", callback_data: "adm_points_topup_config" }, { text: "📥 طلبات شحن النقاط", callback_data: "adm_points_topups" }],
      [{ text: "💸 إعدادات استبدال النقاط", callback_data: "adm_points_redemption_config" }, { text: "📤 طلبات الاستبدال", callback_data: "adm_points_redemptions" }]
    ],
    users: [
      [{ text: "👤 إدارة المستخدمين (حظر/إزالة)", callback_data: "adm_users" }, { text: "📣 إذاعة رسالة", callback_data: "adm_broadcast" }]
    ],
    sham: [
      [{ text: "💸 طلبات تصريف شام كاش", callback_data: "adm_sham_reqs" }],
      [{ text: "⚙️ إعدادات الصرافة", callback_data: "adm_sham_config" }, { text: "🔗 رابط شام كاش", callback_data: "adm_sham_link" }]
    ],
    rates: [
      [{ text: "📡 تحديث الأسعار", callback_data: "adm_sync" }],
      [{ text: "⚙️ الوضع التلقائي", callback_data: "adm_auto" }, { text: "✋ الوضع اليدوي", callback_data: "adm_manual" }],
      [{ text: "💱 تعديل سعر عملة", callback_data: "adm_setrate" }, { text: "🥇 تعديل سعر الذهب", callback_data: "adm_setgold" }],
      [{ text: "⚡ نسبة التقلب والنشر", callback_data: "adm_fluct_cfg" }, { text: fluctOn ? "📉 إيقاف نشر التقلبات" : "📈 تفعيل نشر التقلبات", callback_data: "adm_fluct_toggle" }]
    ],
    ads: [
      [{ text: adEnabled ? "🔕 إيقاف الإعلان الممول" : "📢 تفعيل الإعلان الممول", callback_data: "adm_ad_toggle" }],
      [{ text: "📝 نص تحفيز المعلنين", callback_data: "adm_ad_edit" }, { text: "⏱ مدد وأسعار الإعلان", callback_data: "adm_ad_plans" }],
      [{ text: "📥 طلبات الإعلان الممول", callback_data: "adm_ad_reqs" }, { text: "📈 سجلات وإحصائيات الإعلانات", callback_data: "adm_ad_stats" }],
      [{ text: "🗑 حذف الإعلانات", callback_data: "adm_ad_delete_menu" }]
    ],
    bots: [
      [{ text: "📂 إدارة بوتاتي", callback_data: "adm_my_bots" }, { text: "🤖 نص صناعة البوتات", callback_data: "adm_bot_dev" }]
    ],
    support: [
      [{ text: "🎯 متابعة التنبيهات", callback_data: "adm_alerts" }, { text: "🗑 إدارة التنبيهات", callback_data: "adm_alerts_manage" }],
      [{ text: "📨 رسائل الدعم", callback_data: "adm_support" }],
      [{ text: "❓ إدارة الأسئلة الشائعة", callback_data: "adm_faq" }, { text: "📞 تعديل التواصل والدعم", callback_data: "adm_contact" }]
    ],
    settings: [
      [{ text: fSub ? "🔓 إيقاف الاشتراك الإجباري" : "🔒 تفعيل الاشتراك الإجباري", callback_data: "adm_fsub_toggle" }, { text: "📢 قناة الاشتراك الإجباري", callback_data: "adm_fsub_edit" }],
      [{ text: maint ? "🟢 إيقاف الصيانة" : "🔴 تشغيل الصيانة", callback_data: "adm_maint_toggle" }, { text: "✏️ رسالة الصيانة", callback_data: "adm_maint_msg" }],
      [{ text: showMenu ? "🙈 إخفاء قائمة المستخدم" : "👁 إظهار قائمة المستخدم", callback_data: "adm_menu_toggle" }, { text: "🎛 تفعيل/تعطيل الأزرار", callback_data: "adm_features" }],
      [{ text: "👁️‍🗨️ إظهار وإخفاء أقسام المستخدم", callback_data: "adm_user_ui" }],
    ],
    data: [
      [{ text: "🔴 تصفير شامل", callback_data: "adm_reset_db_confirm" }],
      [{ text: "🧾 تصفير سجلات العمليات", callback_data: "adm_data_confirm_logs" }, { text: "💱 تصفير عمليات التصريف", callback_data: "adm_data_confirm_sham" }],
      [{ text: "📢 تصفير الإعلانات", callback_data: "adm_data_confirm_ads" }, { text: "👥 تصفير المستخدمين", callback_data: "adm_data_confirm_users" }],
      [{ text: "🔔 تصفير التنبيهات", callback_data: "adm_data_confirm_alerts" }, { text: "💬 تصفير الدعم", callback_data: "adm_data_confirm_support" }],
      [{ text: "📣 تصفير مهام الإذاعة", callback_data: "adm_data_confirm_broadcast" }, { text: "📈 تصفير أسعار السوق", callback_data: "adm_data_confirm_market" }],
      [{ text: "🧹 تصفير بيانات الإيصالات المؤقتة", callback_data: "adm_data_confirm_receipts" }],
      [{ text: "🎟️ تصفير المسابقات", callback_data: "adm_data_confirm_raffles" }]
    ]
  };
  const rows = sections[section];
  if (!rows) return null;
  return { inline_keyboard: [...rows, [{ text: "⬅️ رجوع إلى لوحة الإدارة", callback_data: "adm_panel" }]] };
}

async function setState(env, id, state, data = {}) {
  const stateTtl = String(state).startsWith("ad_") ? 2 * 60 * 60 * 1000 : STATE_TTL_MS;
  const payload = { ...data, _exp: Date.now() + stateTtl };
  await database(env).prepare(`
    INSERT INTO user_states(telegram_id,state,data,updated_at)
    VALUES(?,?,?,?)
    ON CONFLICT(telegram_id) DO UPDATE SET
      state=excluded.state,
      data=excluded.data,
      updated_at=excluded.updated_at
  `).bind(String(id), state, JSON.stringify(payload), now()).run();
}

async function getState(env, id) {
  const r = await database(env).prepare("SELECT state,data FROM user_states WHERE telegram_id=?").bind(String(id)).first();
  if (!r) return null;
  let parsed = {};
  try { parsed = JSON.parse(r.data || "{}"); }
  catch { parsed = {}; }

  if (parsed._exp && Number(parsed._exp) < Date.now()) {
    await clearState(env, id);
    return null;
  }
  const { _exp, ...cleanData } = parsed;
  return { state: r.state, data: cleanData };
}

async function clearState(env, id) {
  await database(env).prepare("DELETE FROM user_states WHERE telegram_id=?").bind(String(id)).run();
}

async function upsertUser(env, u) {
  const ts = now();
  await database(env).prepare(`
    INSERT INTO users(telegram_id,username,first_name,created_at,last_seen)
    VALUES(?,?,?,?,?)
    ON CONFLICT(telegram_id) DO UPDATE SET
      username=excluded.username,
      first_name=excluded.first_name,
      last_seen=CASE
        WHEN users.last_seen IS NULL
          OR julianday(excluded.last_seen) >= julianday(users.last_seen) + (5.0 / 1440.0)
        THEN excluded.last_seen
        ELSE users.last_seen
      END
    WHERE users.username IS NOT excluded.username
      OR users.first_name IS NOT excluded.first_name
      OR users.last_seen IS NULL
      OR julianday(excluded.last_seen) >= julianday(users.last_seen) + (5.0 / 1440.0)
  `).bind(String(u.id), u.username || "", u.first_name || "", ts, ts).run();
}

async function userLang(env, id) {
  const r = await database(env).prepare("SELECT language FROM users WHERE telegram_id=?").bind(String(id)).first();
  return r?.language || "ar";
}

async function isAdmin(env, id, chatType = "private") {
  if (chatType && chatType !== "private") return false;
  const rawAdmins = String(env.ADMIN_ID || "").trim();
  const userId = String(id || "").trim();
  if (!rawAdmins || !/^\d+$/.test(userId)) return false;
  const allowedIds = rawAdmins.split(",").map(s => s.trim()).filter(Boolean);
  return allowedIds.some(aid => timingSafeEqualStr(aid, userId));
}

async function api(path) {
  const r = await fetch(API + path, {
    headers: {
      accept: "application/json",
      "user-agent": `SyriaCash/${VERSION}`
    },
    signal: AbortSignal.timeout(20000)
  });

  const body = await r.json().catch(() => null);
  if (!r.ok) throw Error(`API HTTP ${r.status}`);
  if (!body || typeof body !== "object") throw Error("Invalid API response");
  return body;
}

function arrAt(obj, keys) {
  if (Array.isArray(obj)) return obj;
  if (!obj || typeof obj !== "object") return [];

  for (const k of keys) {
    if (Array.isArray(obj[k])) return obj[k];
  }

  if (obj.data && typeof obj.data === "object") {
    const a = arrAt(obj.data, keys);
    if (a.length) return a;
  }

  if (obj.result && typeof obj.result === "object") {
    return arrAt(obj.result, keys);
  }

  return [];
}

function currencyRecord(x) {
  const code = String(x.currency || x.code || x.symbol || x.currencyCode || "").trim().toUpperCase();
  const buy = num(x.buy ?? x.buyPrice ?? x.buy_price);
  const sell = num(x.sell ?? x.sellPrice ?? x.sell_price);
  return /^[A-Z]{3,5}$/.test(code) && buy && sell ? { code, buy, sell } : null;
}

function goldRecords(root) {
  return arrAt(root, ["data", "gold", "prices", "items", "karats"]);
}

function karatOf(x) {
  const s = String(x.type ?? x.karat ?? x.carat ?? "").trim().toUpperCase();
  const m = s.match(/(?:^|\b)(14|18|21|22|24)K?(?:\b|$)/);
  return m ? Number(m[1]) : null;
}

function parseGold(root, usdSyp) {
  const map = new Map();

  for (const x of goldRecords(root)) {
    const k = karatOf(x);
    const unit = String(x.unit || "gram").trim().toLowerCase();
    const p = num(x.priceUSD ?? x.priceUsd ?? x.price_usd);

    if (!k || !p || !["gram", "g", "غرام", "جرام"].includes(unit)) continue;

    map.set(k, {
      karat: k,
      usd: p,
      syp: p * usdSyp,
      change: Number.isFinite(Number(x.change24h)) ? Number(x.change24h) : null
    });
  }

  const o = root?.ounce || root?.data?.ounce || root?.result?.ounce || null;
  const op = num(o?.priceUSD ?? o?.priceUsd ?? o?.price_usd);

  return {
    rows: [...map.values()].sort((a, b) => b.karat - a.karat),
    ounce: op ? {
      usd: op,
      change: Number.isFinite(Number(o.change24h)) ? Number(o.change24h) : null
    } : null
  };
}

async function syncAdDigestChannel(env) {
  const { ch } = await getChannelTarget(env);
  if (!ch) return;

  const currentIso = now();
  const activeRows = await database(env).prepare(`
    SELECT * FROM ad_requests
    WHERE status='approved' AND (expires_at IS NULL OR expires_at > ?)
    ORDER BY id DESC
  `).bind(currentIso).all();

  const ads = (activeRows.results || []).filter(a => {
    if (!a.expires_at) return true;
    const expMs = Date.parse(a.expires_at);
    return !Number.isFinite(expMs) || expMs > Date.now();
  });

  let digestMsgId = String(await setting(env, "ad_digest_msg_id", "") || "").trim();

  if (!ads.length) {
    if (digestMsgId) {
      await tg(env, "deleteMessage", { chat_id: ch, message_id: Number(digestMsgId) }).catch(() => {});
      await putSetting(env, "ad_digest_msg_id", "");
    }
    return;
  }

  const header = "📣 <b>النشرة الإعلانية المجمّعة | Syria Cash</b>\n━━━━━━━━━━━━━━━━━━\n\n";
  const footer = `━━━━━━━━━━━━━━━━━━\n🕒 آخر تحديث: ${esc(fmtSyriaTime())}`;
  const maxBodyLen = 3950 - header.length - footer.length;

  let body = "";
  let includedCount = 0;

  for (let idx = 0; idx < ads.length; idx++) {
    const a = ads[idx];
    const cleanSnippet = String(a.ad_text || "").replace(/\s+/g, " ").trim().slice(0, 90);
    const safePostUrl = safeHttpUrl(a.post_url) || safeHttpUrl(a.ad_url);
    let itemText = `${idx + 1}. <b>${esc(cleanSnippet)}${cleanSnippet.length >= 90 ? "..." : ""}</b>\n`;
    if (safePostUrl) {
      itemText += `🔗 <a href="${esc(safePostUrl)}">عرض تفاصيل الإعلان</a> | `;
    }
    itemText += `⏳ ينتهي: ${esc(fmtSyriaTime(a.expires_at))}\n\n`;

    if (body.length + itemText.length > maxBodyLen) {
      const remaining = ads.length - includedCount;
      body += `<i>➕ وهناك ${remaining} إعلان/إعلانات نشطة أخرى ضمن النشرة.</i>\n\n`;
      break;
    }
    body += itemText;
    includedCount++;
  }

  const fullText = safeHtmlSlice(header + body + footer, 4050);

  const bot = await botLink(env);
  const kb = {
    inline_keyboard: [[{ text: "📣 اطلب إعلانك الممول هنا", url: bot }]]
  };

  if (digestMsgId) {
    try {
      await tg(env, "editMessageText", {
        chat_id: ch,
        message_id: Number(digestMsgId),
        text: fullText,
        parse_mode: "HTML",
        disable_web_page_preview: true,
        reply_markup: kb
      });
      return;
    } catch {
      await tg(env, "deleteMessage", { chat_id: ch, message_id: Number(digestMsgId) }).catch(() => {});
    }
  }

  try {
    const sent = await tg(env, "sendMessage", {
      chat_id: ch,
      text: fullText,
      parse_mode: "HTML",
      disable_web_page_preview: true,
      reply_markup: kb
    });
    if (sent?.message_id) {
      await putSetting(env, "ad_digest_msg_id", String(sent.message_id));
    }
  } catch (e) {
    console.error("digest post error:", e.message);
  }
}

async function refreshActiveAdSetting(env, forceEnableIfActive = false) {
  const manualToggleOff = !forceEnableIfActive && (await setting(env, "ad_enabled", "0")) === "0";

  const stillActive = await database(env).prepare(`
    SELECT * FROM ad_requests
    WHERE status='approved' AND (expires_at IS NULL OR expires_at > ?)
    ORDER BY id DESC LIMIT 1
  `).bind(now()).first();

  if (stillActive) {
    await putSetting(env, "ad_enabled", manualToggleOff ? "0" : "1");
    await putSetting(env, "ad_text", stillActive.ad_text);
    await putSetting(env, "ad_url", stillActive.post_url || stillActive.ad_url || "");
    await putSetting(env, "ad_expires_at", stillActive.expires_at || "");
  } else {
    await putSetting(env, "ad_enabled", "0");
    await putSetting(env, "ad_text", "");
    await putSetting(env, "ad_url", "");
    await putSetting(env, "ad_expires_at", "");
  }
}

async function deleteAdChannelMessages(env, ch, row) {
  if (!ch || !row) return;
  const ids = [];
  if (row.channel_msg_id) ids.push(Number(row.channel_msg_id));
  try {
    const extra = JSON.parse(row.extra_msg_ids_json || "[]");
    if (Array.isArray(extra)) {
      for (const mid of extra) {
        if (Number.isInteger(Number(mid)) && Number(mid) > 0) ids.push(Number(mid));
      }
    }
  } catch {}
  for (const mid of [...new Set(ids)]) {
    await tg(env, "deleteMessage", { chat_id: ch, message_id: mid }).catch(() => {});
  }
}

async function expireSponsoredAdIfNeeded(env) {
  const expiredRows = await database(env).prepare(`
    SELECT id, telegram_id, duration_label, ad_text, channel_msg_id, extra_msg_ids_json FROM ad_requests
    WHERE status='approved' AND expires_at IS NOT NULL AND expires_at <= ?
  `).bind(now()).all();

  const expiredList = expiredRows.results || [];
  if (!expiredList.length) return false;

  const { ch } = await getChannelTarget(env);
  for (const r of expiredList) {
    await database(env).prepare("UPDATE ad_requests SET status='expired' WHERE id=?").bind(r.id).run();
    await deleteAdChannelMessages(env, ch, r);
    await log(env, "ad_auto_expired", `id=${r.id}`);
    if (r.telegram_id) {
      const snippet = String(r.ad_text || "").replace(/\s+/g, " ").trim().slice(0, 70);
      try {
        await send(
          env,
          r.telegram_id,
          `⌛ <b>انتهت مدة عرض إعلانك الممول #${r.id}</b>\nالمدة: <b>${esc(r.duration_label)}</b>\nالنص: ${esc(snippet)}${snippet.length >= 70 ? "..." : ""}\n\nيمكنك طلب إعلان جديد في أي وقت من قسم «الإعلانات».`,
          actionBar("ar", { back: "hub_ads", cancel: false, includeHome: true })
        );
      } catch {}
    }
  }

  await refreshActiveAdSetting(env, false);
  await syncAdDigestChannel(env);
  return true;
}

async function deleteAdRequestCompletely(env, adId) {
  const row = await database(env).prepare("SELECT * FROM ad_requests WHERE id=?").bind(adId).first();
  if (!row) return false;

  const { ch } = await getChannelTarget(env);
  await deleteAdChannelMessages(env, ch, row);

  await database(env).batch([
    database(env).prepare("DELETE FROM broadcast_jobs WHERE ad_request_id=?").bind(adId),
    database(env).prepare("DELETE FROM ad_requests WHERE id=?").bind(adId)
  ]);

  await refreshActiveAdSetting(env, false);
  await syncAdDigestChannel(env);
  await log(env, "ad_delete", `id=${adId};status=${row.status}`);
  return true;
}

function normalizeCurrencyUnit(rawUnit) {
  const u = String(rawUnit || "").trim().toLowerCase();
  if (!u) return "USD";
  if (u.includes("$") || u.includes("usd") || u.includes("دولار")) return "USD";
  if (u.includes("€") || u.includes("eur") || u.includes("يورو")) return "EUR";
  if (u.includes("₺") || u.includes("try") || u.includes("تركي")) return "TRY";
  if (u.includes("sar") || u.includes("سعودي")) return "SAR";
  if (u.includes("kwd") || u.includes("كويتي")) return "KWD";
  if (u.includes("aed") || u.includes("إماراتي")) return "AED";
  if (u.includes("ل.س") || u.includes("syp") || u.includes("ليرة") || u.includes("سوري")) return "SYP";
  const token = u.split(/[\s/+|-]+/)[0].replace(/[^a-zA-Z0-9$€₺]/g, "").toUpperCase();
  return token || "USD";
}

function parsePriceAmount(priceText) {
  const raw = String(priceText || "").trim();
  if (!raw) return { amount: null, unit: "" };
  const normalized = raw
    .replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
    .replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d))
    .replace(/٬/g, ",")
    .replace(/٫/g, ".");
  const match = normalized.match(/([0-9][0-9,]*(?:\.[0-9]+)?)/);
  if (!match) return { amount: null, unit: "" };
  const amount = Number(match[1].replace(/,/g, ""));
  if (!Number.isFinite(amount) || amount <= 0) return { amount: null, unit: "" };
  const rawUnit = normalized
    .replace(/([0-9][0-9,]*(?:\.[0-9]+)?)/g, " ")
    .replace(/[\s]+/g, " ")
    .trim();
  const unit = normalizeCurrencyUnit(rawUnit);
  return { amount, unit };
}

function resolveAdFinancials(row) {
  const storedAmt = Number(row?.price_amount);
  const storedCur = String(row?.price_currency || "").trim();
  if (Number.isFinite(storedAmt) && storedAmt > 0 && storedCur) {
    return { amount: storedAmt, unit: normalizeCurrencyUnit(storedCur) };
  }
  return parsePriceAmount(row?.price_text);
}

async function getAdRevenueAndStats(env, period="all") {
  await expireSponsoredAdIfNeeded(env);

  const allRows = await database(env).prepare("SELECT * FROM ad_requests WHERE 1=1"+adminPeriodSql(period,"created_at")+" ORDER BY id DESC").all();
  const list = allRows.results || [];

  let totalCount = list.length;
  let pendingCount = 0;
  let approvedCount = 0;
  let activeCount = 0;
  let expiredCount = 0;
  let rejectedCount = 0;

  const revenueByUnit = new Map();
  const countByPlan = new Map();

  for (const r of list) {
    const st = String(r.status || "");
    if (st === "pending") pendingCount++;
    else if (st === "rejected") rejectedCount++;
    else if (st === "expired") expiredCount++;
    else if (st === "approved") {
      approvedCount++;
      if (!r.expires_at || Date.parse(r.expires_at) > Date.now()) {
        activeCount++;
      } else {
        expiredCount++;
      }
    }

    const planKey = `${r.duration_label || "باقة"} (${r.price_text || "—"})`;
    countByPlan.set(planKey, (countByPlan.get(planKey) || 0) + 1);

    if (st === "approved" || st === "expired") {
      const { amount, unit } = resolveAdFinancials(r);
      if (amount !== null && amount > 0 && unit) {
        revenueByUnit.set(unit, (revenueByUnit.get(unit) || 0) + amount);
      }
    }
  }

  return {
    totalCount,
    pendingCount,
    approvedCount,
    activeCount,
    expiredCount,
    rejectedCount,
    revenueByUnit,
    countByPlan,
    recentAds: list.slice(0, 12)
  };
}

async function publishApprovedAdEverywhere(env, reqRow) {
  const { ch, slug } = await getChannelTarget(env);
  const hours = Number(reqRow.duration_hours || 24);
  const startIso = now();
  const expiresIso = new Date(Date.now() + hours * 3600 * 1000).toISOString();
  const fin = resolveAdFinancials(reqRow);

  let cardText = `📣 <b>إعلان ممول | Syria Cash</b>
━━━━━━━━━━━━━━━━━━
${esc(reqRow.ad_text)}`;
  if (reqRow.phone) cardText += `\n📞 <b>للتواصل:</b> <code>${esc(reqRow.phone)}</code>`;
  if (reqRow.latitude !== null && reqRow.latitude !== undefined && reqRow.longitude !== null && reqRow.longitude !== undefined) {
    const lat = Number(reqRow.latitude);
    const lon = Number(reqRow.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      cardText += `\n📍 <b>الموقع:</b> <a href="https://maps.google.com/?q=${lat},${lon}">عرض على الخريطة</a>`;
    }
  }
  cardText += `\n⏳ <b>مدة العرض:</b> ${esc(reqRow.duration_label)} (ينتهي: ${esc(fmtSyriaTime(expiresIso))})`;

  let photos = [];
  try {
    const parsed = JSON.parse(reqRow.photos_json || "[]");
    if (Array.isArray(parsed)) photos = parsed.filter(Boolean).slice(0, 5);
  } catch {}

  const primaryPhoto = photos.length > 0 ? String(photos[0]) : "";
  const extraPhotos = photos.length > 1 ? photos.slice(1) : [];

  let channelMsgId = null;
  const extraMsgIds = [];
  let postUrl = "";
  let channelPublished = false;
  let channelError = "";

  const safeAdUrl = safeHttpUrl(reqRow.ad_url);
  const adButtons = [];
  if (safeAdUrl) {
    adButtons.push([{ text: "🔗 زيارة رابط الإعلان", url: safeAdUrl }]);
  }
  const bot = await botLink(env);
  adButtons.push([{ text: "📣 اطلب إعلانك الممول عبر البوت", url: bot }]);

  if (ch) {
    try {
      if (primaryPhoto) {
        const pRes = await sendPhotoMsg(env, ch, primaryPhoto, cardText, { inline_keyboard: adButtons });
        channelMsgId = pRes?.message_id || null;
        channelPublished = true;
        for (let i = 0; i < extraPhotos.length; i++) {
          const extraRes = await tg(env, "sendPhoto", {
            chat_id: ch,
            photo: extraPhotos[i],
            reply_to_message_id: channelMsgId || undefined
          }).catch(() => null);
          if (extraRes?.message_id) extraMsgIds.push(extraRes.message_id);
        }
      } else {
        const mRes = await send(env, ch, cardText, { inline_keyboard: adButtons });
        channelMsgId = mRes?.message_id || null;
        channelPublished = true;
      }
      if (channelMsgId && slug) {
        postUrl = buildChannelPostUrl(slug, channelMsgId);
      }
    } catch (e) {
      channelError = e.message || "channel error";
      console.error("publish ad to channel error:", e.message);
      await log(env, "ad_channel_fail", `id=${reqRow.id};err=${e.message}`);
    }
  } else {
    channelError = "لم يتم تحديد قناة";
  }

  if (!channelPublished) {
    await database(env).prepare(`
      UPDATE ad_requests SET status='needs_review', starts_at=?, post_url=? WHERE id=? AND status='processing'
    `).bind(startIso, channelError || 'فشل النشر في القناة', reqRow.id).run();
    await log(env, "ad_approval_needs_review", `id=${reqRow.id};reason=channel_publish_failed;err=${String(channelError).slice(0, 250)}`);
    return { expiresIso: null, postUrl: "", jobId: null, queuedTargets: 0, channelPublished: false, channelError, needsReview: true };
  }

  const approvalUpdate = await database(env).prepare(`
    UPDATE ad_requests
    SET status='approved', price_amount=?, price_currency=?, starts_at=?, expires_at=?, channel_msg_id=?, extra_msg_ids_json=?, post_url=?
    WHERE id=? AND status='processing'
  `).bind(fin.amount, fin.unit, startIso, expiresIso, channelMsgId, JSON.stringify(extraMsgIds), postUrl, reqRow.id).run();
  if (!approvalUpdate.meta?.changes) {
    await log(env, "ad_approval_needs_review", `id=${reqRow.id};reason=state_changed_after_channel_publish;post=${postUrl || "unknown"}`).catch(() => {});
    return { expiresIso: null, postUrl, jobId: null, queuedTargets: 0, channelPublished: true, channelError: "تم النشر في القناة لكن تعذر تثبيت حالة الطلب في قاعدة البيانات", needsReview: true };
  }

  const publishWarnings = [];
  try { await refreshActiveAdSetting(env, true); }
  catch (e) {
    publishWarnings.push("active_ad_refresh_failed");
    await log(env, "ad_publish_warning", `id=${reqRow.id};step=refresh_active_ad;err=${String(e?.message || e).slice(0, 200)}`).catch(() => {});
  }
  try { await syncAdDigestChannel(env); }
  catch (e) {
    publishWarnings.push("ad_digest_sync_failed");
    await log(env, "ad_publish_warning", `id=${reqRow.id};step=sync_digest;err=${String(e?.message || e).slice(0, 200)}`).catch(() => {});
  }

  const userButtons = [];
  const safePostUrl = safeHttpUrl(postUrl);
  if (safePostUrl) userButtons.push([{ text: "📢 مشاهدة الإعلان في القناة", url: safePostUrl }]);
  if (safeAdUrl) userButtons.push([{ text: "🔗 فتح رابط الإعلان", url: safeAdUrl }]);

  let queued = { jobId: null, totalTargets: 0 };
  try {
    queued = await enqueueBroadcastJob(env, {
      kind: "sponsored_ad",
      adRequestId: reqRow.id,
      messageHtml: cardText,
      photoFileId: primaryPhoto,
      extraPhotos,
      keyboard: userButtons.length ? { inline_keyboard: userButtons } : null
    });
  } catch (e) {
    publishWarnings.push("broadcast_queue_failed");
    await log(env, "ad_publish_warning", `id=${reqRow.id};step=queue_broadcast;err=${String(e?.message || e).slice(0, 250)}`).catch(() => {});
  }

  await log(
    env,
    "ad_approve_publish",
    `id=${reqRow.id};channel=${channelPublished};post=${postUrl || "none"};broadcast_job=${queued.jobId || "none"};targets=${queued.totalTargets};warnings=${publishWarnings.join(",") || "none"};photo=${primaryPhoto ? "yes" : "no"};extra=${extraPhotos.length}`
  );
  return {
    expiresIso,
    postUrl,
    jobId: queued.jobId,
    queuedTargets: queued.totalTargets,
    channelPublished,
    channelError,
    warnings: publishWarnings
  };
}

async function checkAndPostRateFluctuations(env, prevRatesMap, newMarketList) {
  const enabled = (await setting(env, "fluct_alert_enabled", "1")) === "1";
  if (!enabled) return;

  const minPct = Math.max(0.1, Number(await setting(env, "fluct_min_pct", "1.0")) || 1.0);
  const cooldownMin = Math.max(5, Number(await setting(env, "fluct_cooldown_min", "30")) || 30);

  const lastPost = String(await setting(env, "last_fluct_post", "") || "").trim();
  if (lastPost) {
    const elapsedMin = (Date.now() - Date.parse(lastPost)) / 60000;
    if (Number.isFinite(elapsedMin) && elapsedMin < cooldownMin) return;
  }

  const moves = [];
  for (const cur of newMarketList) {
    const prev = prevRatesMap.get(cur.code);
    if (!prev || Number(prev.sell) <= 0) continue;
    const oldSell = Number(prev.sell);
    const newSell = Number(cur.sell);
    const pct = ((newSell - oldSell) / oldSell) * 100;
    if (Math.abs(pct) >= minPct) {
      const n = CURRENCIES[cur.code] || [cur.code, cur.code, "💱"];
      moves.push({
        code: cur.code,
        name: n[0],
        emoji: n[2],
        oldSell,
        newSell,
        buy: cur.buy,
        pct
      });
    }
  }

  if (!moves.length) return;

  const { ch } = await getChannelTarget(env);
  if (!ch) return;

  let msg = `⚡ <b>تنبيه تقلب أسعار الصرف في سوريا</b>
━━━━━━━━━━━━━━━━━━\n`;

  for (const m of moves) {
    const up = m.pct > 0;
    const arrow = up ? "📈 ⬆️" : "📉 ⬇️";
    const sign = up ? "+" : "";
    msg += `${m.emoji} <b>${esc(m.name)} (${m.code})</b> ${arrow} (<b>${sign}${fmt(m.pct, 2)}%</b>)
• السابق (مبيع): <code>${fmt(m.oldSell)}</code> ل.س
• الجديد (مبيع): <b>${fmt(m.newSell)}</b> ل.س | شراء: <b>${fmt(m.buy)}</b> ل.س\n\n`;
  }

  msg += `━━━━━━━━━━━━━━━━━━
🕒 التوقيت: ${esc(fmtSyriaTime())}`;

  const bot = await botLink(env);
  try {
    await tg(env, "sendMessage", {
      chat_id: ch,
      text: safeHtmlSlice(msg, 4050),
      parse_mode: "HTML",
      disable_web_page_preview: true,
      reply_markup: {
        inline_keyboard: [[{ text: "🧮 احسب التحويل في البوت", url: bot }]]
      }
    });
    await putSetting(env, "last_fluct_post", now());
    await log(env, "rate_fluctuation_post", moves.map(x => `${x.code}:${x.pct.toFixed(2)}%`).join(","));
  } catch (e) {
    console.error("fluctuation channel post failed:", e.message);
  }
}

async function sync(env, force = false) {
  await expireSponsoredAdIfNeeded(env);

  if (await setting(env, "price_mode", "auto") === "manual" && !force) {
    await checkAlerts(env);
    return { ok: true, skipped: true, currencies: 0, gold: 0 };
  }

  const last = await setting(env, "last_sync");
  if (!force && last && Date.now() - Date.parse(last) < SYNC_MINUTES * 60000) {
    await checkAlerts(env);
    return { ok: true, skipped: true, currencies: 0, gold: 0 };
  }

  const oldRows = await database(env).prepare("SELECT currency_code, buy, sell FROM exchange_rates").all();
  const prevMap = new Map();
  for (const r of oldRows.results || []) {
    prevMap.set(r.currency_code, { buy: Number(r.buy), sell: Number(r.sell) });
  }

  const [rates, goldRaw] = await Promise.all([
    api("/rates/latest?lang=ar"),
    api("/gold/latest?lang=ar")
  ]);

  const market = arrAt(rates, ["marketRates", "market_rates", "rates", "currencies"])
    .map(currencyRecord)
    .filter(Boolean);

  if (!market.length) throw Error("لم تصل أسعار سوق صالحة");

  const usd = market.find(x => x.code === "USD");
  if (!usd) throw Error("سعر الدولار غير موجود");

  const central = arrAt(rates, ["cbsRates", "cbs_rates", "centralBankRates", "central_bank_rates"])
    .map(currencyRecord)
    .find(x => x?.code === "USD");

  const parsed = parseGold(goldRaw, usd.sell);
  if (!parsed.rows.length) {
    throw Error("تعذر التعرف على بيانات الذهب. لم يتم اعتماد التحديث.");
  }

  const stamp = now();
  const statements = [];

  for (const x of market) {
    const n = CURRENCIES[x.code] || [x.code, x.code, "💱"];
    statements.push(database(env).prepare(`
      INSERT INTO exchange_rates(
        currency_code,name_ar,name_en,buy,sell,source,updated_at
      ) VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(currency_code) DO UPDATE SET
        name_ar=excluded.name_ar,
        name_en=excluded.name_en,
        buy=excluded.buy,
        sell=excluded.sell,
        source='API',
        updated_at=excluded.updated_at
    `).bind(x.code, n[0], n[1], x.buy, x.sell, "API", stamp));
  }

  for (const x of parsed.rows) {
    statements.push(database(env).prepare(`
      INSERT INTO gold_prices(
        karat,price_syp,price_usd,change_24h,updated_at
      ) VALUES(?,?,?,?,?)
      ON CONFLICT(karat) DO UPDATE SET
        price_syp=excluded.price_syp,
        price_usd=excluded.price_usd,
        change_24h=excluded.change_24h,
        updated_at=excluded.updated_at
    `).bind(x.karat, x.syp, x.usd, x.change, stamp));
  }

  if (parsed.ounce) {
    statements.push(database(env).prepare(`
      INSERT INTO gold_ounce(id,price_usd,change_24h,updated_at)
      VALUES(1,?,?,?)
      ON CONFLICT(id) DO UPDATE SET
        price_usd=excluded.price_usd,
        change_24h=excluded.change_24h,
        updated_at=excluded.updated_at
    `).bind(parsed.ounce.usd, parsed.ounce.change, stamp));
  }

  if (central) {
    statements.push(database(env).prepare(`
      INSERT INTO settings(key,value,updated_at)
      VALUES('central_usd_mid',?,?)
      ON CONFLICT(key) DO UPDATE SET
        value=excluded.value,updated_at=excluded.updated_at
    `).bind(String((central.buy + central.sell) / 2), stamp));
  }

  statements.push(database(env).prepare(`
    INSERT INTO settings(key,value,updated_at)
    VALUES('last_sync',?,?)
    ON CONFLICT(key) DO UPDATE SET
      value=excluded.value,updated_at=excluded.updated_at
  `).bind(stamp, stamp));

  statements.push(database(env).prepare(`
    INSERT INTO settings(key,value,updated_at)
    VALUES('last_error','',?)
    ON CONFLICT(key) DO UPDATE SET
      value='',updated_at=excluded.updated_at
  `).bind(stamp));

  await database(env).batch(statements);
  SETTINGS_CACHE.clear();
  await log(env, "sync", `currencies=${market.length};gold=${parsed.rows.length}`);

  await checkAndPostRateFluctuations(env, prevMap, market);
  await checkAlerts(env);

  return {
    ok: true,
    currencies: market.length,
    gold: parsed.rows.length,
    updated_at: stamp
  };
}

async function syncSafe(env, force = false) {
  try { return await sync(env, force); }
  catch (e) {
    console.error("sync failed", e);
    try { await putSetting(env, "last_error", e.message); } catch {}
    try { await checkAlerts(env); } catch {}
    return { ok: false, error: e.message };
  }
}

async function getRate(env, code) {
  return database(env).prepare("SELECT * FROM exchange_rates WHERE currency_code=?").bind(code).first();
}

async function ratesText(env, lang = "ar", all = false) {
  const mode = await setting(env, "price_mode", "auto");
  const last = await setting(env, "last_sync");
  if (mode === "auto" && (!last || Date.now() - Date.parse(last) >= SYNC_MINUTES * 60000)) {
    await syncSafe(env, false);
  }

  const rows = await database(env).prepare("SELECT * FROM exchange_rates ORDER BY currency_code").all();
  if (!rows.results?.length) {
    return lang === "en" ? "No saved rates yet." : "لا توجد أسعار محفوظة حالياً.";
  }

  const list = rows.results;
  const en = lang === "en";
  let out = en
    ? "🇸🇾 <b>Syria Cash | Exchange rates</b>\n━━━━━━━━━━━━━━━━━━\n"
    : "🇸🇾 <b>Syria Cash | نشرة أسعار الصرف</b>\n━━━━━━━━━━━━━━━━━━\n";

  if (!all) {
    const usd = list.find(x => x.currency_code === "USD");
    if (usd) {
      out += en
        ? `🇺🇸 <b>US Dollar (USD)</b>\n🟢 Sell: <b>${fmt(usd.sell)}</b> SYP\n🔴 Buy: <b>${fmt(usd.buy)}</b> SYP\n\n`
        : `🇺🇸 <b>الدولار الأمريكي (USD)</b>\n🟢 مبيع: <b>${fmt(usd.sell)}</b> ل.س\n🔴 شراء: <b>${fmt(usd.buy)}</b> ل.س\n\n`;
    }

    const central = num(await setting(env, "central_usd_mid"));
    if (central) {
      out += en
        ? `🏛 Central Bank Approx: <b>${fmt(central)}</b> SYP\n\n`
        : `🏛 السعر الرسمي التقريبي: <b>${fmt(central)}</b> ل.س\n\n`;
    }

    for (const code of MAIN_CODES.filter(x => x !== "USD")) {
      const r = list.find(x => x.currency_code === code);
      if (!r) continue;
      const n = CURRENCIES[code];
      out += en
        ? `${n[2]} <b>${n[1]} (${code})</b>\n🟢 Sell: <b>${fmt(r.sell)}</b> SYP\n🔴 Buy: <b>${fmt(r.buy)}</b> SYP\n\n`
        : `${n[2]} <b>${n[0]} (${code})</b>\n🟢 مبيع: <b>${fmt(r.sell)}</b> ل.س\n🔴 شراء: <b>${fmt(r.buy)}</b> ل.س\n\n`;
    }

    out += en
      ? "💡 More currencies are available under «Bots & Services → More currencies».\n"
      : "💡 بقية العملات متاحة من زر «البوتات والخدمات ← باقي العملات».\n";
  } else {
    for (const r of list) {
      const n = CURRENCIES[r.currency_code] || [r.name_ar, r.name_en, "💱"];
      out += en
        ? `${n[2]} <b>${esc(n[1])} (${r.currency_code})</b>\n🟢 Sell: <b>${fmt(r.sell)}</b> SYP\n🔴 Buy: <b>${fmt(r.buy)}</b> SYP\n\n`
        : `${n[2]} <b>${esc(n[0])} (${r.currency_code})</b>\n🟢 مبيع: <b>${fmt(r.sell)}</b> ل.س\n🔴 شراء: <b>${fmt(r.buy)}</b> ل.س\n\n`;
    }
  }

  const latestRateTs = list.reduce((acc, r) => (r.updated_at && r.updated_at > acc ? r.updated_at : acc), list[0].updated_at);
  out += `━━━━━━━━━━━━━━━━━━\n🕒 ${en ? "Last update" : "آخر تحديث"}: ${esc(fmtSyriaTime(latestRateTs))}`;
  out += await bulletinLinks(env);
  return safeHtmlSlice(out, 4050);
}

async function goldText(env, lang = "ar") {
  const mode = await setting(env, "price_mode", "auto");
  const last = await setting(env, "last_sync");
  if (mode === "auto" && (!last || Date.now() - Date.parse(last) >= SYNC_MINUTES * 60000)) {
    await syncSafe(env, false);
  }

  const rows = await database(env).prepare("SELECT * FROM gold_prices ORDER BY karat DESC").all();
  const ounce = await database(env).prepare("SELECT * FROM gold_ounce WHERE id=1").first();

  if (!rows.results?.length) {
    return lang === "en" ? "No gold prices available." : "لا توجد أسعار ذهب محفوظة حالياً.";
  }

  const en = lang === "en";
  let out = en
    ? "🥇 <b>Syria Cash | Gold Prices</b>\n━━━━━━━━━━━━━━━━━━\n"
    : "🥇 <b>Syria Cash | أسعار الذهب</b>\n━━━━━━━━━━━━━━━━━━\n";

  for (const x of rows.results) {
    out += en
      ? `▪️ <b>${x.karat}K Gold</b>\n💵 ${fmt(x.price_usd)} USD\n🇸🇾 <b>${fmt(x.price_syp)} SYP</b>\n${x.change_24h === null ? "" : `📊 Change: ${fmt(x.change_24h)}%\n`}\n`
      : `▪️ <b>عيار ${x.karat}</b>\n💵 ${fmt(x.price_usd)} USD\n🇸🇾 <b>${fmt(x.price_syp)} ل.س</b>\n${x.change_24h === null ? "" : `📊 التغير: ${fmt(x.change_24h)}%\n`}\n`;
  }

  if (ounce) {
    out += `━━━━━━━━━━━━━━━━━━\n⚖️ ${en ? "Gold Ounce" : "أونصة الذهب"}: <b>${fmt(ounce.price_usd)} USD</b>\n`;
  }

  const latestGoldTs = rows.results.reduce((acc, r) => (r.updated_at && r.updated_at > acc ? r.updated_at : acc), rows.results[0].updated_at);
  out += `━━━━━━━━━━━━━━━━━━\n🕒 ${en ? "Last update" : "آخر تحديث"}: ${esc(fmtSyriaTime(latestGoldTs))}`;
  out += await bulletinLinks(env);
  return safeHtmlSlice(out, 4050);
}

function alertDirectionKeyboard(code, lang = "ar") {
  const en = lang === "en";
  const bar = actionBar(lang, { back: "alert", cancel: true, includeHome: true });
  return {
    inline_keyboard: [
      [
        { text: en ? "📈 Above price" : "📈 أعلى من السعر", callback_data: `alrd_above_${code}` },
        { text: en ? "📉 Below price" : "📉 أقل من السعر", callback_data: `alrd_below_${code}` }
      ],
      ...bar.inline_keyboard
    ]
  };
}

function alertTargetKeyboard(code, dir, sellPrice, lang = "ar") {
  const en = lang === "en";
  const mult = dir === "above" ? 1 : -1;
  const pcts = [1, 2, 5];
  const quickButtons = [];

  for (const p of pcts) {
    const val = Number((sellPrice * (1 + (mult * p / 100))).toFixed(2));
    const sign = dir === "above" ? "+" : "-";
    quickButtons.push({
      text: `${sign}${p}% (${fmt(val)})`,
      callback_data: `alrp_${code}_${dir}_${val}`
    });
  }

  const rows = [];
  for (let i = 0; i < quickButtons.length; i += 2) {
    rows.push(quickButtons.slice(i, i + 2));
  }
  rows.push([{
    text: en ? "✍️ Custom target price" : "✍️ إدخال سعر مستهدف مخصص",
    callback_data: `alrcust_${code}_${dir}`
  }]);

  const bar = actionBar(lang, { back: `alrc_${code}`, cancel: true, includeHome: true });
  rows.push(...bar.inline_keyboard);
  return { inline_keyboard: rows };
}

async function createAlertSafe(env, userId, code, targetPrice, direction) {
  const price = num(targetPrice);
  if (!price || !CURRENCIES[code] || !["above", "below"].includes(direction)) {
    return { ok: false, reason: "invalid" };
  }

  const existing = await database(env).prepare(`
    SELECT id FROM price_alerts
    WHERE telegram_id=? AND currency_code=? AND direction=?
      AND ABS(target_price - ?) < 0.0001 AND active=1
    LIMIT 1
  `).bind(String(userId), code, direction, price).first();

  if (existing) {
    return { ok: false, reason: "duplicate", id: existing.id };
  }

  const res = await database(env).prepare(`
    INSERT INTO price_alerts(
      telegram_id,currency_code,target_price,direction,active
    ) VALUES(?,?,?,?,1)
  `).bind(String(userId), code, price, direction).run();

  return { ok: true, id: res.meta?.last_row_id, price };
}

async function userAlertsView(env, userId, lang = "ar") {
  const rows = await database(env).prepare(`
    SELECT * FROM price_alerts
    WHERE telegram_id=? AND active=1
    ORDER BY id DESC
  `).bind(String(userId)).all();

  const list = rows.results || [];
  const en = lang === "en";

  if (!list.length) {
    const bar = actionBar(lang, { back: "hub_alerts", cancel: false, includeHome: true });
    return {
      text: en ? "🔔 You have no active price alerts." : "🔔 لا توجد لديك تنبيهات أسعار نشطة حالياً.",
      keyboard: {
        inline_keyboard: [
          [{ text: en ? "🎯 Create alert" : "🎯 إنشاء تنبيه", callback_data: "alert" }],
          ...bar.inline_keyboard
        ]
      }
    };
  }

  let text = en
    ? "🔔 <b>Your Price Alerts</b>\n━━━━━━━━━━━━━━━━━━\n"
    : "🔔 <b>تنبيهات الأسعار الخاصة بك</b>\n━━━━━━━━━━━━━━━━━━\n";

  const kbRows = [];
  for (const a of list) {
    const dirLabel = a.direction === "above"
      ? (en ? "Above or equal" : "أعلى أو يساوي")
      : (en ? "Below or equal" : "أقل أو يساوي");
    text += `#${a.id} | <b>${esc(a.currency_code)}</b> | ${dirLabel}: <b>${fmt(a.target_price)}</b> ${en ? "SYP" : "ل.س"} | ${Number(a.paused)===1 ? (en ? "Paused" : "متوقف مؤقتاً") : (en ? "Active" : "نشط")}\n`;
    kbRows.push([
      { text: Number(a.paused)===1 ? (en ? `▶️ Resume #${a.id}` : `▶️ استئناف #${a.id}`) : (en ? `⏸ Pause #${a.id}` : `⏸ إيقاف مؤقت #${a.id}`), callback_data: `${Number(a.paused)===1 ? "resume_alert" : "pause_alert"}_${a.id}` },
      { text: en ? `🗑 Delete #${a.id}` : `🗑 حذف #${a.id}`, callback_data: `del_alert_${a.id}` }
    ]);
  }

  kbRows.push([{ text: en ? "🎯 New alert" : "🎯 إنشاء تنبيه جديد", callback_data: "alert" }]);
  const bar = actionBar(lang, { back: "hub_alerts", cancel: false, includeHome: true });
  kbRows.push(...bar.inline_keyboard);

  return { text: safeHtmlSlice(text, 3900), keyboard: { inline_keyboard: kbRows } };
}

async function userAdsView(env, userId, lang = "ar") {
  await expireSponsoredAdIfNeeded(env);

  const rows = await database(env).prepare(`
    SELECT * FROM ad_requests
    WHERE telegram_id=?
    ORDER BY id DESC LIMIT 15
  `).bind(String(userId)).all();

  const list = rows.results || [];
  const en = lang === "en";

  const bar = actionBar(lang, { back: "hub_ads", cancel: false, includeHome: true });
  const kbRows = [
    [{ text: en ? "🛒 Order new ad" : "🛒 طلب إعلان ممول جديد", callback_data: "sponsored_ad" }],
    ...bar.inline_keyboard
  ];

  if (!list.length) {
    return {
      text: en
        ? "📋 <b>My Ads</b>\n\nYou have not submitted any ad requests yet."
        : "📋 <b>إعلاناتي</b>\n\nلم تقم بإرسال أي طلبات إعلان ممول بعد.",
      keyboard: { inline_keyboard: kbRows }
    };
  }

  let out = en
    ? "📋 <b>My Ads</b>\n━━━━━━━━━━━━━━━━━━\n\n"
    : "📋 <b>إعلاناتي وحالة طلباتها</b>\n━━━━━━━━━━━━━━━━━━\n\n";

  for (const x of list) {
    let stLabel = en ? "⏳ Awaiting review" : "⏳ بانتظار المراجعة";
    if (x.status === "pending_payment") stLabel = en ? "💳 Awaiting payment" : "💳 بانتظار الدفع";
    else if (x.status === "payment_review") stLabel = en ? "🔎 Payment verification" : "🔎 التحقق من الدفع";
    else if (x.status === "payment_rejected") stLabel = en ? "⚠️ Payment proof rejected" : "⚠️ إثبات الدفع مرفوض";
    else if (x.status === "needs_review") stLabel = en ? "⚠️ Needs review" : "⚠️ يحتاج مراجعة";
    else if (x.status === "processing") stLabel = en ? "⚙️ Processing" : "⚙️ قيد التنفيذ";
    if (x.status === "approved") {
      const isAct = !x.expires_at || Date.parse(x.expires_at) > Date.now();
      stLabel = isAct ? (en ? "🟢 Active" : "🟢 منشور ونشط") : (en ? "⌛ Expired" : "⌛ منتهي الصلاحية");
    } else if (x.status === "expired") {
      stLabel = en ? "⌛ Expired" : "⌛ منتهي الصلاحية";
    } else if (x.status === "rejected") {
      stLabel = en ? "❌ Rejected" : "❌ مرفوض";
    }

    const snippet = String(x.ad_text || "").replace(/\s+/g, " ").trim().slice(0, 80);
    out += `#${x.id} | <b>${stLabel}</b>\n`;
    out += `⏱ ${en ? "Plan" : "الباقة"}: <b>${esc(x.duration_label)}</b> — ${en ? "Price" : "السعر"}: <b>${esc(x.price_text)}</b>\n`;
    out += `📝 ${esc(snippet)}${snippet.length >= 80 ? "..." : ""}\n`;
    if (x.expires_at) {
      out += `⏳ ${en ? "Expires" : "الانتهاء"}: ${esc(fmtSyriaTime(x.expires_at))}\n`;
    }
    const safePost = safeHttpUrl(x.post_url);
    if (safePost) {
      out += `🔗 <a href="${esc(safePost)}">${en ? "View channel post" : "رابط المنشور في القناة"}</a>\n`;
    }
    out += "\n";
  }

  return { text: safeHtmlSlice(out, 3900), keyboard: { inline_keyboard: kbRows } };
}

async function showHome(env, chat, lang, messageId = null) {
  await clearState(env, chat);
  const text = lang === "en"
    ? "🇸🇾 <b>Welcome to Syria Cash</b>\nExchange rates, gold prices and useful financial tools.\n\nChoose a service:"
    : "🇸🇾 <b>أهلاً بك في Syria Cash</b>\nمنصتك لمتابعة أسعار العملات والذهب والخدمات المالية في سوريا.\n\nاختر الخدمة التي تريدها:";
  const kb = await menu(env, lang);
  if (messageId) return edit(env, chat, messageId, text, kb);
  return send(env, chat, text, kb);
}

async function currencyResult(env, chat, id, from, to, amount, lang, messageId = null) {
  const en = lang === "en";
  if (from === to) {
    await clearState(env, id);
    const kb = actionBar(lang, { back: "calc", retry: "calc", cancel: false, includeHome: true });
    const msg = en ? "Please choose two different currencies." : "اختر عملتين مختلفتين لإتمام التحويل.";
    return messageId ? edit(env, chat, messageId, msg, kb) : send(env, chat, msg, kb);
  }

  let result, detail;

  if (from === "SYP") {
    const r = await getRate(env, to);
    if (!r) throw Error(en ? `Rate for ${to} is unavailable` : `سعر ${to} غير متوفر`);
    result = amount / Number(r.sell);
    detail = en ? `Sell rate: ${fmt(r.sell)} SYP per 1 ${to}` : `سعر المبيع ${fmt(r.sell)} ل.س لكل 1 ${to}`;
  } else if (to === "SYP") {
    const r = await getRate(env, from);
    if (!r) throw Error(en ? `Rate for ${from} is unavailable` : `سعر ${from} غير متوفر`);
    result = amount * Number(r.buy);
    detail = en ? `Buy rate: ${fmt(r.buy)} SYP per 1 ${from}` : `سعر الشراء ${fmt(r.buy)} ل.س لكل 1 ${from}`;
  } else {
    const a = await getRate(env, from);
    const b = await getRate(env, to);
    if (!a || !b) throw Error(en ? "Could not find rate for one of the currencies" : "تعذر العثور على سعر إحدى العملتين");
    result = amount * Number(a.buy) / Number(b.sell);
    detail = en ? "Calculated using Buy and Sell rates" : "تم احتساب التحويل وفق سعري الشراء والمبيع";
  }

  await clearState(env, id);

  const out = en
    ? `🧮 <b>Currency Conversion Result</b>
━━━━━━━━━━━━━━━━━━
From: <b>${from}</b>
To: <b>${to}</b>
Amount: <b>${fmt(amount, 6)} ${from}</b>

💱 <b>Result: ${fmt(result, 6)} ${to}</b>

📌 ${esc(detail)}
<i>Indicative rate only, excludes fees.</i>`
    : `🧮 <b>نتيجة تحويل العملات</b>
━━━━━━━━━━━━━━━━━━
من: <b>${from}</b>
إلى: <b>${to}</b>
المبلغ: <b>${fmt(amount, 6)} ${from}</b>

💱 <b>الناتج: ${fmt(result, 6)} ${to}</b>

📌 ${esc(detail)}
<i>النتيجة تقديرية ولا تشمل أي عمولات إضافية.</i>`;

  const kb = actionBar(lang, { back: "calc", retry: "calc", cancel: false, includeHome: true });
  return messageId ? edit(env, chat, messageId, out, kb) : send(env, chat, out, kb);
}

async function finishGoldCalc(env, chat, id, karat, lang, messageId = null) {
  const st = await getState(env, id);
  if (!st || st.state !== "gold_karat") return;
  const en = lang === "en";

  const row = await database(env).prepare("SELECT price_syp,price_usd FROM gold_prices WHERE karat=?").bind(karat).first();

  if (!row) {
    const kb = actionBar(lang, { back: "goldcalc", retry: "goldcalc", cancel: false, includeHome: true });
    const msg = en ? "Price for this karat is unavailable." : "سعر هذا العيار غير متوفر حالياً.";
    return messageId ? edit(env, chat, messageId, msg, kb) : send(env, chat, msg, kb);
  }

  const weight = Number(st.data.weight);
  await clearState(env, id);

  const out = en
    ? `⚖️ <b>Gold Calculator Result</b>
━━━━━━━━━━━━━━━━━━
Weight: <b>${fmt(weight, 3)} g</b>
Karat: <b>${karat}K</b>
Gram price: <b>${fmt(row.price_usd)} USD</b>

💵 Value in USD: <b>${fmt(weight * row.price_usd)} USD</b>
🇸🇾 Value in SYP: <b>${fmt(weight * row.price_syp)} SYP</b>

<i>Excludes craftsmanship fees.</i>`
    : `⚖️ <b>نتيجة حاسبة الذهب</b>
━━━━━━━━━━━━━━━━━━
الوزن: <b>${fmt(weight, 3)} غرام</b>
العيار: <b>${karat}</b>
سعر الغرام: <b>${fmt(row.price_usd)} USD</b>

💵 القيمة بالدولار: <b>${fmt(weight * row.price_usd)} USD</b>
🇸🇾 القيمة بالليرة: <b>${fmt(weight * row.price_syp)} ل.س</b>

<i>لا تشمل النتيجة أجور الصياغة أو المصنعية.</i>`;

  const kb = actionBar(lang, { back: "goldcalc", retry: "goldcalc", cancel: false, includeHome: true });
  return messageId ? edit(env, chat, messageId, out, kb) : send(env, chat, out, kb);
}

async function checkAlerts(env) {
  const alertsRes = await database(env).prepare("SELECT * FROM price_alerts WHERE active=1 AND paused=0").all();
  const list = alertsRes.results || [];
  if (!list.length) return;

  const ratesRes = await database(env).prepare("SELECT currency_code, sell FROM exchange_rates").all();
  const rateMap = new Map();
  for (const r of ratesRes.results || []) {
    rateMap.set(r.currency_code, Number(r.sell));
  }

  const uniqueUserIds = [...new Set(list.map(a => String(a.telegram_id)).filter(Boolean))];
  const userMeta = new Map();
  for (let i = 0; i < uniqueUserIds.length; i += 50) {
    const chunk = uniqueUserIds.slice(i, i + 50);
    const placeholders = chunk.map(() => "?").join(",");
    const uRes = await database(env).prepare(
      `SELECT telegram_id, language, is_banned FROM users WHERE telegram_id IN (${placeholders})`
    ).bind(...chunk).all();
    for (const u of uRes.results || []) {
      userMeta.set(String(u.telegram_id), { lang: u.language || "ar", banned: Number(u.is_banned) === 1 });
    }
  }

  for (const a of list) {
    const uInfo = userMeta.get(String(a.telegram_id));
    if (uInfo?.banned) continue;
    const en = uInfo?.lang === "en";

    const current = rateMap.get(a.currency_code);
    if (!Number.isFinite(current) || current <= 0) continue;

    const target = Number(a.target_price);
    const reached = a.direction === "above" ? current >= target : current <= target;
    if (!reached) continue;

    const changed = await database(env).prepare(`
      UPDATE price_alerts
      SET active=0,triggered_at=?
      WHERE id=? AND active=1
    `).bind(now(), a.id).run();

    if (!changed.meta?.changes) continue;

    const msg = en
      ? `🎯 <b>Price Alert Triggered!</b>\n\nCurrency: <b>${esc(a.currency_code)}</b>\nCurrent Sell Price: <b>${fmt(current)}</b> SYP\nTarget Price: <b>${fmt(target)}</b> SYP\n🕒 Time: ${esc(fmtSyriaTime())}\n\nThis alert has been deactivated automatically.`
      : `🎯 <b>وصل السعر إلى هدفك!</b>\n\nالعملة: <b>${esc(a.currency_code)}</b>\nالسعر الحالي (مبيع): <b>${fmt(current)}</b> ل.س\nالسعر المستهدف: <b>${fmt(target)}</b> ل.س\n🕒 التوقيت: ${esc(fmtSyriaTime())}\n\nتم إيقاف هذا التنبيه تلقائياً لضمان عدم تكرار الإرسال.`;

    try {
      await send(env, a.telegram_id, msg, actionBar(en ? "en" : "ar", { back: "home", cancel: false, includeHome: true }));
    } catch (e) {
      console.error("alert notification failed", a.id, e);
      try {
        await database(env).prepare(`
          UPDATE price_alerts
          SET active=1,triggered_at=NULL
          WHERE id=? AND active=0
        `).bind(a.id).run();
      } catch {}
    }
  }
}

async function faqText(env, lang) {
  const rows = await database(env).prepare("SELECT * FROM faq WHERE active=1 ORDER BY id").all();
  if (!rows.results?.length) {
    return lang === "en" ? "No FAQ available." : "لا توجد أسئلة شائعة حالياً.";
  }

  let out = lang === "en" ? "❓ <b>Frequently Asked Questions</b>\n\n" : "❓ <b>الأسئلة الشائعة</b>\n\n";
  for (const x of rows.results) {
    out += `<b>${esc(lang === "en" ? (x.question_en || x.question_ar) : x.question_ar)}</b>\n`;
    out += `${esc(lang === "en" ? (x.answer_en || x.answer_ar) : x.answer_ar)}\n\n`;
  }
  return safeHtmlSlice(out, 4050);
}

async function contactText(env) {
  return `📞 <b>التواصل مع الإدارة</b>\n\n${esc(await setting(env, "contact_text", "لم يتم تحديد معلومات التواصل بعد."))}`;
}

async function sponsoredAdView(env, lang = "ar") {
  await expireSponsoredAdIfNeeded(env);

  const promoText = String(await setting(env, "ad_promo_text", "") || "").trim();
  const en = lang === "en";

  const plansRes = await database(env).prepare("SELECT * FROM ad_plans WHERE active=1 ORDER BY duration_hours ASC, id ASC").all();
  const plans = plansRes.results || [];

  const kbRows = [];
  if (plans.length) {
    for (let i = 0; i < plans.length; i += 2) {
      kbRows.push(plans.slice(i, i + 2).map(p => ({
        text: `🛒 ${p.label} — ${p.price_text}`,
        callback_data: `adreq_plan_${p.id}`
      })));
    }
  }

  kbRows.push([{ text: en ? "📋 My ads" : "📋 إعلاناتي", callback_data: "my_ads" }]);
  const bar = actionBar(lang, { back: "hub_ads", cancel: false, includeHome: true });
  kbRows.push(...bar.inline_keyboard);

  let body = promoText
    ? `${esc(promoText)}\n\n`
    : (en ? "📣 <b>Sponsored Ads</b>\n\n" : "📣 <b>الإعلان الممول</b>\n\n");

  body += plans.length
    ? (en ? "👇 Choose a duration plan below:" : "👇 اختر مدة وسعر الباقة المناسبة لبدء طلب إعلانك:")
    : (en ? "⚠️ No ad plans configured yet." : "⚠️ لم يتم إضافة مدد وأسعار للإعلان الممول بعد.");

  return { text: safeHtmlSlice(body, 4050), keyboard: { inline_keyboard: kbRows } };
}

async function finalizeAdRequest(env, chat, id, data, lang) {
  const photos = Array.isArray(data.photos) ? data.photos.filter(Boolean).slice(0, 5) : [];
  const safeUrl = safeHttpUrl(data.ad_url);
  const priceText = String(data.price_text || "");
  const fin = parsePriceAmount(priceText);

  const ins = await database(env).prepare(`
    INSERT INTO ad_requests(
      telegram_id,plan_id,duration_label,duration_hours,price_text,price_amount,price_currency,ad_text,ad_url,phone,latitude,longitude,photos_json,status
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,'pending_payment')
  `).bind(
    String(id),
    data.plan_id || null,
    String(data.duration_label || ""),
    Number(data.duration_hours || 24),
    priceText,
    fin.amount,
    fin.unit,
    String(data.ad_text || ""),
    safeUrl,
    String(data.phone || ""),
    data.latitude ?? null,
    data.longitude ?? null,
    JSON.stringify(photos)
  ).run();

  const reqId = ins.meta?.last_row_id;
  await setState(env, id, "ad_payment_tx", { ad_request_id: reqId, price_text: priceText, duration_label: data.duration_label });
  await activity(env, id, "ad_request_created", `id=${reqId};plan=${data.duration_label};status=pending_payment`);
  const shamLink = String(await setting(env, "sham_cash_link", "") || "").trim();
  await send(env, chat,
    `💳 <b>دفع رسوم الإعلان #${reqId}</b>\n\nالباقة: <b>${esc(data.duration_label)}</b>\nالمبلغ المطلوب: <b>${esc(priceText)}</b>\nطريقة الدفع: <b>شام كاش</b>\n${shamLink ? `حساب شام كاش:\n<code>${esc(shamLink)}</code>\n` : "⚠️ لم تضبط الإدارة حساب شام كاش بعد. تواصل مع الإدارة قبل التحويل.\n"}\nبعد التحويل أرسل <b>رقم العملية</b> هنا. لن يصل إعلانك إلى مراجعة المحتوى قبل تأكيد الدفع من الإدارة.`,
    actionBar(lang, { back: "hub_ads", cancel: true, includeHome: true })
  );
  return;

}

async function myBotsView(env, lang = "ar") {
  const r = await database(env).prepare("SELECT * FROM my_bots WHERE active=1 ORDER BY id DESC").all();
  const list = r.results || [];
  const en = lang === "en";

  if (!list.length) {
    return {
      text: en
        ? "📂 <b>My Bots</b>\n\nNo bots have been added by the administration yet."
        : "📂 <b>بوتاتي</b>\n\nلم يتم إضافة بوتات خاصة في القائمة بعد.",
      keyboard: actionBar(lang, { back: "hub_bots", cancel: false, includeHome: true })
    };
  }

  let text = en
    ? "📂 <b>Our Official Bots</b>\n━━━━━━━━━━━━━━━━━━\n\n"
    : "📂 <b>قائمة بوتاتنا الرسمية</b>\n━━━━━━━━━━━━━━━━━━\n\n";

  const rows = [];
  for (const b of list) {
    const raw = String(b.username_or_url || "").trim();
    const candidate = /^https?:\/\//i.test(raw)
      ? raw
      : `https://t.me/${raw.replace(/^@/, "")}`;
    const url = safeHttpUrl(candidate, CHANNEL_DEFAULT);
    text += `🤖 <b>${esc(b.name)}</b>\n`;
    if (b.description) text += `${esc(b.description)}\n`;
    text += "\n";
    rows.push({ text: `🤖 ${b.name}`, url });
  }

  const botRows = [];
  for (let i = 0; i < rows.length; i += 2) botRows.push(rows.slice(i, i + 2));
  const bar = actionBar(lang, { back: "hub_bots", cancel: false, includeHome: true });
  botRows.push(...bar.inline_keyboard);
  return { text: safeHtmlSlice(text, 3900), keyboard: { inline_keyboard: botRows } };
}

async function adminFeaturesView(env) {
  const keys = Object.keys(FEATURES);
  const rows = [];
  for (let i = 0; i < keys.length; i += 2) {
    const pair = [];
    for (const k of keys.slice(i, i + 2)) {
      const enabled = await isFeatureEnabled(env, k);
      pair.push({
        text: `${enabled ? "✅" : "❌"} ${FEATURES[k][0]}`,
        callback_data: `adm_feat_tog_${k}`
      });
    }
    rows.push(pair);
  }
  rows.push([
    { text: "✅ تفعيل بقية الميزات", callback_data: "adm_feat_all_1" },
    { text: "❌ تعطيل بقية الميزات", callback_data: "adm_feat_all_0" }
  ]);
  rows.push([{ text: "⬅️ رجوع للوحة الإدارة", callback_data: "adm_panel" }]);

  return {
    text: "🎛 <b>التحكم بتفعيل وتعطيل أزرار وميزات البوت</b>\n━━━━━━━━━━━━━━━━━━\nاضغط على أي زر لفتح إجراء التفعيل أو التعطيل. تغييرات الإحالات تتطلب مراجعة وتأكيداً مستقلاً.\n\n<i>التفعيل الجماعي يشمل بقية الميزات فقط، أما الإحالات فتُدار من معالجها المستقل.</i>",
    keyboard: { inline_keyboard: rows }
  };
}

async function adminUsersView(env) {
  const totalRes = await database(env).prepare("SELECT COUNT(*) n FROM users").first();
  const bannedRes = await database(env).prepare("SELECT COUNT(*) n FROM users WHERE is_banned=1").first();
  const recentRes = await database(env).prepare(
    "SELECT telegram_id, username, first_name, is_banned, ban_reason, last_seen FROM users ORDER BY last_seen DESC LIMIT 12"
  ).all();
  const bannedListRes = await database(env).prepare(
    "SELECT telegram_id, username, first_name, ban_reason, banned_at FROM users WHERE is_banned=1 ORDER BY banned_at DESC LIMIT 12"
  ).all();

  const list = recentRes.results || [];
  const bannedList = bannedListRes.results || [];

  let text = `👤 <b>إدارة المستخدمين (حظر / رفع الحظر / إزالة)</b>
━━━━━━━━━━━━━━━━━━
👥 إجمالي المستخدمين: <b>${totalRes?.n || 0}</b> | 🚫 المحظورون: <b>${bannedRes?.n || 0}</b>

📌 <b>للحظر أو الإزالة أو رفع الحظر عبر المعرف:</b>
• أرسل: <code>ID | السبب</code> (مثال: <code>123456789 | إساءة استخدام</code>)
• أو استخدم الأزرار السريعة أدناه.\n\n`;

  if (bannedList.length) {
    text += "🚫 <b>قائمة المحظورين حالياً:</b>\n";
    for (const u of bannedList) {
      text += `• <code>${esc(u.telegram_id)}</code> ${u.username ? `(@${esc(u.username)})` : ""} ${u.ban_reason ? `— ${esc(u.ban_reason)}` : ""}\n`;
    }
    text += "\n";
  }

  const rows = [];
  for (const u of bannedList.slice(0, 6)) {
    rows.push([
      { text: `♻️ رفع الحظر ${u.telegram_id}`, callback_data: `adm_unban_${u.telegram_id}` },
      { text: `🗑 إزالة ${u.telegram_id}`, callback_data: `adm_rm_user_${u.telegram_id}` }
    ]);
  }
  for (const u of list.filter(x => Number(x.is_banned) !== 1).slice(0, 6)) {
    rows.push([
      { text: `🚫 تأكيد حظر ${u.telegram_id}`, callback_data: `adm_ban_confirm_${u.telegram_id}` },
      { text: `🗑 إزالة ${u.telegram_id}`, callback_data: `adm_rm_user_${u.telegram_id}` }
    ]);
  }

  rows.push([
    { text: "🚫 حظر مستخدم (إدخال ID)", callback_data: "adm_ban_prompt" },
    { text: "♻️ رفع حظر (إدخال ID)", callback_data: "adm_unban_prompt" }
  ]);
  rows.push([
    { text: "🗑 إزالة مستخدم (إدخال ID)", callback_data: "adm_rm_user_prompt" },
    { text: "⬅️ رجوع للوحة الإدارة", callback_data: "adm_panel" }
  ]);

  return { text: safeHtmlSlice(text, 3900), keyboard: { inline_keyboard: rows } };
}

function adminPeriodKeyboard(kind) {
  return {inline_keyboard:[
    [{text:"اليوم 📅",callback_data:"adm_"+kind+"_period_today"},{text:"هذا الأسبوع 🗓️",callback_data:"adm_"+kind+"_period_week"}],
    [{text:"هذا الشهر 📆",callback_data:"adm_"+kind+"_period_month"},{text:"هذه السنة 📊",callback_data:"adm_"+kind+"_period_year"}],
    [{text:"📚 كل الفترات",callback_data:"adm_"+kind+"_period_all"}],
    [{text:"⬅️ العودة إلى الإحصائيات والسجلات",callback_data:"adm_section_reports"}]
  ]};
}

function adminPeriodSql(period, column="created_at") {
  if(period==="today") return " AND date("+column+",'+3 hours')=date('now','+3 hours')";
  if(period==="week") return " AND date("+column+",'+3 hours')>=date('now','+3 hours','-'||((CAST(strftime('%w',datetime('now','+3 hours')) AS INTEGER)+6)%7)||' days') AND date("+column+",'+3 hours')<date('now','+3 hours','+1 day')";
  if(period==="month") return " AND date("+column+",'+3 hours')>=date('now','+3 hours','start of month') AND date("+column+",'+3 hours')<date('now','+3 hours','start of month','+1 month')";
  if(period==="year") return " AND date("+column+",'+3 hours')>=date('now','+3 hours','start of year') AND date("+column+",'+3 hours')<date('now','+3 hours','start of year','+1 year')";
  return "";
}
async function adminStats(env, advanceJobs = false, period="all") {
  await expireSponsoredAdIfNeeded(env);
  if (advanceJobs) {
    await processBroadcastJobs(env, 4000);
  }

  const total = await database(env).prepare("SELECT COUNT(*) n FROM users").first();
  const banned = await database(env).prepare("SELECT COUNT(*) n FROM users WHERE is_banned=1").first();
  const active = await database(env).prepare("SELECT COUNT(*) n FROM users WHERE is_banned=0"+adminPeriodSql(period,"last_seen")).first();
  const alerts = await database(env).prepare("SELECT COUNT(*) n FROM price_alerts WHERE active=1"+adminPeriodSql(period,"created_at")).first();
  const support = await database(env).prepare("SELECT COUNT(*) n FROM support_messages WHERE status='new'"+adminPeriodSql(period,"created_at")).first();
  const pendingAds = await database(env).prepare("SELECT COUNT(*) n FROM ad_requests WHERE status='pending'"+adminPeriodSql(period,"created_at")).first();
  const pendingSham = await database(env).prepare("SELECT COUNT(*) n FROM sham_exchanges WHERE status='pending'"+adminPeriodSql(period,"created_at")).first();
  const activeJobs = await database(env).prepare("SELECT COUNT(*) n FROM broadcast_jobs WHERE status IN ('queued','running')"+adminPeriodSql(period,"created_at")).first();
  const uncertainDeliveries = await database(env).prepare("SELECT COUNT(*) n FROM broadcast_deliveries WHERE status='uncertain'"+adminPeriodSql(period,"updated_at")).first();
  const adMeta = await getAdRevenueAndStats(env, period);

  const maint = await setting(env, "maintenance_mode", "0") === "1" ? "مفعل" : "معطل";
  const menuState = await setting(env, "show_menu", "1") === "1" ? "ظاهرة" : "مخفية";
  const adState = await setting(env, "ad_enabled", "0") === "1" ? "مفعل" : "معطل";
  const fSub = await setting(env, "force_sub_enabled", "0") === "1" ? "مفعل" : "معطل";
  const fluctOn = await setting(env, "fluct_alert_enabled", "1") === "1" ? "مفعل" : "معطل";

  let revLine = "لا توجد إيرادات مسجلة بعد";
  if (adMeta.revenueByUnit.size) {
    revLine = [...adMeta.revenueByUnit.entries()].map(([u, v]) => `${fmt(v)} ${esc(u)}`).join(" | ");
  }

  const periodLabel={today:"اليوم",week:"هذا الأسبوع",month:"هذا الشهر",year:"هذه السنة",all:"كل الفترات"}[period]||"كل الفترات";
  return safeHtmlSlice(`📊 <b>إحصائيات Syria Cash الشاملة</b>
🗓️ الفترة: <b>${periodLabel}</b>
━━━━━━━━━━━━━━━━━━
👥 إجمالي المستخدمين: <b>${total?.n || 0}</b> | 🚫 المحظورون: <b>${banned?.n || 0}</b>
🟢 المستخدمون النشطون ضمن الفترة: <b>${active?.n || 0}</b>
🎯 التنبيهات النشطة: <b>${alerts?.n || 0}</b>
📨 رسائل الدعم الجديدة: <b>${support?.n || 0}</b>
💸 طلبات شام كاش المعلقة: <b>${pendingSham?.n || 0}</b>
📣 مهام الإذاعة قيد التنفيذ: <b>${activeJobs?.n || 0}</b>
⚠️ إرسالات تحتاج مراجعة: <b>${uncertainDeliveries?.n || 0}</b>
━━━━━━━━━━━━━━━━━━
📣 <b>إحصائيات الإعلانات:</b>
• إجمالي الإعلانات: <b>${adMeta.totalCount}</b> | نشط: <b>${adMeta.activeCount}</b> | معلق: <b>${pendingAds?.n || 0}</b> | منتهي: <b>${adMeta.expiredCount}</b> | مرفوض: <b>${adMeta.rejectedCount}</b>
• المال المكتسب من الإعلانات: <b>${revLine}</b>
━━━━━━━━━━━━━━━━━━
📈 نشر تقلب الأسعار: <b>${fluctOn}</b> (${esc(await setting(env, "fluct_min_pct", "1.0"))}%)
🔒 الاشتراك الإجباري: <b>${fSub}</b>
⚙️ وضع الأسعار: <b>${esc(await setting(env, "price_mode", "auto"))}</b>
🛠 وضع الصيانة: <b>${maint}</b>
📋 قائمة المستخدم: <b>${menuState}</b>
📣 الإعلان الممول: <b>${adState}</b>
🕒 ${esc(fmtSyriaTime())}`, 4050);
}

async function adminAdStatsView(env) {
  const st = await getAdRevenueAndStats(env);

  let revText = "لا توجد أرباح/إيرادات إعلانات مقبولة بعد.\n";
  if (st.revenueByUnit.size) {
    revText = "";
    for (const [unit, val] of st.revenueByUnit.entries()) {
      revText += `• <b>${fmt(val)} ${esc(unit)}</b>\n`;
    }
  }

  let plansBreakdown = "";
  if (st.countByPlan.size) {
    for (const [pName, cnt] of st.countByPlan.entries()) {
      plansBreakdown += `• ${esc(pName)}: <b>${cnt}</b> طلب/إعلان\n`;
    }
  }

  let recentText = "";
  for (const x of st.recentAds) {
    const snippet = String(x.ad_text || "").replace(/\s+/g, " ").trim().slice(0, 55);
    recentText += `#${x.id} [${esc(x.status)}] | ${esc(x.duration_label)} (${esc(x.price_text)}) | ${esc(snippet)}\n`;
  }

  const text = `📈 <b>سجلات وإحصائيات الإعلانات الشاملة</b>
━━━━━━━━━━━━━━━━━━
📌 <b>الأعداد:</b>
• إجمالي الطلبات/الإعلانات: <b>${st.totalCount}</b>
• المقبولة إجمالاً: <b>${st.approvedCount + st.expiredCount}</b> (نشط الآن: <b>${st.activeCount}</b> | منتهي: <b>${st.expiredCount}</b>)
• قيد الانتظار: <b>${st.pendingCount}</b>
• المرفوضة: <b>${st.rejectedCount}</b>

💰 <b>إجمالي المال المكتسب من الإعلانات المقبولة:</b>
${revText}
📦 <b>توزيع الطلبات حسب الباقة:</b>
${plansBreakdown || "—\n"}
📜 <b>آخر السجلات:</b>
${recentText || "لا توجد سجلات"}
🕒 ${esc(fmtSyriaTime())}`;

  return {
    text: safeHtmlSlice(text, 3900),
    keyboard: {
      inline_keyboard: [
        [
          { text: "🗑 حذف الإعلانات", callback_data: "adm_ad_delete_menu" },
          { text: "📥 الطلبات المعلقة", callback_data: "adm_ad_reqs" }
        ],
        [{ text: "⬅️ رجوع للوحة الإدارة", callback_data: "adm_panel" }]
      ]
    }
  };
}

async function adminAdDeleteMenuView(env) {
  await expireSponsoredAdIfNeeded(env);

  const rows = await database(env).prepare("SELECT * FROM ad_requests ORDER BY id DESC LIMIT 20").all();
  const list = rows.results || [];

  if (!list.length) {
    return {
      text: "🗑 لا توجد إعلانات أو طلبات إعلانات لحذفها حالياً.",
      keyboard: { inline_keyboard: [[{ text: "⬅️ رجوع للوحة الإدارة", callback_data: "adm_panel" }]] }
    };
  }

  let text = "🗑 <b>حذف الإعلانات وطلبات الإعلان</b>\n━━━━━━━━━━━━━━━━━━\nاختر الإعلان أو الطلب الذي تريد حذفه نهائياً:\n\n";
  const kbRows = [];

  for (const x of list) {
    const snippet = String(x.ad_text || "").replace(/\s+/g, " ").trim().slice(0, 45);
    text += `#${x.id} | [${esc(x.status)}] | ${esc(x.duration_label)} (${esc(x.price_text)}) | ${esc(snippet)}\n`;
    kbRows.push([{
      text: `🗑 حذف #${x.id} (${x.status})`,
      callback_data: `adm_del_ad_${x.id}`
    }]);
  }

  kbRows.push([{ text: "⬅️ رجوع للوحة الإدارة", callback_data: "adm_panel" }]);
  return { text: safeHtmlSlice(text, 3900), keyboard: { inline_keyboard: rows } };
}

async function resetOperationalDatabase(env) {
  const tablesToClear = [
    "users",
    "exchange_rates",
    "gold_prices",
    "gold_ounce",
    "admin_logs",
    "user_states",
    "user_activity",
    "price_alerts",
    "support_messages",
    "ad_requests",
    "broadcast_jobs",
    "broadcast_deliveries",
    "sham_exchanges",
    "user_favorite_services",
    "receipt_tokens",
    "receipt_downloads",
    "whatsapp_share_links"
  ];

  const { ch } = await getChannelTarget(env);
  const adRows = await database(env).prepare("SELECT * FROM ad_requests").all();
  for (const ad of adRows.results || []) await deleteAdChannelMessages(env, ch, ad);
  const digestMsgId = String(await setting(env, "ad_digest_msg_id", "") || "").trim();
  if (ch && digestMsgId) {
    await tg(env, "deleteMessage", { chat_id: ch, message_id: Number(digestMsgId) }).catch(() => {});
  }

  await database(env).batch(
    tablesToClear.map(t => database(env).prepare(`DELETE FROM ${t}`))
  );

  await putSetting(env, "ad_enabled", "0");
  await putSetting(env, "ad_text", "");
  await putSetting(env, "ad_url", "");
  await putSetting(env, "ad_expires_at", "");
  await putSetting(env, "ad_digest_msg_id", "");
  await putSetting(env, "last_sync", "");
  await putSetting(env, "last_fluct_post", "");
  await putSetting(env, "last_error", "");

  const adminIds = getAdminIds(env);
  if (adminIds.length) {
    await database(env).batch(
      adminIds.map(aid =>
        database(env).prepare(`
          INSERT OR REPLACE INTO users(telegram_id,username,first_name,language,is_banned)
          VALUES(?,'admin','Admin','ar',0)
        `).bind(aid)
      )
    );
  }
  await log(env, "database_reset", "Cleared operational tables while keeping settings, plans, my_bots, and faq");
}

function adminActionLabel(action) {
  const labels = { ad_request_created:'إنشاء طلب إعلان ممول',ad_payment_submitted:'إرسال إثبات دفع إعلان',sham_exchange:'إنشاء طلب تصريف شام كاش',support:'إرسال طلب دعم',message:'إرسال رسالة للبوت', user_ban:'حظر مستخدم',user_unban:'إلغاء حظر مستخدم',user_remove:'إزالة مستخدم',broadcast_channel_fail:'فشل النشر في القناة',broadcast_duplicate_prevented:'منع إذاعة مكررة',broadcast_queued:'إضافة مهمة إذاعة',ad_auto_expired:'انتهاء إعلان تلقائياً',ad_delete:'حذف إعلان',ad_channel_fail:'فشل نشر إعلان',ad_approval_needs_review:'إعلان يحتاج مراجعة',ad_publish_warning:'تحذير أثناء نشر إعلان',ad_reject:'رفض إعلان',ad_payment_confirmed:'تأكيد دفع إعلان',ad_payment_rejected:'رفض إثبات دفع إعلان',rate_fluctuation_post:'نشر تنبيه تقلب سعر',sync:'تحديث بيانات الأسعار',database_reset:'تصفير بيانات التشغيل',sham_exchange_complete:'إتمام تصريف شام كاش',sham_exchange_reject:'رفض طلب تصريف',fluct_cfg_update:'تعديل إعدادات التقلب',contact_update:'تحديث بيانات التواصل',bot_dev_update:'تحديث بيانات المطور',support_bot_update:'تحديث نص الدعم',sham_link_update:'تحديث رابط شام كاش',fsub_channel_update:'تحديث قناة الاشتراك',my_bot_add:'إضافة بوت',my_bot_del:'حذف بوت',sham_exchange_config:'تعديل إعدادات التصريف',maintenance_msg:'تعديل رسالة الصيانة',ad_promo_update:'تعديل نص الإعلان',ad_plan_add:'إضافة باقة إعلان',ad_plan_edit:'تعديل باقة إعلان',ad_plan_del:'حذف باقة إعلان',set_rate:'تعديل سعر عملة',set_gold:'تعديل سعر الذهب',unauthorized_admin_cmd:'محاولة أمر إداري غير مصرح',admin_panel_open:'فتح لوحة الإدارة',feature_toggle:'تغيير حالة خدمة',feature_toggle_all:'تغيير حالة جميع الخدمات',fluct_toggle:'تغيير نشر التقلبات',mode:'تغيير وضع الأسعار',force_sub_toggle:'تغيير الاشتراك الإجباري',maintenance_toggle:'تغيير وضع الصيانة',ad_toggle:'تغيير حالة الإعلانات',menu_toggle:'تغيير ظهور القائمة',delete_alert:'حذف تنبيه سعر',fluct_toggle_web:'تغيير نشر التقلبات من اللوحة',fluct_cfg_web:'تعديل التقلبات من اللوحة',fsub_toggle_web:'تغيير الاشتراك الإجباري من اللوحة',fsub_cfg_web:'تعديل قناة الاشتراك من اللوحة',sham_link_web:'تعديل رابط شام كاش من اللوحة',sham_config_web:'تعديل إعدادات شام كاش من اللوحة',bot_dev_web:'تعديل المطور من اللوحة',support_bot_web:'تعديل الدعم من اللوحة',my_bot_add_web:'إضافة بوت من اللوحة',my_bot_del_web:'حذف بوت من اللوحة',ad_toggle_web:'تغيير الإعلانات من اللوحة',ad_promo_web:'تعديل نص الإعلان من اللوحة',ad_plan_add_web:'إضافة باقة من اللوحة',ad_plan_del_web:'حذف باقة من اللوحة',ad_review_retry_authorized:'إعادة طلب إعلان للمراجعة',maintenance_toggle_web:'تغيير الصيانة من اللوحة',menu_toggle_web:'تغيير القائمة من اللوحة',mode_web:'تغيير وضع الأسعار من اللوحة' };
  return labels[action] || String(action || 'إجراء غير محدد').replace(/_/g,' ');
}
function readableLogDetails(details) {
  const labels={user:'المستخدم',reason:'السبب',id:'رقم الطلب',ad:'الإعلان',job:'مهمة الإذاعة',kind:'النوع',targets:'المستهدفون',channel:'القناة',photo:'صورة',extra:'صور إضافية',currencies:'عدد العملات',gold:'عدد أسعار الذهب',delivered:'المبلغ المحوّل',from:'من',to:'إلى',amount:'المبلغ',tx:'رقم العملية',enabled:'التفعيل',min:'الحد الأدنى',cooldown:'فترة الانتظار',fee100:'الأجور لكل 100',buy_margin:'هامش الشراء',sell_margin:'هامش المبيع',mode:'الوضع',status:'الحالة',step:'المرحلة',err:'الخطأ',count:'العدد'};
  return String(details||'').split(';').map(part=>{const p=part.indexOf('=');if(p<1)return part;const k=part.slice(0,p),v=part.slice(p+1);return (labels[k]||k.replace(/_/g,' '))+': '+v;}).join(' · ');
}

async function adminLogs(env, period="all") {
  const [a,u,bj] = await Promise.all([
    database(env).prepare("SELECT * FROM admin_logs WHERE 1=1"+adminPeriodSql(period,"created_at")+" ORDER BY id DESC LIMIT 15").all(),
    database(env).prepare("SELECT * FROM user_activity WHERE 1=1"+adminPeriodSql(period,"created_at")+" ORDER BY id DESC LIMIT 10").all(),
    database(env).prepare("SELECT * FROM broadcast_jobs WHERE 1=1"+adminPeriodSql(period,"updated_at")+" ORDER BY id DESC LIMIT 8").all()
  ]);
  const statusLabel=s=>({queued:'في الانتظار',running:'قيد التنفيذ',completed:'مكتملة',failed:'فشلت',partial:'مكتملة جزئياً',sending:'جارٍ الإرسال',uncertain:'نتيجتها غير مؤكدة'}[s]||s||'غير محددة');
  const periodLabel={today:"اليوم",week:"هذا الأسبوع",month:"هذا الشهر",year:"هذه السنة",all:"كل الفترات"}[period]||"كل الفترات";
  let out=`🧾 <b>سجل الإدارة</b>\n🗓️ الفترة: <b>${periodLabel}</b>\n<i>جميع الأوقات بتوقيت دمشق</i>\n━━━━━━━━━━━━━━━━━━`;
  const admins=a.results||[];
  out+='\n\n🛠 <b>آخر إجراءات الإدارة</b>\n';
  out+=admins.length?admins.map(x=>'\n<b>'+adminActionLabel(x.action)+'</b> · #'+x.id+'\n'+(readableLogDetails(x.details)||'لا توجد تفاصيل إضافية')+'\n🕒 '+fmtSyriaTime(x.created_at)).join('\n'):'\nلا توجد إجراءات إدارية مسجلة.';
  if((bj.results||[]).length){out+='\n\n📣 <b>مهام الإذاعة</b>\n';out+=(bj.results||[]).map(x=>'\n<b>مهمة #'+x.id+'</b> · '+statusLabel(x.status)+'\n📨 المرسل: <b>'+Number(x.sent_count||0)+' / '+Number(x.total_targets||0)+'</b>\n🚫 تعذّر الإرسال: '+Number(x.blocked_count||0)+' · ⚠️ فشل: '+Number(x.failed_count||0)+(x.last_error?'\nتفاصيل الخطأ: <code>'+esc(String(x.last_error).slice(0,300))+'</code>':'')+'\n🕒 '+fmtSyriaTime(x.updated_at)).join('\n');}
  out+='\n\n👥 <b>آخر نشاط للمستخدمين</b>\n';
  const users=u.results||[];
  out+=users.length?users.map(x=>'\n👤 المستخدم: <code>'+esc(x.telegram_id)+'</code>\nالنشاط: '+esc(adminActionLabel(x.action))+(x.details?'\nالتفاصيل: '+esc(readableLogDetails(x.details)):'')+'\n🕒 '+fmtSyriaTime(x.created_at)).join('\n'):'\nلا يوجد نشاط حديث مسجل.';
  return safeHtmlSlice(out,3900);
}
async function doBroadcast(env, text) {
  const { ch: channelId } = await getChannelTarget(env);
  const queued = await enqueueBroadcastJob(env, {
    kind: "admin_broadcast",
    messageHtml: `📢 <b>رسالة من إدارة Syria Cash</b>\n\n${esc(text)}`,
    channelMessageHtml: channelId ? `📢 <b>إعلان Syria Cash</b>\n\n${esc(text)}` : ""
  });
  await processBroadcastJobs(env, 4500);
  const job = await database(env).prepare("SELECT * FROM broadcast_jobs WHERE id=?").bind(queued.jobId).first();
  return {
    jobId: queued.jobId,
    totalTargets: queued.totalTargets,
    status: job?.status || "queued",
    sent: Number(job?.sent_count || 0),
    blocked: Number(job?.blocked_count || 0),
    failed: Number(job?.failed_count || 0),
    channelSent: Boolean(queued.channelSent)
  };
}

async function adminSupport(env) {
  const r = await database(env).prepare(`
    SELECT * FROM support_messages
    WHERE status='new'
    ORDER BY id DESC LIMIT 10
  `).all();

  if (!r.results?.length) {
    return "📨 <b>لا توجد رسائل دعم جديدة حالياً.</b>";
  }

  let out = "📨 <b>رسائل الدعم الجديدة</b>\n\n";
  for (const x of r.results || []) {
    out += `#${x.id} | <code>${esc(x.telegram_id)}</code>\n${esc(x.message)}\n🕒 ${esc(fmtSyriaTime(x.created_at))}\n\n`;
  }
  return safeHtmlSlice(out, 3900);
}

async function adminAlertsView(env, manage = false) {
  const r = await database(env).prepare("SELECT * FROM price_alerts WHERE active=1 ORDER BY id DESC LIMIT 20").all();
  const list = r.results || [];
  if (!list.length) {
    return {
      text: "🎯 لا توجد تنبيهات نشطة حالياً.",
      keyboard: { inline_keyboard: [[{ text: "⬅️ رجوع للوحة الإدارة", callback_data: "adm_panel" }]] }
    };
  }

  let out = manage ? "🗑 <b>إدارة التنبيهات النشطة (حذف)</b>\n\n" : "🎯 <b>التنبيهات النشطة</b>\n\n";
  const rows = [];

  for (const x of list) {
    out += `#${x.id} | <b>${esc(x.currency_code)}</b> | ${fmt(x.target_price)} | ${esc(x.direction)} | <code>${esc(x.telegram_id)}</code>\n`;
    if (manage) {
      rows.push([{
        text: `❌ حذف #${x.id} (${x.currency_code} - ${fmt(x.target_price)})`,
        callback_data: `adm_del_alert_${x.id}`
      }]);
    }
  }

  rows.push([{ text: "⬅️ رجوع للوحة الإدارة", callback_data: "adm_panel" }]);
  return { text: safeHtmlSlice(out, 3900), keyboard: { inline_keyboard: rows } };
}

async function adminAdPlansView(env) {
  const r = await database(env).prepare("SELECT * FROM ad_plans WHERE active=1 ORDER BY duration_hours ASC, id ASC").all();
  const plans = r.results || [];

  let text = "⏱ <b>إدارة مدد وأسعار الإعلان الممول</b>\n━━━━━━━━━━━━━━━━━━\n";
  if (!plans.length) {
    text += "لا توجد مدد مضافة حالياً.\n";
  } else {
    for (const p of plans) {
      text += `#${p.id} | <b>${esc(p.label)}</b> | ${p.duration_hours} ساعة | السعر: <b>${esc(p.price_text)}</b>\n`;
    }
  }
  text += "\n➕ <b>لإضافة باقة جديدة</b>، أرسل:\n<code>التسمية | عدد_الساعات | السعر</code>\nمثال: <code>48 ساعة | 48 | 18$</code>\n\n✏️ <b>لتعديل باقة موجودة</b>، اضغط على زر التعديل بجانبها.";

  const rows = [];
  for (const p of plans) {
    rows.push([
      { text: `✏️ تعديل #${p.id} (${p.label})`, callback_data: `adm_edit_plan_${p.id}` },
      { text: `🗑 حذف #${p.id}`, callback_data: `adm_del_plan_${p.id}` }
    ]);
  }
  rows.push([{ text: "⬅️ رجوع للوحة الإدارة", callback_data: "adm_panel" }]);

  return { text: safeHtmlSlice(text, 3900), keyboard: { inline_keyboard: rows } };
}

async function adminAdRequestsView(env) {
  const r = await database(env).prepare("SELECT * FROM ad_requests WHERE status='pending' ORDER BY id DESC LIMIT 15").all();
  const list = r.results || [];

  if (!list.length) {
    return {
      text: "📥 لا توجد طلبات إعلان ممول قيد الانتظار حالياً.",
      keyboard: { inline_keyboard: [[{ text: "⬅️ رجوع للوحة الإدارة", callback_data: "adm_panel" }]] }
    };
  }

  let text = "📥 <b>طلبات الإعلان الممول المعلقة</b>\n━━━━━━━━━━━━━━━━━━\n\n";
  const rows = [];

  for (const x of list) {
    let photos = [];
    try { photos = JSON.parse(x.photos_json || "[]"); } catch {}
    text += `#${x.id} | مستخدم: <code>${esc(x.telegram_id)}</code>\nالمدة: <b>${esc(x.duration_label)}</b> (${x.duration_hours}س) | السعر: <b>${esc(x.price_text)}</b>\nالنص: ${esc(x.ad_text)}\n${x.ad_url ? `الرابط: ${esc(x.ad_url)}\n` : ""}${x.phone ? `الهاتف: ${esc(x.phone)}\n` : ""}${photos.length ? `الصور: ${photos.length}\n` : ""}\n`;
    rows.push([
      { text: `✅ موافقة ونشر #${x.id}`, callback_data: `adm_ad_approve_${x.id}` },
      { text: `❌ رفض #${x.id}`, callback_data: `adm_ad_reject_${x.id}` }
    ]);
  }

  rows.push([{ text: "⬅️ رجوع للوحة الإدارة", callback_data: "adm_panel" }]);
  return { text: safeHtmlSlice(text, 3900), keyboard: { inline_keyboard: rows } };
}

async function adminMyBotsView(env) {
  const r = await database(env).prepare("SELECT * FROM my_bots WHERE active=1 ORDER BY id DESC").all();
  const list = r.results || [];

  let text = "📂 <b>إدارة قائمة بوتاتي</b>\n━━━━━━━━━━━━━━━━━━\n";
  if (!list.length) {
    text += "لا توجد بوتات مضافة حالياً.\n";
  } else {
    for (const b of list) {
      text += `#${b.id} | <b>${esc(b.name)}</b> — <code>${esc(b.username_or_url)}</code>\n${b.description ? `${esc(b.description)}\n` : ""}\n`;
    }
  }
  text += "\nلإضافة بوت جديد أرسل:\n<code>اسم البوت | المعرف أو الرابط | الوصف</code>\nمثال: <code>بوت خدماتي | @MyBot | بوت خدمات متكامل</code>";

  const rows = [];
  for (const b of list) {
    rows.push([{ text: `🗑 حذف #${b.id} (${b.name})`, callback_data: `adm_del_bot_${b.id}` }]);
  }
  rows.push([{ text: "⬅️ رجوع للوحة الإدارة", callback_data: "adm_panel" }]);
  return { text: safeHtmlSlice(text, 3900), keyboard: { inline_keyboard: rows } };
}

async function adminShamRequestsView(env, status="pending", period="choose") {
  const allowed=["pending","completed","rejected","refund_pending"];
  const st=allowed.includes(status)?status:"pending";
  const per=["today","week","month","year","all","choose","status"].includes(period)?period:"status";
  let dateSql="";
  if(per==="today") dateSql=" AND date(created_at,'+3 hours')=date('now','+3 hours')";
  if(per==="week") dateSql=" AND date(created_at,'+3 hours')>=date('now','+3 hours','-'||((CAST(strftime('%w',datetime('now','+3 hours')) AS INTEGER)+6)%7)||' days') AND date(created_at,'+3 hours')<date('now','+3 hours','+'||(7-((CAST(strftime('%w',datetime('now','+3 hours')) AS INTEGER)+6)%7))||' days')";
  if(per==="month") dateSql=" AND date(created_at,'+3 hours')>=date('now','+3 hours','start of month') AND date(created_at,'+3 hours')<date('now','+3 hours','start of month','+1 month')";
  if(per==="year") dateSql=" AND date(created_at,'+3 hours')>=date('now','+3 hours','start of year') AND date(created_at,'+3 hours')<date('now','+3 hours','start of year','+1 year')";
  const [pendingCount,completedCount,rejectedCount,refundPendingCount]=await Promise.all([
    database(env).prepare("SELECT COUNT(*) AS n FROM sham_exchanges WHERE status IN ('pending','processing','payment_review','pending_payment')").first(),
    database(env).prepare("SELECT COUNT(*) AS n FROM sham_exchanges WHERE status IN ('completed','approved')").first(),
    database(env).prepare("SELECT COUNT(*) AS n FROM sham_exchanges WHERE status IN ('rejected','payment_rejected') AND refund_status='refunded'").first(),
    database(env).prepare("SELECT COUNT(*) AS n FROM sham_exchanges WHERE status IN ('rejected','payment_rejected') AND refund_status='pending'").first()
  ]);
  const countMap={pending:Number(pendingCount?.n||0),completed:Number(completedCount?.n||0),rejected:Number(rejectedCount?.n||0),refund_pending:Number(refundPendingCount?.n||0)};
  const statusSql={
    pending:"status IN ('pending','processing','payment_review','pending_payment')",
    completed:"status IN ('completed','approved')",
    rejected:"status IN ('rejected','payment_rejected') AND refund_status='refunded'",
    refund_pending:"status IN ('rejected','payment_rejected') AND refund_status='pending'"
  }[st];
  const rr=(per==="choose"||per==="status")?{results:[]}:await database(env).prepare("SELECT id,sent_amount,total_to_send,currency_code,from_currency,status,created_at,refund_status FROM sham_exchanges WHERE "+statusSql+dateSql+" ORDER BY id DESC LIMIT 30").all();
  const list=rr.results||[];
  const title={pending:"⏳ طلبات قيد المراجعة",completed:"✅ عمليات مكتملة",rejected:"❌ مرفوضة وتمت إعادة مبالغها",refund_pending:"↩️ بانتظار إعادة المبلغ"}[st];
  const periodLabel={today:"اليوم",week:"هذا الأسبوع",month:"هذا الشهر",year:"هذه السنة",all:"كل الفترات",choose:"اختر الفترة",status:""}[per];
  let text="📋 <b>سجل طلبات تصريف شام كاش</b>\n";
  if(per==="status") text+="اختر تصنيف العمليات التي تريد عرضها.";
  else text+=title+"\nالفترة: <b>"+periodLabel+"</b>\n\n";
  if(per==="choose") text+="اختر الفترة الزمنية لعرض العمليات.";
  else if(per!=="status"&&!list.length) text+="لا توجد طلبات ضمن هذه الفترة.";
  const rows=[
    [{text:"⏳ قيد المراجعة ("+countMap.pending+")",callback_data:"adm_sham_status_pending"},{text:"✅ مكتملة ("+countMap.completed+")",callback_data:"adm_sham_status_completed"}],
    [{text:"❌ مرفوضة ("+countMap.rejected+")",callback_data:"adm_sham_status_rejected"},{text:"↩️ بانتظار الإعادة ("+countMap.refund_pending+")",callback_data:"adm_sham_status_refund_pending"}]
  ];
  if(per==="choose") rows.push(
    [{text:"اليوم 📅",callback_data:"adm_sham_period_"+st+"_today"},{text:"هذا الأسبوع 🗓️",callback_data:"adm_sham_period_"+st+"_week"}],
    [{text:"هذا الشهر 📆",callback_data:"adm_sham_period_"+st+"_month"},{text:"هذه السنة 📊",callback_data:"adm_sham_period_"+st+"_year"}],
    [{text:"📚 كل الفترات",callback_data:"adm_sham_period_"+st+"_all"}]
  );
  const shortAmount=value=>{
    const n=Number(value); if(!Number.isFinite(n))return "—";
    if(Math.abs(n)>=1000000)return (n/1000000).toFixed(n%1000000===0?0:1)+"M";
    if(Math.abs(n)>=1000)return (n/1000).toFixed(n%1000===0?0:1)+"K";
    return String(n);
  };
  let row=[];
  for(const x of list){
    const currency=String(x.from_currency||x.currency_code||"").slice(0,3);
    const mark=st==="pending"?"🟡":st==="completed"?"🟢":st==="refund_pending"?"⏳":"🔴";
    row.push({text:[shortAmount(x.total_to_send??x.sent_amount),currency,mark].filter(Boolean).join(" "),callback_data:"adm_sham_view_"+x.id+"_"+(st==="refund_pending"?"refundpending":st)+"_"+per});
    if(row.length===3){rows.push(row);row=[];}
  }
  if(row.length)rows.push(row);
  rows.push([{text:"⬅️ رجوع للوحة الإدارة",callback_data:"adm_panel"}]);
  return {text:safeHtmlSlice(text,3900),keyboard:{inline_keyboard:rows}};
}
async function processShamDecision(env, exId, action, deliveredAmount = "", note = "", processedBy = "") {
  const exRow = await database(env).prepare("SELECT * FROM sham_exchanges WHERE id=? AND status='pending'").bind(exId).first();
  if (!exRow) return { ok: false, error: "الطلب غير موجود أو تم التعامل معه مسبقاً" };

  if (action === "complete") {
    const delivered = String(deliveredAmount || "").trim();
    const cleanNote = String(note || "").trim();
    if (!delivered) return { ok: false, error: "أدخل المبلغ المرسل" };
    const doneAt = now();
    const updated = await database(env).prepare(`
      UPDATE sham_exchanges SET status='completed', delivered_amount=?, admin_note=?, completed_at=?, processed_by=?
      WHERE id=? AND status='pending'
    `).bind(delivered, cleanNote, doneAt, String(processedBy || ""), exId).run();
    if (!updated.meta?.changes) return { ok: false, error: "تم التعامل مع الطلب مسبقاً" };
    await log(env, "sham_exchange_complete", `id=${exId};delivered=${delivered}`);
    try {
      await send(env, exRow.telegram_id, `🎉 <b>تم تنفيذ عملية التصريف بنجاح</b>
━━━━━━━━━━━━━━━━━━
🧾 <b>إيصال العملية #${exId}</b>
💱 مسار التصريف: <b>${esc(exRow.from_currency || exRow.currency_code)} → ${esc(exRow.to_currency || "—")}</b>

📤 المبلغ المدفوع: <b>${fmt(exRow.sent_amount, shamCurrencyDecimals(exRow.from_currency || exRow.currency_code))} ${esc(exRow.from_currency || exRow.currency_code)}</b>
💸 أجور التصريف: <b>${fmt(exRow.fee_amount || 0, shamCurrencyDecimals(exRow.fee_currency || exRow.from_currency))} ${esc(exRow.fee_currency || exRow.from_currency || exRow.currency_code)}</b>
📊 المبلغ المحتسب: <b>${fmt(exRow.conversion_amount ?? exRow.send_amount_num ?? exRow.sent_amount, shamCurrencyDecimals(exRow.from_currency || exRow.currency_code))} ${esc(exRow.from_currency || exRow.currency_code)}</b>
💹 سعر التحويل: <code>1 ${esc(exRow.from_currency || exRow.currency_code)} = ${fmt(exRow.applied_rate || 0, 8)} ${esc(exRow.to_currency || "—")}</code>

💰 <b>المبلغ الذي تم تحويله إليك</b>
💵 <b>${esc(delivered)}</b>

🧾 رقم العملية: <code>${esc(exRow.tx_id)}</code>
${cleanNote ? `📝 ملاحظة الإدارة: ${esc(cleanNote)}\n` : ""}🕒 وقت التنفيذ: ${esc(fmtSyriaTime(doneAt))}
━━━━━━━━━━━━━━━━━━
🙏 شكراً لاستخدامك <b>Syria Cash</b>.`);
    } catch {}
    return { ok: true, status: "completed" };
  }

  const rejected = await database(env).prepare(
    "UPDATE sham_exchanges SET status='rejected', completed_at=?, processed_by=?, refund_status='pending' WHERE id=? AND status='pending'"
  ).bind(now(), String(processedBy || ""), exId).run();
  if (!rejected.meta?.changes) return { ok: false, error: "تم التعامل مع الطلب مسبقاً" };
  await log(env, "sham_exchange_reject", `id=${exId}`);
  try {
    await sendToAdmins(env,`↩️ <b>طلب مرفوض بانتظار إعادة المبلغ</b>\n━━━━━━━━━━━━━━━━━━\n🧾 رقم العملية: <b>#${exId}</b>\n👤 الزبون: <code>${esc(exRow.telegram_id)}</code>\n💰 المبلغ المطلوب إرجاعه: <b>${fmt(exRow.total_to_send??exRow.sent_amount,shamCurrencyDecimals(exRow.from_currency||exRow.currency_code))} ${esc(exRow.from_currency||exRow.currency_code)}</b>\n\nيرجى إعادة المبلغ كاملاً ثم تأكيد الإعادة من قائمة «بانتظار إعادة المبلغ».`,{inline_keyboard:[[{text:"👤 فتح محادثة الزبون",url:"tg://user?id="+encodeURIComponent(String(exRow.telegram_id))}],[{text:"↩️ فتح قائمة انتظار الإعادة",callback_data:"adm_sham_status_refund_pending"}]]});
  } catch(e){console.error("sham refund reminder failed",e);}
  try {
    await send(env, exRow.telegram_id, `❌ <b>تعذّر اعتماد طلب التصريف</b>
━━━━━━━━━━━━━━━━━━
🧾 رقم الطلب: <b>#${exId}</b>
💱 مسار التصريف: <b>${esc(exRow.from_currency || exRow.currency_code)} → ${esc(exRow.to_currency || "—")}</b>
📤 المبلغ المدفوع: <b>${fmt(exRow.total_to_send ?? exRow.sent_amount, shamCurrencyDecimals(exRow.from_currency || exRow.currency_code))} ${esc(exRow.from_currency || exRow.currency_code)}</b>

💚 ستُعيد الإدارة كامل المبلغ المدفوع شاملاً أجور التصريف، دون أي اقتطاع.
⏳ حالة الاسترداد: بانتظار إعادة المبلغ. سنرسل لك تأكيداً فور إتمام الإرجاع.

🧾 رقم العملية: <code>${esc(exRow.tx_id)}</code>`);
  } catch {}
  return { ok: true, status: "rejected" };
}

async function recoverStaleAdApprovals(env) {
  const result = await database(env).prepare(`
    UPDATE ad_requests
    SET status='needs_review'
    WHERE status='processing'
      AND starts_at IS NOT NULL
      AND julianday(starts_at) <= julianday('now', '-15 minutes')
  `).run();
  if (result.meta?.changes) {
    await log(env, "ad_approval_needs_review", `count=${result.meta.changes};reason=stale_external_publish_uncertain`);
  }
}

async function processAdDecision(env, reqId, action) {
  const reqRow = await database(env).prepare("SELECT * FROM ad_requests WHERE id=? AND status='pending'").bind(reqId).first();
  if (!reqRow) return { ok: false, error: "الطلب غير موجود أو تمت معالجته" };

  if (action === "approve") {
    const claimed = await database(env).prepare(
      "UPDATE ad_requests SET status='processing', starts_at=? WHERE id=? AND status='pending'"
    ).bind(now(), reqId).run();
    if (!claimed.meta?.changes) return { ok: false, error: "تم التعامل مع الطلب مسبقاً" };
    let pub;
    try {
      pub = await publishApprovedAdEverywhere(env, reqRow);
    } catch (e) {
      await database(env).prepare(
        "UPDATE ad_requests SET status='needs_review' WHERE id=? AND status='processing'"
      ).bind(reqId).run().catch(() => {});
      await log(env, "ad_approval_needs_review", `id=${reqId};reason=publish_step_failed;err=${String(e?.message || e).slice(0, 300)}`).catch(() => {});
      throw e;
    }
    if (pub.needsReview) {
      try { await send(env, reqRow.telegram_id, `⚠️ استلمت الإدارة طلب إعلانك #${reqId}، لكن تعذّر تأكيد نشره في القناة. تم تحويله للمراجعة اليدوية ولن يتم احتساب النشر الآن.`); } catch {}
      return { ok: true, status: "needs_review", ...pub };
    }
    try {
      await send(env, reqRow.telegram_id, `✅ <b>تمت الموافقة ونشر إعلانك الممول #${reqId}!</b>\nالمدة: <b>${esc(reqRow.duration_label)}</b>\nينتهي ويُحذف تلقائياً في: <code>${esc(fmtSyriaTime(pub.expiresIso))}</code>${pub.jobId ? `\n📣 تمت جدولة الإذاعة للمشتركين (رقم المهمة #${pub.jobId} - إجمالي المستهدفين: ${pub.queuedTargets})` : "\n⚠️ تم النشر في القناة، لكن تعذرت جدولة الإذاعة للمستخدمين؛ تتابع الإدارة الأمر."}${pub.postUrl ? `\n🔗 رابط المنشور: ${esc(pub.postUrl)}` : ""}`);
    } catch {}
    return { ok: true, status: "approved", ...pub };
  }

  if (action !== "reject") return { ok: false, error: "قرار غير صالح" };
  const rejected = await database(env).prepare(
    "UPDATE ad_requests SET status='rejected' WHERE id=? AND status='pending'"
  ).bind(reqId).run();
  if (!rejected.meta?.changes) return { ok: false, error: "تم التعامل مع الطلب مسبقاً" };
  await log(env, "ad_reject", `id=${reqId}`);
  try {
    await send(env, reqRow.telegram_id, `❌ نعتذر، تم رفض طلب الإعلان الممول رقم <b>#${reqId}</b>.`);
  } catch {}
  return { ok: true, status: "rejected" };
}

async function handleMessageState(env, chat, id, m, text, lang, admin) {
  const st = await getState(env, id);
  if (!st) return false;


  if((st.state==="admin_raffle_create"||st.state==="admin_raffle_prize")&&admin&&text){
    await clearState(env,id);await send(env,chat,"⚠️ تم تحديث معالج المسابقات. ابدأ العملية من جديد عبر أزرار إدارة المسابقات.",{inline_keyboard:[[{text:"🎟 إدارة المسابقات",callback_data:"adm_raffles"}]]});return true;
  }
  if(st.state.startsWith("admin_raffle_wizard_") && admin && text){
    const step=st.state.slice("admin_raffle_wizard_".length),d={...(st.data||{})},value=String(text).trim();
    const bad=async(message)=>{const v=raffleWizardView(step,d);await send(env,chat,"⚠️ "+message+"\n\n"+v.text,v.keyboard);};
    const next=async(target)=>{await setState(env,id,"admin_raffle_wizard_"+target,d);const v=raffleWizardView(target,d);await send(env,chat,v.text,v.keyboard);};
    if(step==="title"){if(!value||value.length>120){await bad("عنوان المسابقة مطلوب وبحد أقصى 120 حرفاً.");return true;}d.title=value;await next("description");return true;}
    if(step==="description"){if(value.length>800){await bad("الوصف يجب ألا يتجاوز 800 حرف.");return true;}d.description=value;await next("price");return true;}
    if(step==="price"){const n=Number(normalizeDigits(value));if(!Number.isSafeInteger(n)||n<1||n>1e12){await bad("أدخل سعراً صحيحاً موجباً بالنقاط، بحد أقصى 1,000,000,000,000.");return true;}d.price=n;await next("total");return true;}
    if(step==="total"){const n=Number(normalizeDigits(value));if(!Number.isSafeInteger(n)||n<1||n>1e6){await bad("أدخل الحد الإجمالي للتذاكر من 1 إلى 1,000,000.");return true;}d.total=n;await next("per_user");return true;}
    if(step==="per_user"){const n=Number(normalizeDigits(value));if(!Number.isSafeInteger(n)||n<1||n>d.total){await bad("حد التذاكر لكل لاعب يجب أن يكون بين 1 والحد الإجمالي.");return true;}d.per_user=n;d._picker_month=new Intl.DateTimeFormat("en-CA",{timeZone:SYRIA_TZ,year:"numeric",month:"2-digit"}).format(new Date()).slice(0,7);d._picker_stage="date";await next("starts");return true;}
    if(step==="starts"||step==="ends"){
      if(!d._manual_time){await bad("استخدم التقويم أو اضغط «إدخال التاريخ والوقت يدوياً».");return true;}
      if(d._manual_stage==="date"){
        const raw=normalizeDigits(value).trim();let m=raw.match(/^([0-9]{4})-([0-9]{2})-([0-9]{2})$/),dateValue=null;
        if(m)dateValue=m[1]+"-"+m[2]+"-"+m[3];
        else{m=raw.match(/^([0-9]{1,2})-([0-9]{1,2})-([0-9]{4})$/);if(m)dateValue=m[3]+"-"+m[2].padStart(2,"0")+"-"+m[1].padStart(2,"0");}
        if(!dateValue){await bad("التاريخ غير صحيح. أدخله وحده بهذا الشكل: 25-11-2026.");return true;}
        const [yy,mm,dd]=dateValue.split("-").map(Number),check=new Date(Date.UTC(yy,mm-1,dd));
        if(check.getUTCFullYear()!==yy||check.getUTCMonth()!==mm-1||check.getUTCDate()!==dd){await bad("هذا التاريخ غير موجود. أعد إدخاله بصيغة يوم-شهر-سنة.");return true;}
        d._manual_date=dateValue;d._manual_stage="time";await setState(env,id,st.state,d);
        await send(env,chat,"🕒 <b>الخطوة الثانية: أدخل الوقت فقط</b>\\n━━━━━━━━━━━━━━━━━━\\nمثال: <code>04:30 PM</code>\\nAM = صباحاً، PM = مساءً. يمكنك أيضاً إدخال 16:30 بنظام 24 ساعة.\\nالتوقيت المعتمد: سوريا (Asia/Damascus).",{inline_keyboard:[[{text:"❌ إلغاء الإدخال اليدوي",callback_data:"adm_rwf_manual_cancel"}]]});return true;
      }
      if(d._manual_stage==="time"){
        const raw=normalizeDigits(value).trim().toUpperCase();let hour,minute,mt=raw.match(/^([0-9]{1,2}):([0-9]{2})\s*(AM|PM)$/);
        if(mt){hour=Number(mt[1]);minute=Number(mt[2]);if(hour<1||hour>12||minute>59){await bad("الوقت غير صحيح. مثال: 04:30 PM.");return true;}hour=(hour%12)+(mt[3]==="PM"?12:0);}
        else{mt=raw.match(/^([0-9]{1,2}):([0-9]{2})$/);if(!mt){await bad("أدخل الوقت فقط، مثال 04:30 PM أو 16:30.");return true;}hour=Number(mt[1]);minute=Number(mt[2]);if(hour>23||minute>59){await bad("الوقت غير صحيح. مثال: 04:30 PM.");return true;}}
        const iso=rafflePickerLocalIso(d._manual_date,hour,minute),target=step;
        if(target==="ends"&&Date.parse(iso)<=Date.parse(d.starts_at||"")){await bad("يجب أن يكون موعد نهاية البيع بعد بداية البيع. أعد إدخال الوقت أو التاريخ.");return true;}
        if(target==="starts"&&d.ends_at&&Date.parse(iso)>=Date.parse(d.ends_at)){await bad("يجب أن يكون موعد بداية البيع قبل نهاية البيع. أعد إدخال الوقت أو التاريخ.");return true;}
        d[target+"_at"]=iso;delete d._manual_time;delete d._manual_stage;delete d._manual_date;delete d._picker_stage;delete d._picker_date;delete d._picker_hour;
        if(d._return_to_review){delete d._return_to_review;await setState(env,id,"admin_raffle_wizard_review",d);const v=raffleWizardView("review",d);await send(env,chat,"✅ تم تحديث الموعد: <b>"+esc(rafflePickerLabel(iso))+"</b>\\n\\n"+v.text,v.keyboard);return true;}
        if(target==="starts"){d._picker_month=iso.slice(0,7);await next("ends");return true;}
        await next("channel");return true;
      }
      await bad("أدخل التاريخ أولاً، ثم أدخل الوقت في رسالة منفصلة.");return true;
    }
    if(step==="channel"){
      if(!/^@[A-Za-z0-9_]{5,32}$/.test(value)&&!/^-100\d{6,}$/.test(value)){await bad("أدخل معرف قناة صحيحاً مثل @MyChannel أو معرفاً رقمياً يبدأ بـ -100.");return true;}
      d.channel=value;await next("mode");return true;
    }
    if(step==="prize_rank"){
      const n=Number(normalizeDigits(value));
      if(!Number.isSafeInteger(n)||n<1||n>100){await bad("ترتيب الجائزة يجب أن يكون رقماً صحيحاً من 1 إلى 100.");return true;}
      const usedDraft=(d.prizes||[]).some(p=>Number(p.rank)===n);
      const existingPrize=d.raffle_id?await database(env).prepare("SELECT id FROM raffle_prizes WHERE raffle_id=? AND prize_rank=?").bind(Number(d.raffle_id),n).first():null;
      const existingCount=d.raffle_id?await database(env).prepare("SELECT COUNT(*) AS count FROM raffle_prizes WHERE raffle_id=?").bind(Number(d.raffle_id)).first():null;
      if((d.prizes||[]).length>=20||Number(existingCount?.count||0)>=20){await bad("يمكن إضافة 20 جائزة كحد أقصى للمسابقة الواحدة.");return true;}
      if(usedDraft||existingPrize){await bad("ترتيب الجائزة مستخدم بالفعل في هذه المسابقة. اختر ترتيباً آخر.");return true;}
      d.current_prize={rank:n};await next("prize_title");return true;
    }
    if(step==="prize_title"){if(!value||value.length>120){await bad("اسم الجائزة مطلوب وبحد أقصى 120 حرفاً.");return true;}d.current_prize={...(d.current_prize||{}),title:value};await next("prize_type");return true;}
    if(step==="prize_description"){if(value.length>500){await bad("وصف الجائزة يجب ألا يتجاوز 500 حرف.");return true;}d.current_prize={...(d.current_prize||{}),description:value};await next("prize_count");return true;}
    if(step==="prize_count"){
      const n=Number(normalizeDigits(value));if(!Number.isSafeInteger(n)||n<1||n>100){await bad("عدد الفائزين بهذه الجائزة يجب أن يكون من 1 إلى 100.");return true;}
      if(d.raffle_id){
        const campaign=await database(env).prepare("SELECT status,max_tickets_total FROM raffles WHERE id=?").bind(Number(d.raffle_id)).first();
        if(!campaign||campaign.status!=="draft"){await clearState(env,id);await send(env,chat,"⚠️ لم تعد المسابقة مسودة. أُلغيت إضافة الجائزة.");return true;}
        const current=await database(env).prepare("SELECT COALESCE(SUM(winner_count),0) AS total FROM raffle_prizes WHERE raffle_id=?").bind(Number(d.raffle_id)).first();
        if(Number(current?.total||0)+n>Number(campaign.max_tickets_total)){await bad("مجموع الفائزين لا يمكن أن يتجاوز الحد الإجمالي لتذاكر المسابقة.");return true;}
        try{
          await database(env).batch([
            database(env).prepare("INSERT INTO raffle_prizes(raffle_id,prize_rank,title,description,winner_count,prize_type) VALUES(?,?,?,?,?,?)").bind(Number(d.raffle_id),Number(d.current_prize.rank),d.current_prize.title,d.current_prize.description||"",n,d.current_prize.prize_type||"physical"),
            database(env).prepare("UPDATE raffles SET winner_count=(SELECT COALESCE(SUM(winner_count),0) FROM raffle_prizes WHERE raffle_id=?) WHERE id=? AND status='draft'").bind(Number(d.raffle_id),Number(d.raffle_id))
          ]);
        }catch{await bad("تعذرت إضافة الجائزة. تأكد أن ترتيبها غير مستخدم.");return true;}
        const rid=Number(d.raffle_id);await clearState(env,id);await log(env,"raffle_prize_added","raffle_id="+rid+";rank="+d.current_prize.rank+";count="+n+";admin="+id);
        const view=await raffleCampaignView(env,rid);await send(env,chat,"✅ تمت إضافة الجائزة خطوة بخطوة.\n\n"+view.text,view.keyboard);return true;
      }
      const prizes=[...(d.prizes||[]),{...(d.current_prize||{}),winner_count:n}];const totalWinners=prizes.reduce((s,p)=>s+Number(p.winner_count||0),0);
      if(totalWinners>d.total){await bad("مجموع الفائزين لا يمكن أن يتجاوز الحد الإجمالي لتذاكر المسابقة.");return true;}
      d.prizes=prizes;delete d.current_prize;await next("prizes");return true;
    }
    return false;
  }
  if(st.state==="admin_raffle_manual_draw_ticket" && admin && text){
    const d={...(st.data||{})},code=String(text).trim().toUpperCase(),used=new Set((d.winners||[]).map(w=>Number(w.ticketId)));
    if(!/^[A-Z0-9-]{6,40}$/.test(code)){await send(env,chat,"⚠️ أدخل رمز التذكرة كما هو تماماً.");return true;}
    const ticket=await database(env).prepare("SELECT id,telegram_id,ticket_number FROM raffle_tickets WHERE raffle_id=? AND ticket_number=? AND is_test=0 AND ticket_type='paid'").bind(Number(d.raffle_id),code).first();
    if(!ticket||used.has(Number(ticket.id))){await send(env,chat,"⚠️ التذكرة غير موجودة أو غير مؤهلة أو سبق اختيارها. أرسل رمز تذكرة أخرى.");return true;}
    if(Number(d.prevent_repeat_winners??1)===1&&(d.winners||[]).some(w=>String(w.telegramId)===String(ticket.telegram_id))){await send(env,chat,"⚠️ منع تكرار الفائزين مفعّل. هذا المشترك اختير سابقاً؛ أرسل تذكرة لمشترك آخر.");return true;}
    const slot=(d.slots||[])[Number(d.winners?.length||0)];
    if(!slot){await clearState(env,id);await send(env,chat,"⚠️ انتهت قائمة الجوائز. ابدأ التحديد الإداري من جديد.");return true;}
    d.winners=[...(d.winners||[]),{ticketId:Number(ticket.id),telegramId:String(ticket.telegram_id),ticketNumber:String(ticket.ticket_number),prizeId:Number(slot.prizeId),prizeRank:Number(slot.prizeRank),prizeTitle:String(slot.prizeTitle)}];
    if(d.winners.length<d.slots.length){
      await setState(env,id,"admin_raffle_manual_draw_ticket",d);
      const next=d.slots[d.winners.length];
      await send(env,chat,"✅ تم تسجيل الاختيار "+d.winners.length+" من "+d.slots.length+".\nالجائزة التالية: <b>"+esc(next.prizeTitle)+"</b>\nأرسل رمز التذكرة الفائزة التالية:",{inline_keyboard:[[{text:"❌ إلغاء التحديد",callback_data:"adm_raffle_manual_cancel"}]]});return true;
    }
    await setState(env,id,"admin_raffle_manual_draw_review",d);
    const summary=d.winners.map((w,i)=>(i+1)+". "+esc(w.prizeTitle)+" — <code>"+esc(w.ticketNumber)+"</code> — <code>"+esc(w.telegramId)+"</code>").join("\n");
    await send(env,chat,"🧾 <b>مراجعة الفائزين قبل التثبيت</b>\n━━━━━━━━━━━━━━━━━━\n"+summary+"\n\nطريقة الاختيار: <b>تحديد إداري معلن</b> وليس سحباً عشوائياً. لن تُثبت النتيجة قبل التأكيد.",{inline_keyboard:[[{text:"✅ تثبيت النتيجة",callback_data:"adm_raffle_manual_confirm"},{text:"❌ إلغاء",callback_data:"adm_raffle_manual_cancel"}]]});return true;
  }
  if(st.state==="admin_digital_code_input" && admin && text){
    const code=String(text).trim();if(code.length<4||code.length>500){await send(env,chat,"⚠️ طول الكود يجب أن يكون بين 4 و500 حرفاً.");return true;}
    const duplicate=await database(env).prepare("SELECT id FROM digital_prize_inventory WHERE payload_fingerprint=? LIMIT 1").bind(await sha256Hex(code)).first();
    if(duplicate){await send(env,chat,"⚠️ هذا الكود موجود مسبقاً ولن نضيفه مرة ثانية.");return true;}
    const encryptedPayload=await encryptDigitalPrizeCode(env,code);
    const fingerprint=await sha256Hex(code.trim());
    await setState(env,id,"admin_digital_code_review",{prize_id:Number(st.data?.prize_id),prize_title:st.data?.prize_title,encrypted_payload:encryptedPayload,fingerprint});
    await send(env,chat,"🧾 <b>مراجعة الكود — خطوة 2</b>\nالجائزة: <b>"+esc(st.data?.prize_title||"")+"</b>\nالكود: <code>"+esc(code.length>8?code.slice(0,3)+"••••"+code.slice(-3):"••••")+"</code>\nتم تشفيره قبل حفظ جلسة المراجعة، ولن يظهر مجدداً بعد التسليم.",{inline_keyboard:[[{text:"✅ تأكيد الحفظ",callback_data:"adm_digital_code_confirm"}],[{text:"❌ إلغاء",callback_data:"adm_digital_cancel"}]]});return true;
  }
  if(st.state==="prize_claim_input" && text){
    const entitlementId=Number(st.data?.entitlement_id),details=String(text).trim();
    if(!details||details.length>1500){await send(env,chat,"⚠️ أرسل بيانات المطالبة بحد أقصى 1,500 حرف.");return true;}
    const owned=await database(env).prepare("SELECT id,title_snapshot,status FROM winner_prize_entitlements WHERE id=? AND telegram_id=?").bind(entitlementId,String(id)).first();
    if(!owned||owned.status!=="pending_claim"){await clearState(env,id);await send(env,chat,"⚠️ لم تعد هذه الجائزة متاحة للمطالبة.");return true;}
    try{
      await database(env).batch([
        database(env).prepare("INSERT INTO prize_claims(entitlement_id,telegram_id,claim_data_json,status,submitted_at) SELECT ?,?,?, 'submitted',? WHERE EXISTS(SELECT 1 FROM winner_prize_entitlements WHERE id=? AND telegram_id=? AND status='pending_claim')").bind(entitlementId,String(id),JSON.stringify({details}),now(),entitlementId,String(id)),
        database(env).prepare("UPDATE winner_prize_entitlements SET status='claim_submitted',updated_at=? WHERE id=? AND telegram_id=? AND status='pending_claim' AND EXISTS(SELECT 1 FROM prize_claims WHERE entitlement_id=? AND telegram_id=?)").bind(now(),entitlementId,String(id),entitlementId,String(id))
      ]);
    }catch(e){await send(env,chat,"⚠️ تعذر تسجيل المطالبة. تحقق من جوائزك قبل إعادة المحاولة.");return true;}
    await clearState(env,id);await log(env,"prize_claim_submitted","entitlement="+entitlementId+";user="+id);
    await send(env,chat,"✅ تم إرسال مطالبتك بالجائزة <b>"+esc(owned.title_snapshot)+"</b>. ستراجع الإدارة بياناتك وتتابع التسليم.",{inline_keyboard:[[{text:"🎁 جوائزي",callback_data:"my_prizes"}],[{text:"🏠 الرئيسية",callback_data:"home"}]]});return true;
  }
  
if(st.state==="admin_raffle_filter_date" && admin && text){
 const raw=normalizeDigits(String(text).trim()),parts=raw.split(/\s+(?:إلى|الى|to|\.\.)\s+/i),from=parts[0],to=parts[1]||parts[0];
 const valid=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
 if(parts.length>2||!valid(from)||!valid(to)||from>to){await send(env,chat,"⚠️ التاريخ غير صالح. استخدم YYYY-MM-DD أو فترة من تاريخ إلى تاريخ.");return true;}
 const d=st.data||{mode:"active",search:"",filters:{}},f={...(d.filters||{}),date:"range",date_from:from,date_to:to};d.filters=f;await setState(env,id,"admin_raffle_filters",d);const v=raffleAdminFilterMenu(d);await send(env,chat,"✅ تم حفظ الفترة الزمنية.\n\n"+v.text,v.keyboard);return true;
}
if(st.state==="admin_raffle_search" && admin && text){const query=String(text).trim().slice(0,80),filters=st.data?.filters||{};await clearState(env,id);const v=await raffleAdminView(env,"all",query,filters);await send(env,chat,v.text,v.keyboard);return true;}
   if(st.state==="admin_prize_delivery_note" && admin && text){
    const entitlementId=Number(st.data?.entitlement_id),reference=String(text).trim();
    if(!reference||reference.length>500){await send(env,chat,"⚠️ أدخل مرجع التسليم أو ملاحظته بحد أقصى 500 حرف.");return true;}
    const ent=await database(env).prepare("SELECT telegram_id,title_snapshot,status FROM winner_prize_entitlements WHERE id=?").bind(entitlementId).first();
    if(!ent||ent.status!=="processing"){await clearState(env,id);await send(env,chat,"⚠️ لم تعد الجائزة في مرحلة التجهيز.");return true;}
    await database(env).batch([
      database(env).prepare("UPDATE prize_deliveries SET delivery_method='manual',delivery_reference=?,delivered_by=?,delivered_at=?,status='delivered',notes=? WHERE entitlement_id=? AND status IN ('pending','ready')").bind(reference,String(id),now(),reference,entitlementId),
      database(env).prepare("UPDATE winner_prize_entitlements SET status='delivered',updated_at=? WHERE id=? AND status='processing' AND EXISTS(SELECT 1 FROM prize_deliveries WHERE entitlement_id=? AND status='delivered')").bind(now(),entitlementId,entitlementId)
    ]);
    await clearState(env,id);await send(env,ent.telegram_id,"🎉 <b>تم تسليم جائزتك!</b>\nالجائزة: <b>"+esc(ent.title_snapshot)+"</b>\nشكراً لثقتك بسوريا كاش.");
    await log(env,"prize_delivery_confirmed","entitlement="+entitlementId+";admin="+id);const rr=await database(env).prepare("SELECT raffle_id FROM winner_prize_entitlements WHERE id=?").bind(entitlementId).first();if(rr?.raffle_id)await maybeAutoArchiveRaffle(env,rr.raffle_id,id);
    const v=await adminPrizeClaimsView(env);await send(env,chat,"✅ تم تسجيل التسليم وإبلاغ الفائز.\n\n"+v.text,v.keyboard);return true;
  }
  if(st.state==="raffle_buy_quantity" && text){
    const rid=Number(st.data?.raffle_id),qty=Number(normalizeDigits(String(text).trim()));
    const r=await database(env).prepare("SELECT title,ticket_price_points,max_tickets_per_user,max_tickets_total,genuine_tickets_sold,status,starts_at,ends_at FROM raffles WHERE id=?").bind(rid).first();
    if(!r||r.status!=="published"||!r.starts_at||!r.ends_at||Date.parse(r.starts_at)>Date.now()||Date.parse(r.ends_at)<=Date.now()||(await setting(env,"raffles_enabled","0"))!=="1"||(await setting(env,"raffle_ticket_sales_enabled","0"))!=="1"){await clearState(env,id);await send(env,chat,"⚠️ لم تعد المبيعات متاحة لهذه المسابقة.",actionBar(lang,{back:"raffles_list",cancel:false,includeHome:true}));return true;}
    if(!Number.isSafeInteger(qty)||qty<1||qty>100){await send(env,chat,"⚠️ أدخل عدداً صحيحاً من 1 إلى 100.",actionBar(lang,{back:"raffles_list",cancel:true,includeHome:true}));return true;}
    const mine=await database(env).prepare("SELECT COUNT(*) AS n FROM raffle_tickets WHERE raffle_id=? AND telegram_id=? AND is_test=0 AND ticket_type='paid'").bind(rid,String(id)).first();
    const balance=await database(env).prepare("SELECT cached_balance FROM points_accounts WHERE telegram_id=?").bind(String(id)).first();
    const total=qty*Number(r.ticket_price_points);
    if(qty+Number(mine?.n||0)>Number(r.max_tickets_per_user)||qty+Number(r.genuine_tickets_sold||0)>Number(r.max_tickets_total)){await send(env,chat,"⚠️ العدد المطلوب يتجاوز الحد المتبقي لك أو للمسابقة. المتاح لك: "+Math.max(0,Math.min(Number(r.max_tickets_per_user)-Number(mine?.n||0),Number(r.max_tickets_total)-Number(r.genuine_tickets_sold||0)))+" تذكرة.",actionBar(lang,{back:"raffles_list",cancel:true,includeHome:true}));return true;}
    if(!Number.isSafeInteger(total)||Number(balance?.cached_balance||0)<total){await send(env,chat,"⚠️ رصيدك لا يكفي. إجمالي المطلوب: "+fmt(total)+" نقطة.",actionBar(lang,{back:"my_points",cancel:true,includeHome:true}));return true;}
    const d={raffle_id:rid,count:qty,total,request_key:crypto.randomUUID()};
    await setState(env,id,"raffle_buy_review",d);
    await send(env,chat,"🧾 <b>مراجعة شراء التذاكر</b>\n━━━━━━━━━━━━━━━━━━\nالمسابقة: <b>"+esc(r.title)+"</b>\nعدد التذاكر: <b>"+fmt(qty)+"</b>\nسعر التذكرة: <b>"+fmt(r.ticket_price_points)+" نقطة</b>\nالإجمالي: <b>"+fmt(total)+" نقطة</b>\nرصيدك الحالي: <b>"+fmt(balance?.cached_balance||0)+" نقطة</b>\nالرصيد بعد الشراء: <b>"+fmt(Number(balance?.cached_balance||0)-total)+" نقطة</b>\n\nلن يتم الخصم إلا بعد التأكيد.",{inline_keyboard:[[{text:"✅ تأكيد الشراء",callback_data:"raffle_buy_confirm"},{text:"❌ إلغاء",callback_data:"raffle_buy_cancel"}]]});return true;
  }
  if(st.state==="admin_raffle_edit_datetime" && admin && text){
    const d=st.data||{},rid=Number(d.raffle_id),field=String(d.field||""),row=await database(env).prepare("SELECT * FROM raffles WHERE id=?").bind(rid).first();
    if(!row||!["draft","published"].includes(row.status)||await raffleHasFinalDraw(env,rid)||(field==="starts"&&row.status!=="draft")){await clearState(env,id);await send(env,chat,"⚠️ لا يمكن تعديل هذا الموعد في حالة المسابقة الحالية.");return true;}
    const bad=async msg=>send(env,chat,"⚠️ "+msg,{inline_keyboard:[[{text:"❌ إلغاء",callback_data:"adm_raffle_edit_cancel_"+rid}]]});
    if(d.stage==="date"){
      const raw=normalizeDigits(String(text).trim());let m=raw.match(/^([0-9]{4})-([0-9]{2})-([0-9]{2})$/),dateValue=null;
      if(m)dateValue=m[1]+"-"+m[2]+"-"+m[3];
      else{m=raw.match(/^([0-9]{1,2})-([0-9]{1,2})-([0-9]{4})$/);if(m)dateValue=m[3]+"-"+m[2].padStart(2,"0")+"-"+m[1].padStart(2,"0");}
      if(!dateValue)return bad("أدخل التاريخ وحده بصيغة 25-11-2026.");
      const [yy,mm,dd]=dateValue.split("-").map(Number),check=new Date(Date.UTC(yy,mm-1,dd));
      if(check.getUTCFullYear()!==yy||check.getUTCMonth()!==mm-1||check.getUTCDate()!==dd)return bad("التاريخ غير موجود. أعد إدخاله بصيغة يوم-شهر-سنة.");
      d.date=dateValue;d.stage="time";await setState(env,id,"admin_raffle_edit_datetime",d);
      await send(env,chat,"🕒 <b>الخطوة الثانية: أدخل الوقت فقط</b>\nمثال: <code>04:30 PM</code> أو <code>16:30</code>\nAM صباحاً، PM مساءً. التوقيت سوريا (Asia/Damascus).",{inline_keyboard:[[{text:"❌ إلغاء",callback_data:"adm_raffle_edit_cancel_"+rid}]]});return true;
    }
    if(d.stage==="time"){
      const raw=normalizeDigits(String(text).trim()).toUpperCase();let hour,minute,mt=raw.match(/^([0-9]{1,2}):([0-9]{2})\s*(AM|PM)$/);
      if(mt){hour=Number(mt[1]);minute=Number(mt[2]);if(hour<1||hour>12||minute>59)return bad("الوقت غير صحيح. مثال 04:30 PM.");hour=(hour%12)+(mt[3]==="PM"?12:0);}
      else{mt=raw.match(/^([0-9]{1,2}):([0-9]{2})$/);if(!mt)return bad("أدخل الوقت فقط مثل 04:30 PM أو 16:30.");hour=Number(mt[1]);minute=Number(mt[2]);if(hour>23||minute>59)return bad("الوقت غير صحيح.");}
      const iso=rafflePickerLocalIso(d.date,hour,minute),other=field==="starts"?row.ends_at:row.starts_at;
      if(!Number.isFinite(Date.parse(iso))||Date.parse(iso)<=Date.now()&&field==="ends"||Date.parse(iso)>=Date.parse(other||""))return bad(field==="ends"?"يجب أن تكون نهاية البيع مستقبلاً وبعد بدايته.":"يجب أن تكون بداية البيع قبل نهايته.");
      const result=await database(env).prepare("UPDATE raffles SET "+(field==="starts"?"starts_at":"ends_at")+"=? WHERE id=? AND status IN ('draft','published') AND NOT EXISTS(SELECT 1 FROM raffle_draws WHERE raffle_id=? AND status='finalized')").bind(iso,rid,rid).run();
      if(!result.meta?.changes){await clearState(env,id);await send(env,chat,"⚠️ تغيرت حالة المسابقة ولم يُحفظ الموعد.");return true;}
      await database(env).prepare("INSERT INTO raffle_audit(raffle_id,admin_id,action,private_details) VALUES(?,?,?,?)").bind(rid,String(id),"schedule_updated",JSON.stringify({field,old:row[field+"_at"],new:iso})).run();
      await clearState(env,id);const v=await raffleCampaignView(env,rid);await send(env,chat,"✅ تم تحديث الموعد: <b>"+esc(rafflePickerLabel(iso))+"</b>"+(row.status==="published"?"\n👁 عاين الإعلان ثم أكد تطبيق التغيير من شاشة التحكم بعناصر الإعلان.":"")+"\n\n"+v.text,v.keyboard);return true;
    }
    return bad("انتهت خطوة إدخال الموعد. أعد المحاولة.");
  }
  if(st.state==="admin_raffle_prize_edit_field" && admin && text){
    const d=st.data||{},pid=Number(d.prize_id),rid=Number(d.raffle_id),field=String(d.field||""),value=String(text).trim();
    const p=await database(env).prepare("SELECT p.*,r.status,r.max_tickets_total FROM raffle_prizes p JOIN raffles r ON r.id=p.raffle_id WHERE p.id=? AND p.raffle_id=?").bind(pid,rid).first();
    if(!p||!["draft","published"].includes(p.status)||await raffleHasFinalDraw(env,rid)){await clearState(env,id);await send(env,chat,"⚠️ لا يمكن تعديل الجائزة بعد تثبيت السحب.");return true;}
    const cfg={title:{column:"title",max:120,valid:v=>!!v},description:{column:"description",max:500,valid:v=>v.length<=500},rank:{column:"prize_rank",parse:v=>Number(normalizeDigits(v)),valid:v=>Number.isSafeInteger(v)&&v>=1&&v<=100},count:{column:"winner_count",parse:v=>Number(normalizeDigits(v)),valid:v=>Number.isSafeInteger(v)&&v>=1&&v<=100}}[field];
    const parsed=cfg?.parse?cfg.parse(value):value;
    if(!cfg||value.length>(cfg.max||20)||!cfg.valid(parsed)){await send(env,chat,"⚠️ القيمة غير صالحة. أعد إدخالها.");return true;}
    if(field==="rank"){const dup=await database(env).prepare("SELECT id FROM raffle_prizes WHERE raffle_id=? AND prize_rank=? AND id<>?").bind(rid,parsed,pid).first();if(dup){await send(env,chat,"⚠️ ترتيب الجائزة مستخدم. اختر رقماً آخر.");return true;}}
    if(field==="count"){
      const total=await database(env).prepare("SELECT COALESCE(SUM(winner_count),0) AS n FROM raffle_prizes WHERE raffle_id=? AND id<>?").bind(rid,pid).first();
      if(Number(total?.n||0)+parsed>Number(p.max_tickets_total)){await send(env,chat,"⚠️ مجموع الفائزين لا يمكن أن يتجاوز الحد الإجمالي للتذاكر.");return true;}
      if(p.prize_type==="digital"){const inv=await database(env).prepare("SELECT COUNT(*) AS n FROM digital_prize_inventory WHERE prize_id=? AND status='available'").bind(pid).first();if(Number(inv?.n||0)<parsed){await send(env,chat,"⚠️ مخزون الأكواد الرقمية المتاح ("+fmt(inv?.n||0)+") أقل من عدد الفائزين المطلوب.");return true;}}
    }
    const old=p[cfg.column],res=await database(env).prepare("UPDATE raffle_prizes SET "+cfg.column+"=? WHERE id=? AND raffle_id=? AND EXISTS(SELECT 1 FROM raffles WHERE id=? AND status IN ('draft','published')) AND NOT EXISTS(SELECT 1 FROM raffle_draws WHERE raffle_id=? AND status='finalized')").bind(parsed,pid,rid,rid,rid).run();
    if(!res.meta?.changes){await clearState(env,id);await send(env,chat,"⚠️ لم يتم حفظ التعديل.");return true;}
    await database(env).prepare("UPDATE raffles SET winner_count=(SELECT COALESCE(SUM(winner_count),0) FROM raffle_prizes WHERE raffle_id=?) WHERE id=?").bind(rid,rid).run();
    await database(env).prepare("INSERT INTO raffle_audit(raffle_id,admin_id,action,private_details) VALUES(?,?,?,?)").bind(rid,String(id),"prize_updated",JSON.stringify({prize_id:pid,field,old:String(old),new:String(parsed)})).run();
    await clearState(env,id);const v=await raffleCampaignView(env,rid);await send(env,chat,"✅ تم تعديل الجائزة وحفظ التغيير."+(p.status==="published"?"\n👁 عاين الإعلان ثم أكد تطبيق التغييرات من شاشة التحكم بعناصر الإعلان.":"")+"\n\n"+v.text,v.keyboard);return true;
  }
  if(st.state==="admin_raffle_edit_field" && admin && text){
    const d=st.data||{},rid=Number(d.raffle_id),field=String(d.field||""),value=String(text).trim();
    const row=await database(env).prepare("SELECT * FROM raffles WHERE id=?").bind(rid).first();
    if(!row||!["draft","published"].includes(row.status)||await raffleHasFinalDraw(env,rid)||(row.status==="published"&&field==="channel")){await clearState(env,id);await send(env,chat,"⚠️ لا يمكن تعديل هذه المسابقة بعد تثبيت السحب، ولا يمكن نقل إعلان منشور إلى قناة أخرى من هذه الشاشة.");return true;}
    const cfg={
      title:{column:"title",label:"العنوان",max:120,valid:v=>!!v},
      description:{column:"description",label:"الوصف",max:800,valid:v=>v.length<=800},
      price:{column:"ticket_price_points",label:"سعر التذكرة",parse:v=>Number(normalizeDigits(v)),valid:v=>Number.isSafeInteger(v)&&v>0&&v<=1e12},
      total:{column:"max_tickets_total",label:"الحد الإجمالي",parse:v=>Number(normalizeDigits(v)),valid:v=>Number.isSafeInteger(v)&&v>=1&&v<=1e6},
      per_user:{column:"max_tickets_per_user",label:"حد اللاعب",parse:v=>Number(normalizeDigits(v)),valid:v=>Number.isSafeInteger(v)&&v>=1&&v<=1e6},
      channel:{column:"channel_id",label:"القناة",max:80,valid:v=>/^@[A-Za-z0-9_]{5,32}$/.test(v)||/^-100\d{6,}$/.test(v)}
    }[field];
    if(!cfg){await clearState(env,id);return true;}
    const parsed=cfg.parse?cfg.parse(value):value;
    if((cfg.max&&value.length>cfg.max)||!cfg.valid(parsed)){await send(env,chat,"⚠️ قيمة "+cfg.label+" غير صالحة. أعد إدخالها.",{inline_keyboard:[[{text:"❌ إلغاء",callback_data:"adm_raffle_edit_cancel_"+rid}]]});return true;}
    if(field==="total"){
      const sold=await database(env).prepare("SELECT COUNT(*) AS n FROM raffle_tickets WHERE raffle_id=? AND is_test=0 AND ticket_type='paid'").bind(rid).first();
      if(parsed<Number(sold?.n||0)){await send(env,chat,"⚠️ لا يمكن خفض الحد عن عدد التذاكر المباعة: "+fmt(sold?.n||0));return true;}
    }
    if(field==="per_user"){
      const maxMine=await database(env).prepare("SELECT COALESCE(MAX(n),0) AS n FROM (SELECT COUNT(*) AS n FROM raffle_tickets WHERE raffle_id=? AND is_test=0 AND ticket_type='paid' GROUP BY telegram_id)").bind(rid).first();
      if(parsed<Number(maxMine?.n||0)){await send(env,chat,"⚠️ لا يمكن خفض حد اللاعب عن أكبر كمية اشتراها مشارك واحد: "+fmt(maxMine?.n||0));return true;}
    }
    const oldValue=row[cfg.column],stored=String(parsed);
    const result=await database(env).prepare("UPDATE raffles SET "+cfg.column+"=? WHERE id=? AND status IN ('draft','published') AND NOT EXISTS(SELECT 1 FROM raffle_draws WHERE raffle_id=? AND status='finalized')").bind(stored,rid,rid).run();
    if(!result.meta?.changes){await clearState(env,id);await send(env,chat,"⚠️ تغيرت حالة المسابقة ولم يُحفظ التعديل.");return true;}
    await database(env).prepare("INSERT INTO raffle_audit(raffle_id,admin_id,action,private_details) VALUES(?,?,?,?)").bind(rid,String(id),"field_updated",JSON.stringify({field,old:String(oldValue??""),new:stored})).run();
    await clearState(env,id);
    const view=await raffleCampaignView(env,rid);await send(env,chat,"✅ تم تعديل "+cfg.label+"."+(row.status==="published"?"\n👁 عاين الإعلان ثم أكد تطبيق التغيير من شاشة التحكم بعناصر الإعلان.":"")+"\n\n"+view.text,view.keyboard);return true;
  }
  if(st.state==="admin_raffle_footer" && admin && text){
    const rid=Number(st.data?.raffle_id),value=String(text).trim(),row=await database(env).prepare("SELECT * FROM raffles WHERE id=?").bind(rid).first();
    if(!row||!["draft","published"].includes(row.status)||await raffleHasFinalDraw(env,rid)||value.length>500){await send(env,chat,"⚠️ النص غير صالح أو المسابقة لم تعد قابلة للتعديل. أعد المحاولة.");return true;}
    const cfg=raffleAnnouncementConfig(row);cfg.footer=value==="-"?"":value;
    await database(env).prepare("UPDATE raffles SET announcement_template=? WHERE id=? AND status IN ('draft','published')").bind(packRaffleAnnouncementConfig(cfg),rid).run();
    await database(env).prepare("INSERT INTO raffle_audit(raffle_id,admin_id,action,private_details) VALUES(?,?,?,?)").bind(rid,String(id),"announcement_footer_updated","length="+cfg.footer.length).run();
    await clearState(env,id);const v=await raffleCampaignView(env,rid);await send(env,chat,"✅ تم حفظ النص الإضافي. عاين الإعلان ثم أكد تطبيقه.",v.keyboard);return true;
  }
  if(st.state==="admin_raffle_template" && admin && text){
    const rid=Number(st.data?.raffle_id),template=String(text).trim(),row=await database(env).prepare("SELECT * FROM raffles WHERE id=?").bind(rid).first();
    if(!row||!["draft","published"].includes(row.status)||await raffleHasFinalDraw(env,rid)||template.length>3500){await send(env,chat,"⚠️ النص أطول من 3,500 حرف أو أن المسابقة لم تعد قابلة للتعديل. أعد الإرسال.",{inline_keyboard:[[{text:"⬅️ رجوع",callback_data:"adm_raffle_view_"+rid}]]});return true;}
    const cfg=raffleAnnouncementConfig(row);cfg.template=template;await database(env).prepare("UPDATE raffles SET announcement_template=? WHERE id=? AND status IN ('draft','published')").bind(packRaffleAnnouncementConfig(cfg),rid).run();
    await clearState(env,id);await log(env,"raffle_announcement_template","raffle_id="+rid+";admin="+id+";chars="+template.length);
    const view=await raffleCampaignView(env,rid);await send(env,chat,"✅ تم حفظ نص الإعلان. أعد معاينته قبل النشر.\n\n"+view.text,view.keyboard);return true;
  }
  if(st.state==="admin_raffle_prize" && admin && text){
    const rid=Number(st.data?.raffle_id),p=text.split("|").map(x=>x.trim()),rank=Number(normalizeDigits(p[0]||"")),title=p[1]||"",description=p[2]||"",count=Number(normalizeDigits(p[3]||"")),campaign=await database(env).prepare("SELECT status FROM raffles WHERE id=?").bind(rid).first();
    if(!campaign||campaign.status!=="draft"||p.length!==4||!Number.isSafeInteger(rank)||rank<1||rank>100||!title||title.length>120||description.length>500||!Number.isSafeInteger(count)||count<1||count>100){await send(env,chat,"⚠️ بيانات الجائزة غير صالحة أو المسابقة لم تعد مسودة. أعد الإرسال.",{inline_keyboard:[[{text:"⬅️ رجوع",callback_data:"adm_raffle_view_"+rid}]]});return true;}
    try{await database(env).prepare("INSERT INTO raffle_prizes(raffle_id,prize_rank,title,description,winner_count) VALUES(?,?,?,?,?)").bind(rid,rank,title,description,count).run();await database(env).prepare("UPDATE raffles SET winner_count=(SELECT COALESCE(SUM(winner_count),0) FROM raffle_prizes WHERE raffle_id=?) WHERE id=? AND status='draft'").bind(rid,rid).run();}catch{await send(env,chat,"⚠️ تعذرت إضافة الجائزة. تأكد أن ترتيبها غير مستخدم.",{inline_keyboard:[[{text:"⬅️ رجوع",callback_data:"adm_raffle_view_"+rid}]]});return true;}
    await clearState(env,id);await log(env,"raffle_prize_added","raffle_id="+rid+";rank="+rank+";count="+count+";admin="+id);const v=await raffleCampaignView(env,rid);await send(env,chat,"✅ تمت إضافة الجائزة.\n\n"+v.text,v.keyboard);return true;
  }

  if(st.state==="operation_search"){
    if(!text)return false;
    await clearState(env,id);
    const view=await searchOperationView(env,id,text,lang);
    await send(env,chat,view.text,view.keyboard);
    return true;
  }



  if(st.state==="points_promo_redeem_input" && text){
    const retryKeyboard={inline_keyboard:[
      [{text:lang==="en"?"Try again":"إعادة المحاولة",callback_data:"points_promo_start"}],
      [{text:lang==="en"?"My points":"محفظة النقاط",callback_data:"my_points"}]
    ]};
    let res;
    try {
      res=await redeemPointsPromoCode(env,id,text);
    } catch(e) {
      console.error("Points promo redemption failed", {user_id:String(id),error:String(e?.message||e).slice(0,240)});
      await send(env,chat,lang==="en"
        ?"⚠️ We couldn't process this code due to a temporary error. Your code entry is still active; please try again."
        :"⚠️ تعذر معالجة الكود بسبب خطأ مؤقت. لم ننهِ جلسة الإدخال؛ أعد إرسال الكود للمحاولة مرة أخرى.",retryKeyboard);
      return true;
    }
    await clearState(env,id);
    if(res.ok){
      await send(env,chat,lang==="en"?"🎉 <b>Promo code redeemed!</b>\n⭐ <b>"+fmt(res.points)+" points</b> have been added to your wallet.":"🎉 <b>تم تفعيل الكود بنجاح!</b>\n⭐ تمت إضافة <b>"+fmt(res.points)+" نقطة</b> إلى محفظتك.",actionBar(lang,{back:"my_points",cancel:false,includeHome:true}));
    }else{
      await send(env,chat,"⚠️ "+esc(res.error),{inline_keyboard:[[ {text:lang==="en"?"Try another code":"إدخال كود آخر",callback_data:"points_promo_start"} ],[ {text:lang==="en"?"My points":"محفظة النقاط",callback_data:"my_points"} ]]});
    }
    return true;
  }

  if (st.state === "admin_payout_method_name" && admin && text) {
    const name=String(text).trim();if(name.length<2||name.length>60){await send(env,chat,"⚠️ الاسم بين 2 و60 حرفاً.");return true;}
    await setState(env,id,"admin_payout_method_instructions",{...(st.data||{}),name});await send(env,chat,"أرسل تعليمات وسيلة الاستلام (أرسل — إن لم توجد).",{inline_keyboard:[[{text:"❌ إلغاء",callback_data:"adm_payout_cancel"}]]});return true;
  }
  if (st.state === "admin_payout_method_instructions" && admin && text) {
    const d=st.data||{},instructions=String(text).trim()==="—"?"":String(text).trim();if(instructions.length>700){await send(env,chat,"⚠️ الحد الأقصى 700 حرف.");return true;}
    await setState(env,id,d.method_id?"admin_payout_method_edit_review":"admin_payout_method_review",{...d,name:d.name,instructions});await send(env,chat,"🧾 <b>مراجعة الوسيلة</b>\n"+esc(d.name)+"\n"+esc(instructions||"لا توجد تعليمات"),{inline_keyboard:[[{text:d.method_id?"✅ تأكيد التعديل":"✅ تأكيد الإضافة",callback_data:d.method_id?"adm_payout_method_edit_confirm":"adm_payout_method_confirm"}],[{text:"❌ إلغاء",callback_data:"adm_payout_cancel"}]]});return true;
  }
  if (st.state === "points_redeem_amount" && text) {
    const points=Number(normalizeDigits(text));
    const rate=Number(await setting(env,"points_per_currency_unit","0"));
    const minimum=Number(await setting(env,"points_min_redemption","0"));
    const maximum=Number(await setting(env,"points_max_redemption","0"));
    if ((await setting(env,"points_redemption_enabled","0"))!=="1" || !Number.isSafeInteger(rate)||rate<=0||!Number.isSafeInteger(minimum)||minimum<=0||!Number.isSafeInteger(maximum)||maximum<0) {
      await clearState(env,id); await send(env,chat,"⚠️ خدمة استبدال النقاط غير مهيأة حالياً. يرجى مراجعة الإدارة.",actionBar(lang,{back:"my_points",cancel:false,includeHome:true})); return true;
    }
    if(!Number.isSafeInteger(points)||points<=0||points>1000000000000||points<minimum||(maximum>0&&points>maximum)) {
      await send(env,chat,"⚠️ أدخل عدداً صحيحاً من النقاط ضمن الحدود المحددة. الحد الأدنى: <b>"+fmt(minimum)+"</b>"+(maximum>0?"\nالحد الأعلى: <b>"+fmt(maximum)+"</b>":"")+".",actionBar(lang,{back:"my_points",cancel:true,includeHome:true})); return true;
    }
    const acc=await database(env).prepare("SELECT cached_balance FROM points_accounts WHERE telegram_id=?").bind(String(id)).first();
    const balance=Number(acc?.cached_balance||0);
    if(points>balance){await send(env,chat,"⚠️ رصيدك الحالي لا يكفي. رصيدك المتاح: <b>"+fmt(balance)+" نقطة</b>.",actionBar(lang,{back:"my_points",cancel:true,includeHome:true}));return true;}
    const payout=Math.floor(points/rate);
    if(!Number.isSafeInteger(payout)||payout<=0){await send(env,chat,"⚠️ عدد النقاط لا ينتج عنه مبلغ تحويل صالح وفق سعر التحويل الحالي.");return true;}
    await setState(env,id,"points_redeem_details",{...(st.data||{}),points_amount:points,rate_snapshot:rate,payout_amount:payout});
    await send(env,chat,"💳 <b>بيانات الاستلام — "+esc(st.data?.payout_method_name||"شام كاش")+"</b>\n"+esc(st.data?.payout_method_instructions||"أرسل بيانات الحساب أو الهاتف.")+"\nأرسل بياناتك لهذه الوسيلة.",actionBar(lang,{back:"my_points",cancel:true,includeHome:true}));
    return true;
  }
  if (st.state === "points_redeem_details" && text) {
    const details=String(text).trim(),d=st.data||{};
    if(details.length<5||details.length>300){await send(env,chat,"⚠️ بيانات الاستلام يجب أن تكون بين 5 و300 حرف. أعد إرسالها بشكل صحيح.");return true;}
    const rate=Number(await setting(env,"points_per_currency_unit","0")),minimum=Number(await setting(env,"points_min_redemption","0")),maximum=Number(await setting(env,"points_max_redemption","0"));
    const balanceRow=await database(env).prepare("SELECT cached_balance FROM points_accounts WHERE telegram_id=?").bind(String(id)).first();
    const balance=Number(balanceRow?.cached_balance||0),points=Number(d.points_amount);
    if((await setting(env,"points_redemption_enabled","0"))!=="1"||!Number.isSafeInteger(rate)||rate<=0||rate!==Number(d.rate_snapshot)||!Number.isSafeInteger(minimum)||points<minimum||!Number.isSafeInteger(maximum)||maximum<0||(maximum>0&&points>maximum)||points>balance){
      await clearState(env,id);await send(env,chat,"⚠️ تغيرت إعدادات الاستبدال أو لم يعد رصيدك كافياً. ابدأ طلباً جديداً من محفظة النقاط.");return true;
    }
    await setState(env,id,"points_redeem_confirm",{...d,sham_cash_details:details,request_token:crypto.randomUUID()});
    await send(env,chat,lang==="en"?"🧾 <b>Review points redemption</b>\n━━━━━━━━━━━━━━━━━━\n⭐ Points to redeem: <b>"+fmt(points)+"</b>\n💸 Estimated payout: <b>"+fmt(Math.floor(points/rate))+" SYP</b>\n📊 Rate: <b>"+fmt(rate)+" points per 1 SYP</b>\n💳 Payout method: <b>"+esc(d.payout_method_name||"Sham Cash")+"</b>\n📱 Receiving details: <code>"+esc(details)+"</code>\n\nPoints will be reserved when you submit. Confirm?":"🧾 <b>مراجعة طلب استبدال النقاط</b>\n━━━━━━━━━━━━━━━━━━\n⭐ النقاط المطلوب استبدالها: <b>"+fmt(points)+"</b>\n💸 المبلغ المتوقع: <b>"+fmt(Math.floor(points/rate))+" ل.س</b>\n📊 سعر التحويل: <b>"+fmt(rate)+" نقطة لكل 1 ل.س</b>\n💳 وسيلة الاستلام: <b>"+esc(d.payout_method_name||"شام كاش")+"</b>\n📱 بيانات الاستلام: <code>"+esc(details)+"</code>\n📌 التعليمات: "+esc(d.payout_method_instructions||"—")+"\n\nسيتم حجز النقاط فور إرسال الطلب. هل تؤكد؟",{inline_keyboard:[[{text:lang==="en"?"✅ Confirm request":"✅ تأكيد الطلب",callback_data:"points_redeem_confirm"},{text:lang==="en"?"❌ Cancel":"❌ إلغاء",callback_data:"points_redeem_cancel"}]]});
    return true;
  }
  if(st.state==="admin_points_redemption_review" && admin && text){
    const d=st.data||{};
    if(d.step!=="reference"){await send(env,chat,"استخدم أزرار شاشة المراجعة للمتابعة أو الإلغاء.");return true;}
    const ref=normalizeDigits(String(text).trim()).toUpperCase();
    if(!/^[A-Z0-9._:/#-]{3,120}$/.test(ref)){await send(env,chat,"⚠️ مرجع التحويل غير صالح. أرسل 3–120 رمزاً.",{inline_keyboard:[[{text:"❌ إلغاء المراجعة",callback_data:"adm_ptr_cancel"}]]});return true;}
    const view=await pointsRedemptionReviewView(env,Number(d.request_id),"paid",ref);
    if(!view.ok){await clearState(env,id);const list=await pointsRedemptionsAdminView(env);await send(env,chat,"⚠️ "+esc(view.error)+"\n\n"+list.text,list.keyboard);return true;}
    await setState(env,id,"admin_points_redemption_review",{request_id:Number(d.request_id),decision:"paid",step:"confirm",payout_reference:ref});
    await send(env,chat,view.text,view.keyboard);return true;
  }
  if(st.state==="admin_points_redemption_paid_ref" && admin && text){
    await clearState(env,id);const list=await pointsRedemptionsAdminView(env);
    await send(env,chat,"⚠️ انتهت جلسة تأكيد الدفع القديمة. افتح الطلب وابدأ المراجعة الجديدة.\n\n"+list.text,list.keyboard);return true;
  }

  if (st.state === "points_topup_amount" && text) {
    const amountText=normalizeDigits(text).replace(/[٬,]/g,"");
    const amount=Number(amountText);
    const minimum=Number(await setting(env,"points_min_topup_amount","0"));
    const rate=Number(await setting(env,"points_topup_rate_points_per_1000","0"));
    if (!Number.isSafeInteger(amount) || amount<=0 || amount>1000000000000 || !Number.isSafeInteger(minimum) || minimum<=0 || !Number.isSafeInteger(rate) || rate<=0) {
      await clearState(env,id);
      await send(env,chat,lang==="en"?"⚠️ Top-up is not configured correctly. Please contact support.":"⚠️ إعدادات شحن النقاط غير مكتملة حالياً. يرجى مراجعة الإدارة.",actionBar(lang,{back:"my_points",cancel:false,includeHome:true}));
      return true;
    }
    if(amount<minimum){await send(env,chat,lang==="en"?"The minimum top-up is "+fmt(minimum)+" SYP.":"الحد الأدنى للشحن هو <b>"+fmt(minimum)+" ل.س</b>. أرسل مبلغاً مساوياً له أو أكبر.",actionBar(lang,{back:"my_points",cancel:true,includeHome:true}));return true;}
    const points=Math.floor(amount*rate/1000);
    if(!Number.isSafeInteger(points)||points<=0){await send(env,chat,"⚠️ المبلغ ينتج عنه عدد نقاط غير صالح. أرسل مبلغاً أكبر أو تواصل مع الإدارة.");return true;}
    await setState(env,id,"points_topup_confirm",{payment_amount:amount,points_amount:points,rate_points_per_1000:rate});
    await send(env,chat,lang==="en"?"🧾 <b>Review points top-up</b>\n━━━━━━━━━━━━━━━━━━\n💳 Payment: <b>"+fmt(amount)+" SYP</b>\n⭐ Points to receive: <b>"+fmt(points)+"</b>\n📊 Rate: "+fmt(rate)+" points per 1,000 SYP\n\nContinue?":"🧾 <b>مراجعة طلب شحن النقاط</b>\n━━━━━━━━━━━━━━━━━━\n💳 مبلغ الشحن: <b>"+fmt(amount)+" ل.س</b>\n⭐ النقاط التي ستحصل عليها: <b>"+fmt(points)+" نقطة</b>\n📊 معدل التحويل: كل 1,000 ل.س = "+fmt(rate)+" نقطة\n\nهل تريد المتابعة؟",{inline_keyboard:[[{text:lang==="en"?"✅ Continue":"✅ متابعة",callback_data:"points_topup_confirm"},{text:lang==="en"?"❌ Cancel":"❌ إلغاء",callback_data:"points_topup_cancel"}]]});
    return true;
  }

  if (st.state === "points_topup_tx" && text) {
    const txId=normalizeDigits(text).trim().toUpperCase();
    if(!/^[A-Z0-9._:/#-]{3,120}$/.test(txId)){await send(env,chat,lang==="en"?"⚠️ Invalid transaction reference. Send the 3–120 character ID shown on your Sham Cash receipt.":"⚠️ رقم العملية غير صالح. أرسل الرقم كما يظهر في إيصال شام كاش (3–120 رمزاً).");return true;}
    const duplicate=await database(env).prepare("SELECT id FROM points_topups WHERE upper(transaction_reference)=? LIMIT 1").bind(txId).first();
    if(duplicate){await send(env,chat,lang==="en"?"❌ This transaction reference is already registered. Send a different one.":"❌ رقم العملية مسجل مسبقاً. تحقق منه وأرسل رقم عملية مختلفاً.");return true;}
    await setState(env,id,"points_topup_proof",{...st.data,transaction_reference:txId});
    await send(env,chat,lang==="en"?"📸 Send a clear photo of your Sham Cash receipt. The transaction reference and amount must be visible.":"📸 أرسل الآن صورة واضحة لإيصال عملية شام كاش. يجب أن يظهر رقم العملية والمبلغ بوضوح.",actionBar(lang,{back:"my_points",cancel:true,includeHome:true}));
    return true;
  }

  if (st.state === "points_topup_proof") {
    if ((await setting(env,"points_topup_enabled","0"))!=="1") { await clearState(env,id); await send(env,chat,lang==="en"?"⚠️ Points top-ups were disabled before submission. No request was created and no points were added.":"⚠️ تم إيقاف خدمة شحن النقاط قبل إرسال الطلب. لم يتم إنشاء طلب أو إضافة نقاط."); return true; }
    if(!Array.isArray(m.photo)||!m.photo.length){await send(env,chat,lang==="en"?"⚠️ Send the receipt as a Telegram photo, not as text or another file type.":"⚠️ أرسل صورة الإيصال كصورة عبر تيليجرام، وليس كنص أو ملف غير صوري.");return true;}
    const d=st.data||{}, proof=m.photo[m.photo.length-1]?.file_id||"";
    const ref=String(d.transaction_reference||"");
    const currentMinimum=Number(await setting(env,"points_min_topup_amount","0"));
    const snapshotRate=Number(d.rate_points_per_1000);
    if(!Number.isSafeInteger(currentMinimum)||currentMinimum<=0||!Number.isSafeInteger(Number(d.payment_amount))||Number(d.payment_amount)<currentMinimum){await clearState(env,id);await send(env,chat,lang==="en"?"⚠️ The minimum top-up amount changed. Please start a new request.":"⚠️ تغير الحد الأدنى للشحن. ابدأ طلباً جديداً من محفظة النقاط.");return true;}
    if(!Number.isSafeInteger(snapshotRate)||snapshotRate<=0||Number(d.points_amount)!==Math.floor(Number(d.payment_amount)*snapshotRate/1000)){await clearState(env,id);await send(env,chat,lang==="en"?"⚠️ The top-up calculation is no longer valid. Please start again.":"⚠️ تعذر التحقق من احتساب النقاط. ابدأ طلباً جديداً.");return true;}
    if(!proof||!ref||!Number.isSafeInteger(Number(d.payment_amount))||!Number.isSafeInteger(Number(d.points_amount))){await clearState(env,id);await send(env,chat,"⚠️ بيانات الطلب غير مكتملة. ابدأ طلباً جديداً من محفظة النقاط.");return true;}
    let inserted;
    try {
      inserted=await database(env).prepare("INSERT INTO points_topups(telegram_id,points_amount,payment_amount,payment_currency,transaction_reference,proof_file_id,status) VALUES(?,?,?,'SYP',?,?,'pending')").bind(String(id),Number(d.points_amount),Number(d.payment_amount),ref,proof).run();
    } catch(e){const msg=String(e?.message||e).toLowerCase();if(msg.includes("unique")||msg.includes("constraint")){await send(env,chat,"❌ رقم العملية مسجل مسبقاً. ابدأ طلباً جديداً برقم عملية صحيح.");await clearState(env,id);return true;}throw e;}
    const requestId=Number(inserted.meta?.last_row_id||0);
    await clearState(env,id);
    await activity(env,id,"points_topup_submitted","id="+requestId+";amount="+d.payment_amount+";points="+d.points_amount);
    const caption="💳 <b>طلب شحن نقاط جديد #"+requestId+"</b>\nالمستخدم: <code>"+esc(id)+"</code>\nالمبلغ: <b>"+fmt(d.payment_amount)+" ل.س</b>\nالنقاط: <b>"+fmt(d.points_amount)+"</b>\nرقم العملية: <code>"+esc(ref)+"</code>\nالحالة: بانتظار مراجعة الإدارة.";
    const ids=getAdminIds(env);
    await Promise.allSettled(ids.map(aid=>tg(env,"sendPhoto",{chat_id:aid,photo:proof,caption,parse_mode:"HTML",reply_markup:styledKeyboard({inline_keyboard:[[{text:"🔎 مراجعة الطلب #"+requestId,callback_data:"adm_ptu_view_"+requestId}]]})})));
    await send(env,chat,lang==="en"?"✅ <b>Top-up request #"+requestId+" received</b>\nPayment: <b>"+fmt(d.payment_amount)+" SYP</b>\nRequested points: <b>"+fmt(d.points_amount)+"</b>\nReference: <code>"+esc(ref)+"</code>\nPoints will be added after admin review and payment approval.":"✅ <b>تم استلام طلب شحن النقاط رقم #"+requestId+"</b>\nالمبلغ: <b>"+fmt(d.payment_amount)+" ل.س</b>\nالنقاط المطلوبة: <b>"+fmt(d.points_amount)+" نقطة</b>\nرقم العملية: <code>"+esc(ref)+"</code>\nسيتم إضافة النقاط إلى محفظتك بعد مراجعة الدفع وموافقة الإدارة.",actionBar(lang,{back:"my_points",cancel:false,includeHome:true}));
    return true;
  }

  if (st.state === "admin_points_config_wizard" && admin && text) {
    const d=st.data||{},value=Number(normalizeDigits(String(text).trim()).replace(/[٬,]/g,""));
    const valid=Number.isSafeInteger(value)&&(d.step==="rate"?value>=1&&value<=100000000:d.step==="maximum"?value>=0&&value<=1000000000000:value>=1&&value<=1000000000000);
    if(d.step==="review"){await send(env,chat,"استخدم أزرار شاشة المراجعة لتأكيد الإعدادات أو الرجوع.");return true;}
    if(!valid){const view=await adminPointsConfigWizardView(env,d);await send(env,chat,"⚠️ أدخل رقماً صحيحاً ضمن الحدود الموضحة. لم يتم حفظ أي تغيير.\n\n"+view.text,view.keyboard);return true;}
    if(d.kind==="topup"){if(d.step==="rate"){d.rate=value;d.step="minimum";}else if(d.step==="minimum"){d.minimum=value;d.step="review";}else{await clearState(env,id);return true;}}
    else if(d.kind==="redemption"){if(d.step==="rate"){d.rate=value;d.step="minimum";}else if(d.step==="minimum"){d.minimum=value;d.step="maximum";}else if(d.step==="maximum"){if(value>0&&value<Number(d.minimum)){await send(env,chat,"⚠️ الحد الأعلى لا يمكن أن يكون أقل من الحد الأدنى.");return true;}d.maximum=value;d.step="review";}else{await clearState(env,id);return true;}}
    else{await clearState(env,id);return true;}
    await setState(env,id,"admin_points_config_wizard",d);const view=await adminPointsConfigWizardView(env,d);await send(env,chat,view.text,view.keyboard);return true;
  }
  if ((st.state === "admin_points_topup_config" || st.state === "admin_points_redemption_config") && admin && text) {
    await clearState(env,id);await send(env,chat,"انتهت جلسة الإعدادات القديمة. افتح الإعدادات مجدداً وابدأ المعالج المتسلسل.",await adminKeyboard(env));return true;
  }

  if (st.state === "admin_points_promo_wizard" && admin && text) {
    const d={...(st.data||{})};
    if(d.step==="code"){
      const code=String(text).trim();
      if(!/^[A-Za-z0-9_-]{4,24}$/.test(code)){const view=pointsPromoWizardView("code",d);await send(env,chat,"⚠️ صيغة الكود غير صحيحة. استخدم 4 إلى 24 حرفاً أو رقماً، مع السماح بـ _ و -.\n\n"+view.text,view.keyboard);return true;}
      const duplicate=await database(env).prepare("SELECT id FROM points_promo_codes WHERE code=? COLLATE BINARY LIMIT 1").bind(code).first();
      if(duplicate){const view=pointsPromoWizardView("code",d);await send(env,chat,"⚠️ هذا الكود موجود مسبقاً. أرسل كوداً مختلفاً.\n\n"+view.text,view.keyboard);return true;}
      d.code=code;d.step="reward";
    } else if(d.step==="reward"){
      const raw=normalizeDigits(String(text).trim()),reward=Number(raw);
      if(!/^\d+$/.test(raw)||!Number.isSafeInteger(reward)||reward<1||reward>1000000000){const view=pointsPromoWizardView("reward",d);await send(env,chat,"⚠️ أدخل عدداً صحيحاً من 1 إلى 1,000,000,000 فقط.\n\n"+view.text,view.keyboard);return true;}
      d.reward_points=reward;d.step="max_uses";
    } else if(d.step==="max_uses"){
      const raw=normalizeDigits(String(text).trim()),maxUses=Number(raw);
      if(!/^\d+$/.test(raw)||!Number.isSafeInteger(maxUses)||maxUses<1||maxUses>1000000000){const view=pointsPromoWizardView("max_uses",d);await send(env,chat,"⚠️ أدخل حداً صحيحاً من 1 إلى 1,000,000,000 فقط.\n\n"+view.text,view.keyboard);return true;}
      d.max_uses=maxUses;d.step="review";
    } else {await clearState(env,id);await send(env,chat,"⚠️ انتهت خطوة المعالج. ابدأ إنشاء الكود من جديد.",(await pointsPromoAdminView(env)).keyboard);return true;}
    await setState(env,id,"admin_points_promo_wizard",d);
    const view=pointsPromoWizardView(d.step,d);
    await send(env,chat,view.text,view.keyboard);
    return true;
  }

  if (st.state === "admin_referral_reward_input" && admin && text) {
    const raw=normalizeDigits(String(text).trim()).replace(/[٬,]/g,"");
    const reward=Number(raw);
    if(!/^\d+$/.test(raw)||!Number.isSafeInteger(reward)||reward<0||reward>100000000){
      await send(env,chat,"⚠️ أدخل عدداً صحيحاً من 0 إلى 100,000,000 نقطة. أرسل قيمة المكافأة فقط.",{inline_keyboard:[[ {text:"❌ إلغاء",callback_data:"adm_ref_reward_cancel"} ]]});
      return true;
    }
    const token=crypto.randomUUID().replace(/-/g,"");
    const current=Number(await setting(env,"points_referral_reward","200"));
    await setState(env,id,"admin_referral_reward_review",{token,reward,current});
    await send(env,chat,"🧾 <b>مراجعة مكافأة الإحالة</b>\n━━━━━━━━━━━━━━━━━━\nالقيمة الحالية: <b>"+fmt(current)+" نقطة</b>\nالقيمة الجديدة: <b>"+fmt(reward)+" نقطة</b>\n"+(reward===0?"سيتم تسجيل الإحالات دون إضافة نقاط للمُحيل.":"سيحصل المُحيل على المكافأة المحددة عند نجاح الإحالة.")+"\n\nلن تُحفظ القيمة قبل التأكيد النهائي.",{inline_keyboard:[[ {text:"✅ تأكيد حفظ المكافأة",callback_data:"adm_ref_reward_confirm_"+token} ],[ {text:"❌ إلغاء",callback_data:"adm_ref_reward_cancel_"+token} ]]});
    return true;
  }

  if (st.state === "admin_points_adjust_target" && admin && text) {
    const targetId=normalizeDigits(String(text).trim());
    if (!/^\d{1,20}$/.test(targetId)) {
      await send(env,chat,"⚠️ معرف المستخدم غير صالح. أرسل الأرقام فقط، ثم حاول مجدداً.",{inline_keyboard:[[ {text:"❌ إلغاء",callback_data:"adm_points_cancel"} ]]}); return true;
    }
    const user=await database(env).prepare("SELECT telegram_id,first_name,username FROM users WHERE telegram_id=?").bind(targetId).first();
    if (!user) { await send(env,chat,"⚠️ لم نعثر على هذا المستخدم. تحقق من المعرف وأعد إدخاله.",{inline_keyboard:[[ {text:"🔁 إعادة إدخال المعرف",callback_data:"adm_points_adj_back_target"} ],[ {text:"❌ إلغاء",callback_data:"adm_points_cancel"} ]]}); return true; }
    await setState(env,id,"admin_points_adjust_amount",{target_id:targetId});
    await send(env,chat,"👤 <b>تم تحديد المستخدم</b>\n"+esc(user.first_name||user.username||"—")+" — <code>"+esc(targetId)+"</code>\n\nالخطوة 2 من 3: أرسل مقدار التعديل فقط.\nمثال إضافة: <code>250</code>\nمثال خصم: <code>-50</code>",{inline_keyboard:[[ {text:"⬅️ تغيير المستخدم",callback_data:"adm_points_adj_back_target"} ],[ {text:"❌ إلغاء",callback_data:"adm_points_cancel"} ]]});
    return true;
  }
  if (st.state === "admin_points_adjust_amount" && admin && text) {
    const amountText=normalizeDigits(String(text).trim()), amount=Number(amountText);
    if (!/^-?\d+$/.test(amountText) || !Number.isSafeInteger(amount) || amount===0 || Math.abs(amount)>1000000000) {
      await send(env,chat,"⚠️ أدخل عدداً صحيحاً غير صفري، مع إشارة سالبة للخصم، وبحد أقصى 1,000,000,000.",{inline_keyboard:[[ {text:"⬅️ رجوع",callback_data:"adm_points_adj_back_target"} ],[ {text:"❌ إلغاء",callback_data:"adm_points_cancel"} ]]}); return true;
    }
    const targetId=String(st.data?.target_id||"");
    const acc=await database(env).prepare("SELECT cached_balance FROM points_accounts WHERE telegram_id=?").bind(targetId).first(), balance=Number(acc&&acc.cached_balance||0);
    if (balance+amount<0) { await send(env,chat,"⚠️ لا يمكن تنفيذ الخصم؛ الرصيد الحالي "+fmt(balance)+" نقطة. أدخل مبلغاً أقل."); return true; }
    await setState(env,id,"admin_points_adjust_reason",{target_id:targetId,amount});
    await send(env,chat,"🔢 <b>تم قبول مقدار التعديل</b>\n"+(amount>0?"إضافة ":"خصم ")+"<b>"+fmt(Math.abs(amount))+"</b> نقطة.\n\nالخطوة 3 من 3: أرسل سبب التعديل (3–300 حرف). هذا السبب داخلي للإدارة فقط.",{inline_keyboard:[[ {text:"⬅️ تعديل المبلغ",callback_data:"adm_points_adj_back_amount"} ],[ {text:"❌ إلغاء",callback_data:"adm_points_cancel"} ]]});
    return true;
  }
  if (st.state === "admin_points_adjust_reason" && admin && text) {
    const reason=String(text).trim();
    if (reason.length<3 || reason.length>300) {
      await send(env,chat,"⚠️ السبب يجب أن يكون بين 3 و300 حرف. أعد إدخال السبب فقط.",{inline_keyboard:[[ {text:"⬅️ رجوع",callback_data:"adm_points_adj_back_amount"} ],[ {text:"❌ إلغاء",callback_data:"adm_points_cancel"} ]]}); return true;
    }
    const targetId=String(st.data?.target_id||""), amount=Number(st.data?.amount);
    const user=await database(env).prepare("SELECT telegram_id,first_name,username FROM users WHERE telegram_id=?").bind(targetId).first();
    if (!user) { await clearState(env,id); await send(env,chat,"⚠️ المستخدم لم يعد موجوداً. أعد بدء العملية.",await adminKeyboard(env)); return true; }
    const acc=await database(env).prepare("SELECT cached_balance FROM points_accounts WHERE telegram_id=?").bind(targetId).first(), balance=Number(acc&&acc.cached_balance||0);
    if (balance+amount<0) { await setState(env,id,"admin_points_adjust_amount",{target_id:targetId}); await send(env,chat,"⚠️ تغير الرصيد ولم يعد يكفي للخصم. أدخل مبلغاً جديداً."); return true; }
    await setState(env,id,"admin_points_adjust_confirm",{target_id:targetId,amount,reason});
    await send(env,chat,"🧾 <b>مراجعة تعديل النقاط</b>\n━━━━━━━━━━━━━━━━━━\nالمستخدم: <code>"+esc(targetId)+"</code>\nالاسم: "+esc(user.first_name||user.username||"—")+"\nالرصيد الحالي: <b>"+fmt(balance)+"</b>\nالتعديل: <b>"+(amount>0?"+":"")+fmt(amount)+"</b> نقطة\nالرصيد بعد التعديل: <b>"+fmt(balance+amount)+"</b>\nالسبب (داخلي للإدارة): "+esc(reason)+"\n\nلن يتغير الرصيد قبل ضغط زر الاعتماد.",{inline_keyboard:[[ {text:"✅ اعتماد التعديل",callback_data:"adm_points_confirm"} ],[ {text:"⬅️ تعديل السبب",callback_data:"adm_points_adj_back_reason"} ],[ {text:"❌ إلغاء",callback_data:"adm_points_cancel"} ]]});
    return true;
  }

  if (st.state === "admin_ban_user" && admin && text) {
    const parts = text.split("|").map(s => s.trim());
    const targetId = parts[0] || "";
    const reason = parts.slice(1).join("|").trim();
    const res = await banUser(env, targetId, reason);
    await clearState(env, id);
    if (!res.ok) {
      await send(env, chat, `⚠️ ${esc(res.error)}`, await adminKeyboard(env));
      return true;
    }
    const view = await adminUsersView(env);
    await send(env, chat, `🚫 تم حظر المستخدم <code>${esc(targetId)}</code> بنجاح.\n\n` + view.text, view.keyboard);
    return true;
  }

  if (st.state === "admin_unban_user" && admin && text) {
    const targetId = text.trim();
    const res = await unbanUser(env, targetId);
    await clearState(env, id);
    if (!res.ok) {
      await send(env, chat, `⚠️ ${esc(res.error)}`, await adminKeyboard(env));
      return true;
    }
    const view = await adminUsersView(env);
    await send(env, chat, `♻️ تم رفع الحظر عن المستخدم <code>${esc(targetId)}</code> بنجاح.\n\n` + view.text, view.keyboard);
    return true;
  }

  if (st.state === "admin_remove_user" && admin && text) {
    const targetId = text.trim();
    const res = await removeUser(env, targetId);
    await clearState(env, id);
    if (!res.ok) {
      await send(env, chat, `⚠️ ${esc(res.error)}`, await adminKeyboard(env));
      return true;
    }
    const view = await adminUsersView(env);
    await send(env, chat, `🗑 تمت إزالة المستخدم <code>${esc(targetId)}</code> وبياناته المرتبطة.\n\n` + view.text, view.keyboard);
    return true;
  }

  if (st.state === "currency_amount") {
    if (!text) return false;
    const amount = Number(normalizeDigits(text));
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1e15) {
      await send(env, chat, lang === "en" ? "Please enter a valid amount, e.g., 100 or 250000." : "أدخل مبلغاً صحيحاً، مثال: 100 أو 250000.", actionBar(lang, { back: "home", retry: "calc", cancel: true, includeHome: true }));
      return true;
    }

    await setState(env, id, "currency_source", { amount });
    await send(env, chat, lang === "en" ? "Step 2: Choose source currency:" : "الخطوة 2: اختر عملة المصدر:", currencyPicker("src", lang, true, "calc", null, true));
    return true;
  }

  if (st.state === "currency_source" || st.state === "currency_target") {
    await send(env, chat, lang === "en" ? "Please choose a currency from the buttons:" : "يرجى اختيار العملة من الأزرار المعروضة:", currencyPicker(st.state === "currency_source" ? "src" : "dst", lang, true, "calc", null, true));
    return true;
  }

  if (st.state === "gold_weight") {
    if (!text) return false;
    const w = Number(normalizeDigits(text));
    if (!Number.isFinite(w) || w <= 0 || w > 100000) {
      await send(env, chat, lang === "en" ? "Please enter a valid weight in grams, e.g., 5 or 2.5." : "أدخل وزناً صحيحاً بالغرام، مثال: 5 أو 2.5.", actionBar(lang, { back: "home", retry: "goldcalc", cancel: true, includeHome: true }));
      return true;
    }

    await setState(env, id, "gold_karat", { weight: w });
    const bar = actionBar(lang, { back: "goldcalc", cancel: true, includeHome: true });
    await send(env, chat, lang === "en" ? "Choose gold karat:" : "اختر عيار الذهب:", {
      inline_keyboard: [
        [
          { text: "24", callback_data: "goldk_24" },
          { text: "22", callback_data: "goldk_22" }
        ],
        [
          { text: "21", callback_data: "goldk_21" },
          { text: "18", callback_data: "goldk_18" }
        ],
        [
          { text: "14", callback_data: "goldk_14" }
        ],
        ...bar.inline_keyboard
      ]
    });
    return true;
  }

  if (st.state === "alert_custom_price") {
    if (!text) return false;
    const price = num(text);
    if (!price) {
      await send(env, chat, "أرسل سعراً رقمياً صحيحاً أكبر من الصفر.", actionBar(lang, { back: `alrd_${st.data.direction}_${st.data.code}`, cancel: true, includeHome: true }));
      return true;
    }

    const code = st.data.code;
    const direction = st.data.direction;
    const created = await createAlertSafe(env, id, code, price, direction);
    await clearState(env, id);

    const kb = actionBar(lang, { back: "hub_alerts", cancel: false, includeHome: true });
    if (!created.ok && created.reason === "duplicate") {
      await send(env, chat, "⚠️ يوجد لديك بالفعل تنبيه نشط مطابق لهذا الهدف والاتجاه.", kb);
      return true;
    }

    await send(env, chat, `✅ تم إنشاء التنبيه بنجاح.

العملة: <b>${esc(code)}</b>
المرجع: <b>سعر المبيع (Sell)</b>
السعر المستهدف: <b>${fmt(price)}</b> ل.س
الشرط: ${direction === "above" ? "عند وصول سعر المبيع إلى هذا الرقم أو أعلى" : "عند وصول سعر المبيع إلى هذا الرقم أو أقل"}

سيصلك إشعار مرة واحدة عند تحقق الشرط.`, kb);
    return true;
  }

  if (st.state === "ad_payment_tx") {
    if (!text) return false;
    const txId = text.trim();
    if (txId.length < 4 || txId.length > 100 || !/^[A-Za-z0-9\-_/]+$/.test(txId)) {
      await send(env, chat, "⚠️ رقم العملية غير صالح. أرسل رقم العملية كما يظهر في إيصال شام كاش.");
      return true;
    }
    const adId = Number(st.data?.ad_request_id);
    const row = await database(env).prepare("SELECT * FROM ad_requests WHERE id=? AND telegram_id=? AND status='pending_payment'").bind(adId, String(id)).first();
    if (!row) { await clearState(env, id); await send(env, chat, "⚠️ انتهت صلاحية طلب الدفع. ابدأ طلب إعلان جديداً."); return true; }
    try {
      await database(env).prepare("UPDATE ad_requests SET payment_tx_id=?, payment_submitted_at=?, status='payment_review' WHERE id=? AND status='pending_payment'").bind(txId, now(), adId).run();
    } catch (e) {
      const msg = String(e?.message || e).toLowerCase();
      if (msg.includes("unique") || msg.includes("constraint")) {
        await send(env, chat, "❌ رقم العملية مستخدم مسبقاً لطلب آخر. تحقق من الرقم وأرسل رقم العملية الصحيح.");
        return true;
      }
      throw e;
    }
    await clearState(env, id);
    await activity(env, id, "ad_payment_submitted", `id=${adId};tx=${txId}`);
    const adminText = `💳 <b>إثبات دفع إعلان #${adId}</b>\nالمستخدم: <code>${id}</code>\nالمبلغ: <b>${esc(row.price_text)}</b>\nرقم العملية: <code>${esc(txId)}</code>\nالحالة: بانتظار تحقق الإدارة.`;
    await sendToAdmins(env, adminText, { inline_keyboard: [[
      { text: `✅ تأكيد الدفع #${adId}`, callback_data: `adm_ad_payok_${adId}` },
      { text: `❌ رفض الدفع #${adId}`, callback_data: `adm_ad_payno_${adId}` }
    ]] });
    await send(env, chat, `✅ استلمنا رقم العملية للطلب #${adId}. سيُراجع الدفع، وبعد تأكيده سيصل الإعلان إلى الإدارة لمراجعة المحتوى.`);
    return true;
  }

  if (st.state === "ad_req_text") {
    if (!text) return false;
    const adText = text.trim();
    if (!adText || adText.length > 2000) {
      await send(env, chat, lang === "en" ? "Please send valid ad text (up to 2,000 characters)." : "أرسل نص إعلان صالح (حتى 2000 حرف).", actionBar(lang, { back: "sponsored_ad", cancel: true, includeHome: true }));
      return true;
    }

    await setState(env, id, "ad_req_url", { ...st.data, ad_text: adText });
    const bar = actionBar(lang, { back: "sponsored_ad", cancel: true, includeHome: true });
    await send(env, chat, lang === "en" ? "🔗 <b>Step 2: Ad link (optional)</b>\nSend the ad link (starting with https:// or http://), or tap <b>Skip</b>:" : "🔗 <b>الخطوة 2: رابط الإعلان (اختياري)</b>\nأرسل رابط الإعلان (يبدأ بـ https:// أو http://) أو اضغط على زر <b>تخطي</b>:", {
      inline_keyboard: [
        [{ text: lang === "en" ? "⏭ Skip link" : "⏭ تخطي الرابط", callback_data: "ad_skip_url" }],
        ...bar.inline_keyboard
      ]
    });
    return true;
  }

  if (st.state === "ad_req_url") {
    if (!text) return false;
    const validUrl = safeHttpUrl(text);
    if (!validUrl) {
      const bar = actionBar(lang, { back: "sponsored_ad", cancel: true, includeHome: true });
      await send(env, chat, lang === "en" ? "⚠️ Invalid link. It must start with https:// or http://, or tap Skip:" : "⚠️ الرابط غير صالح. يجب أن يبدأ بـ https:// أو http://، أو اضغط على زر تخطي:", {
        inline_keyboard: [
          [{ text: "⏭ تخطي الرابط", callback_data: "ad_skip_url" }],
          ...bar.inline_keyboard
        ]
      });
      return true;
    }

    await setState(env, id, "ad_req_phone", { ...st.data, ad_url: validUrl });
    await send(env, chat, lang === "en" ? "📱 <b>Step 3: Contact phone (optional)</b>\nTap <b>Share phone number</b> below or choose <b>Skip</b>:" : "📱 <b>الخطوة 3: رقم الهاتف للتواصل (اختياري)</b>\nاضغط على زر <b>مشاركة رقم الهاتف</b> بالأسفل أو اختر <b>تخطي</b>:", {
      keyboard: [
        [{ text: lang === "en" ? "📱 Share phone number" : "📱 مشاركة رقم الهاتف", request_contact: true }],
        [{ text: lang === "en" ? "⏭ Skip phone" : "⏭ تخطي رقم الهاتف" }]
      ],
      resize_keyboard: true,
      one_time_keyboard: true
    });
    return true;
  }

  if (st.state === "ad_req_phone") {
    let phone = "";
    if (m.contact?.phone_number) {
      phone = String(m.contact.phone_number);
    } else if (text === "⏭ تخطي رقم الهاتف" || text === "تخطي") {
      phone = "";
    } else if (text && /^[+\d\s-]{6,20}$/.test(text.trim())) {
      phone = text.trim();
    } else {
      await send(env, chat, lang === "en" ? "Please tap <b>Share phone number</b> or <b>Skip phone</b> below." : "يرجى الضغط على زر <b>مشاركة رقم الهاتف</b> أو زر <b>تخطي رقم الهاتف</b> من لوحة الأزرار بالأسفل.");
      return true;
    }

    await setState(env, id, "ad_req_location", { ...st.data, phone });
    await send(env, chat, lang === "en" ? "📍 <b>Step 4: Share location (optional)</b>\nTap <b>Share location</b> below or choose <b>Skip</b>:" : "📍 <b>الخطوة 4: مشاركة الموقع الجغرافي (اختياري)</b>\nاضغط على زر <b>مشاركة الموقع</b> بالأسفل أو اختر <b>تخطي</b>:", {
      keyboard: [
        [{ text: lang === "en" ? "📍 Share location" : "📍 مشاركة الموقع", request_location: true }],
        [{ text: lang === "en" ? "⏭ Skip location" : "⏭ تخطي الموقع" }]
      ],
      resize_keyboard: true,
      one_time_keyboard: true
    });
    return true;
  }

  if (st.state === "ad_req_location") {
    let lat = null, lon = null;
    if (m.location) {
      lat = m.location.latitude;
      lon = m.location.longitude;
    } else if (text === "⏭ تخطي الموقع" || text === "تخطي") {
      lat = null;
      lon = null;
    } else {
      await send(env, chat, lang === "en" ? "Please tap <b>Share location</b> or <b>Skip location</b> below." : "يرجى الضغط على زر <b>مشاركة الموقع</b> أو زر <b>تخطي الموقع</b> من لوحة الأزرار بالأسفل.");
      return true;
    }

    await setState(env, id, "ad_req_photos", { ...st.data, latitude: lat, longitude: lon, photos: [] });

    const rm = await tg(env, "sendMessage", {
      chat_id: chat,
      text: lang === "en" ? "🖼 Moving to the photo step..." : "🖼 جاري الانتقال لخطوة الصور...",
      reply_markup: { remove_keyboard: true }
    }).catch(() => null);
    if (rm?.message_id) {
      await tg(env, "deleteMessage", { chat_id: chat, message_id: rm.message_id }).catch(() => {});
    }

    const bar = actionBar(lang, { back: "sponsored_ad", cancel: true, includeHome: true });
    await send(env, chat, lang === "en" ? "🖼 <b>Step 5: Ad photos (optional)</b>\nSend up to 5 photos to attach to your ad, or tap <b>Skip / Finish and submit</b>:" : "🖼 <b>الخطوة 5: صور الإعلان (اختياري)</b>\nيمكنك إرسال صورة أو أكثر لإرفاقها بالإعلان (حتى 5 صور)، أو اضغط على <b>تخطي / إنهاء وإرسال</b>:", {
      inline_keyboard: [
        [{ text: lang === "en" ? "⏭ Skip photos and submit" : "⏭ تخطي الصور وإرسال الطلب", callback_data: "ad_finish_photos" }],
        ...bar.inline_keyboard
      ]
    });
    return true;
  }

  if (st.state === "ad_req_photos") {
    if (m.photo && Array.isArray(m.photo) && m.photo.length) {
      const bestPhoto = m.photo[m.photo.length - 1].file_id;
      const photos = Array.isArray(st.data.photos) ? [...st.data.photos] : [];
      if (photos.length >= 5) {
        const bar = actionBar(lang, { back: "sponsored_ad", cancel: true, includeHome: true });
        await send(env, chat, lang === "en" ? "⚠️ Photo limit reached (5). Tap <b>Finish and submit</b> or <b>Clear photos</b>:" : "⚠️ لقد وصلت للحد الأقصى (5 صور). اضغط على <b>إنهاء وإرسال الطلب الآن</b> أو <b>مسح الصور</b>:", {
          inline_keyboard: [
            [{ text: lang === "en" ? "✅ Finish and submit now" : "✅ إنهاء وإرسال الطلب الآن", callback_data: "ad_finish_photos" }],
            [{ text: lang === "en" ? "🗑 Clear photos and restart" : "🗑 مسح الصور وإعادة البدء", callback_data: "ad_clear_photos" }],
            ...bar.inline_keyboard
          ]
        });
        return true;
      }
      photos.push(bestPhoto);
      await setState(env, id, "ad_req_photos", { ...st.data, photos });

      const bar = actionBar(lang, { back: "sponsored_ad", cancel: true, includeHome: true });
      await send(env, chat, `✅ تم استلام الصورة (${photos.length}/5).\nأرسل صورة أخرى أو اضغط على <b>إنهاء وإرسال الطلب</b>:`, {
        inline_keyboard: [
          [{ text: "✅ إنهاء وإرسال الطلب الآن", callback_data: "ad_finish_photos" }],
          [{ text: lang === "en" ? "🗑 Clear photos" : "🗑 مسح الصور", callback_data: "ad_clear_photos" }],
          ...bar.inline_keyboard
        ]
      });
      return true;
    }
    if (text === "تخطي" || text === "إنهاء" || (lang === "en" && ["Skip", "Finish"].includes(text))) {
      await setState(env, id, "ad_submitting", st.data);
      await finalizeAdRequest(env, chat, id, st.data, lang);
      return true;
    }
    const bar = actionBar(lang, { back: "sponsored_ad", cancel: true, includeHome: true });
    await send(env, chat, lang === "en" ? "Send an ad photo or tap <b>Skip photos and submit</b>:" : "أرسل صورة للإعلان أو اضغط على زر <b>تخطي الصور وإرسال الطلب</b>:", {
      inline_keyboard: [
        [{ text: "⏭ تخطي الصور وإرسال الطلب", callback_data: "ad_finish_photos" }],
        ...bar.inline_keyboard
      ]
    });
    return true;
  }

  if (st.state === "sham_amount") {
    if (!text) return false;
    const amount = Number(normalizeDigits(text));
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1e12 || !/^(?:\d+)(?:\.\d{1,2})?$/.test(normalizeDigits(text))) {
      await send(env, chat, lang === "en" ? "Enter a valid amount, e.g. 100 or 250.50." : "أدخل مبلغاً صحيحاً، مثال: 100 أو 250.50", actionBar(lang, { back: "sham_exchange", cancel: true, includeHome: true }));
      return true;
    }
    await setState(env, id, "sham_from", { sent_amount: amount });
    await send(env, chat, lang === "en" ? "Choose the sending currency:" : "اختر عملة الإرسال:", shamCurrencyKeyboard("shamfrom", "", lang));
    return true;
  }

  if (st.state === "sham_tx_id") {
    if (!text) return false;
    const txId = text.trim();
    if (!txId || txId.length > 120 || !/^[A-Za-z0-9._:/#-]{3,120}$/.test(txId)) {
      await send(env, chat, lang === "en" ? "Enter a valid transaction ID (3–120 characters, with no spaces or special symbols)." : "أدخل رقم عملية صحيح (3 إلى 120 رمزاً بدون فراغات أو رموز خاصة).", actionBar(lang, { back: "sham_exchange", cancel: true, includeHome: true }));
      return true;
    }
    const duplicateTx = await database(env).prepare("SELECT id FROM sham_exchanges WHERE lower(tx_id)=lower(?) LIMIT 1").bind(txId).first();
    if (duplicateTx) {
      await send(env, chat, lang === "en" ? "⚠️ This transaction ID is already registered. Check it and send a different ID." : "⚠️ رقم العملية هذا مسجل مسبقاً. تحقق من الرقم وأرسل رقم عملية مختلفاً.", actionBar(lang, { back: "sham_exchange", cancel: true, includeHome: true }));
      return true;
    }
    await setState(env, id, "sham_recipient", { ...st.data, tx_id: txId });
    await send(env, chat, lang === "en" ? "💳 Send the receiving details (account number, or full name and phone number):" : "💳 أرسل بيانات الاستلام (رقم الحساب أو الاسم الثلاثي ورقم الهاتف):", actionBar(lang, { back: "sham_exchange", cancel: true, includeHome: true }));
    return true;
  }

  if (st.state === "sham_recipient") {
    if (!text) return false;
    const recipient = text.trim();
    if (!recipient || recipient.length > 500) {
      await send(env, chat, lang === "en" ? "Please enter clear receiving details." : "أدخل بيانات استلام واضحة.", actionBar(lang, { back: "sham_exchange", cancel: true, includeHome: true }));
      return true;
    }
    const q = st.data?.quote;
    if (!q || !SHAM_CURRENCIES.includes(q.fromCurrency) || !SHAM_CURRENCIES.includes(q.toCurrency)) {
      await clearState(env, id);
      await send(env, chat, lang === "en" ? "⚠️ The quote has expired. Start a new request from Sham Cash Exchange." : "⚠️ انتهت بيانات التسعير. ابدأ طلباً جديداً من زر تصريف شام كاش.", actionBar(lang, { back: "sham_exchange", retry: "sham_exchange", cancel: false, includeHome: true }));
      return true;
    }
    const breakdown = calculateShamSendBreakdown(q.sentAmount, q.fromCurrency, q.feeMode, q.feePer100Usd, q.usdToSendRate);
    const expectedReceive = roundCurrency(breakdown.conversionAmount * q.appliedRate, q.toCurrency);
    const ins = await database(env).prepare(`
      INSERT INTO sham_exchanges(telegram_id,username,currency_code,sent_amount,tx_id,recipient_info,status,
        from_currency,to_currency,direction,send_amount_num,conversion_amount,fee_amount,fee_currency,fee_mode,
        reference_rate,applied_rate,margin_percent,expected_receive,rate_updated_at,customer_confirmed_at,total_to_send)
      VALUES(?,?,?,?,?,?,'pending',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).bind(
      String(id), m.from?.username || "", q.fromCurrency, String(q.sentAmount), String(st.data.tx_id), recipient,
      q.fromCurrency, q.toCurrency, q.direction, q.sentAmount, breakdown.conversionAmount,
      breakdown.feeAmount, q.fromCurrency, q.feeMode, q.referenceRate, q.appliedRate,
      q.marginPct, expectedReceive, q.rateUpdatedAt, q.confirmedAt || q.quoteCreatedAt, breakdown.transferAmount
    ).run();
    const exId = ins.meta?.last_row_id;
    await clearState(env, id);
    await activity(env, id, "sham_exchange", `id=${exId};from=${q.fromCurrency};to=${q.toCurrency};amount=${q.sentAmount}`);
    const typeLabel = q.direction === "sell_usd" ? "مبيع دولار" : q.direction === "buy_usd" ? "شراء دولار" : "تصريف متقاطع";
    const feeLabel = breakdown.feeMode === "separate" ? "تُدفع بشكل منفصل" : "مخصومة من المبلغ";
    const invoice = `🧾 <b>إيصال طلب تصريف شام كاش</b>
━━━━━━━━━━━━━━━━━━
🔖 رقم الطلب: <b>#${exId}</b>
🔄 نوع العملية: <b>${esc(typeLabel)}</b>

📤 <b>المبلغ المرسل</b>
${fmt(q.sentAmount, shamCurrencyDecimals(q.fromCurrency))} ${esc(q.fromCurrency)}

💸 أجور التصريف: <b>${fmt(breakdown.feeAmount, shamCurrencyDecimals(q.fromCurrency))} ${esc(q.fromCurrency)}</b>
<em>${feeLabel}</em>
📊 المبلغ الخاضع للتصريف: <b>${fmt(breakdown.conversionAmount, shamCurrencyDecimals(q.fromCurrency))} ${esc(q.fromCurrency)}</b>

💱 سعر التحويل:
<code>1 ${esc(q.fromCurrency)} = ${fmt(q.appliedRate, 8)} ${esc(q.toCurrency)}</code>

💰 <b>المبلغ المتوقع استلامه</b>
<tg-emoji emoji-id="5368324170671202286">💵</tg-emoji> <b>${fmt(expectedReceive, shamCurrencyDecimals(q.toCurrency))} ${esc(q.toCurrency)}</b>

━━━━━━━━━━━━━━━━━━
🧾 رقم العملية: <code>${esc(st.data.tx_id)}</code>
📥 بيانات الاستلام: ${esc(recipient)}
⏳ الحالة: <b>بانتظار مراجعة الإدارة</b>
🕒 ${esc(fmtSyriaTime())}`;
    try {
      await sendToAdmins(env, `💸 <b>طلب تصريف جديد</b>  <code>#${exId}</code>
━━━━━━━━━━━━━━━━━━
👤 <b>بيانات العميل</b>
المعرف: <code>${id}</code>
اسم المستخدم: ${m.from?.username ? `@${esc(m.from.username)}` : "غير محدد"}

${invoice}
━━━━━━━━━━━━━━━━━━
⚙️ <b>إجراءات الإدارة:</b>`, { inline_keyboard: [[{ text: "اعتماد", callback_data: `adm_sham_ok_${exId}`, style: "success" }, { text: "رفض", callback_data: `adm_sham_no_${exId}`, style: "danger" }]] });
    } catch (e) { console.error("sham admin notify failed", e); }
    await send(env, chat, `✅ <b>تم تسجيل طلبك بنجاح</b>

${invoice}

<em>ستراجع الإدارة بيانات التحويل، وسيصلك إشعار فور تنفيذ العملية.</em>
🙏 شكراً لثقتك بـ <b>Syria Cash</b>.`, actionBar(lang, { back: "home", cancel: false, includeHome: true }));
    return true;
  }

  if (st.state === "support_message") {
    if (!text) return false;
    if (text.length > 3000) {
      await send(env, chat, "الرسالة طويلة جداً. أرسل رسالة أقصر.", actionBar(lang, { back: "hub_help", cancel: true, includeHome: true }));
      return true;
    }

    const r = await database(env).prepare("INSERT INTO support_messages(telegram_id,message) VALUES(?,?)").bind(String(id), text).run();
    const supportId = r.meta?.last_row_id;
    await clearState(env, id);
    await activity(env, id, "support", `message_id=${supportId}`);

    if (getAdminIds(env).length) {
      try {
        await sendToAdmins(env, `📨 <b>رسالة دعم جديدة</b>\nرقم الرسالة: <b>${supportId}</b>\nالمستخدم: <code>${id}</code>\n\n${esc(text)}`, {
          inline_keyboard: [[
            { text: "✉️ الرد على المستخدم", callback_data: `adm_reply_${id}_${supportId}` }
          ]]
        });
      } catch {}
    }

    await send(env, chat, "✅ تم إرسال رسالتك إلى الإدارة. شكراً لتواصلك معنا.", actionBar(lang, { back: "hub_help", cancel: false, includeHome: true }));
    return true;
  }

  if (st.state === "admin_fluct_cfg" && admin && text) {
    const parts = text.split("|").map(s => s.trim());
    const minPct = Number(parts[0]);
    const cdMin = parts[1] !== undefined ? Number(parts[1]) : 30;
    if (!Number.isFinite(minPct) || minPct <= 0 || minPct > 100 || !Number.isFinite(cdMin) || cdMin < 1) {
      await send(env, chat, "الصيغة الصحيحة:\n<code>نسبة_التقلب_المئوية | مدة_الانتظار_بالدقائق</code>\nمثال: <code>1.5 | 30</code>", {
        inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_panel" }]]
      });
      return true;
    }
    await putSetting(env, "fluct_min_pct", String(minPct));
    await putSetting(env, "fluct_cooldown_min", String(Math.round(cdMin)));
    await clearState(env, id);
    await log(env, "fluct_cfg_update", `min=${minPct}%;cooldown=${cdMin}m`);
    await send(env, chat, `✅ تم حفظ إعدادات نشر تقلب الأسعار:\nالحد الأدنى للتقلب: <b>${minPct}%</b>\nالفاصل الزمني بين النشرات: <b>${Math.round(cdMin)} دقيقة</b>`, await adminKeyboard(env));
    return true;
  }

  if (st.state === "admin_broadcast" && admin && text) {
    await clearState(env, id);
    const r = await doBroadcast(env, text);
    await send(env, chat, `📣 تم جدولة وبدء إذاعة المهمة <b>#${r.jobId}</b>.\n👥 إجمالي المستهدفين: <b>${r.totalTargets}</b>\n📨 المُرسَل حتى الآن: <b>${r.sent}</b> | محظور: <b>${r.blocked}</b> | فشل: <b>${r.failed}</b>\n📌 الحالة: <b>${esc(r.status)}</b>\n📢 القناة: <b>${r.channelSent ? "تم النشر" : "تعذر"}</b>\n<i>تستمر الدفعات المتبقية تلقائياً في الخلفية عبر المجدول.</i>`, await adminKeyboard(env));
    return true;
  }

  if (st.state === "admin_contact" && admin && text) {
    await putSetting(env, "contact_text", text);
    await clearState(env, id);
    await log(env, "contact_update", "Updated contact information");
    await send(env, chat, "✅ تم تحديث معلومات التواصل.", await adminKeyboard(env));
    return true;
  }

  if (st.state === "admin_bot_dev" && admin && text) {
    await putSetting(env, "bot_dev_contact", text);
    await clearState(env, id);
    await log(env, "bot_dev_update", "Updated bot dev contact");
    await send(env, chat, "✅ تم تحديث رسالة طلب صناعة البوتات.", await adminKeyboard(env));
    return true;
  }

  if (st.state === "admin_support_bot" && admin && text) {
    await putSetting(env, "support_bot_text", text);
    await clearState(env, id);
    await log(env, "support_bot_update", "Updated support bot text");
    await send(env, chat, "✅ تم تحديث نص دعم البوت.", await adminKeyboard(env));
    return true;
  }

  if (st.state === "admin_sham_link" && admin && text) {
    await putSetting(env, "sham_cash_link", text.trim());
    await clearState(env, id);
    await log(env, "sham_link_update", text.trim());
    await send(env, chat, "✅ تم تحديث رابط/حساب شام كاش بنجاح.", await adminKeyboard(env));
    return true;
  }

  if (st.state === "admin_fsub_channel" && admin && text) {
    const parts = text.split("|").map(s => s.trim());
    const chId = parts[0] || "";
    const candidateUrl = parts[1] || (chId.startsWith("@") ? `https://t.me/${chId.slice(1)}` : CHANNEL_DEFAULT);
    const chUrl = safeHttpUrl(candidateUrl, CHANNEL_DEFAULT);
    if (!chId) {
      await send(env, chat, "أرسل معرف القناة مثل:\n<code>@DCo_Sy | https://t.me/DCo_Sy</code>", {
        inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_panel" }]]
      });
      return true;
    }
    await putSetting(env, "force_sub_channel", chId);
    await putSetting(env, "force_sub_url", chUrl);
    await clearState(env, id);
    await log(env, "fsub_channel_update", `${chId} | ${chUrl}`);
    await send(env, chat, `✅ تم حفظ قناة الاشتراك الإجباري:\nالمعرف: <code>${esc(chId)}</code>\nالرابط: ${esc(chUrl)}`, await adminKeyboard(env));
    return true;
  }

  if (st.state === "admin_add_bot" && admin && text) {
    const parts = text.split("|").map(s => s.trim());
    const bName = parts[0] || "";
    const bUrl = parts[1] || "";
    const bDesc = parts.slice(2).join("|").trim();
    if (!bName || !bUrl) {
      await send(env, chat, "الصيغة الصحيحة:\n<code>اسم البوت | @username أو الرابط | الوصف</code>", {
        inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_my_bots" }]]
      });
      return true;
    }
    await database(env).prepare("INSERT INTO my_bots(name,username_or_url,description,active) VALUES(?,?,?,1)").bind(bName, bUrl, bDesc).run();
    await clearState(env, id);
    await log(env, "my_bot_add", `${bName}:${bUrl}`);
    const view = await adminMyBotsView(env);
    await send(env, chat, "✅ تمت إضافة البوت إلى قائمة «بوتاتي».\n\n" + view.text, view.keyboard);
    return true;
  }

  if (st.state === "admin_sham_config" && admin && text) {
    const parts = text.split("|").map(x => x.trim());
    const fee = Number(normalizeDigits(parts[0]));
    const buyMargin = Number(normalizeDigits(parts[1]));
    const sellMargin = Number(normalizeDigits(parts[2]));
    if (parts.length !== 3 || ![fee, buyMargin, sellMargin].every(Number.isFinite) || fee < 0 || fee > 100 || buyMargin < 0 || buyMargin > 50 || sellMargin < 0 || sellMargin > 50) {
      await send(env, chat, `الصيغة غير صحيحة. أرسل القيم بهذا الترتيب:
<code>الأجور لكل 100$ | هامش الشراء % | هامش المبيع %</code>
مثال: <code>1 | 0.5 | 0.5</code>`, { inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_panel" }]] });
      return true;
    }
    await putSetting(env, "sham_fee_per_100_usd", String(fee));
    await putSetting(env, "sham_buy_margin_pct", String(buyMargin));
    await putSetting(env, "sham_sell_margin_pct", String(sellMargin));
    await clearState(env, id);
    await log(env, "sham_exchange_config", `fee100=${fee};buy_margin=${buyMargin};sell_margin=${sellMargin}`);
    await send(env, chat, `✅ تم حفظ إعدادات الصرافة.
الأجور: ${fmt(fee, 4)}$ لكل 100$
هامش الشراء: ${fmt(buyMargin, 4)}%
هامش المبيع: ${fmt(sellMargin, 4)}%`, await adminKeyboard(env));
    return true;
  }

  if (st.state === "admin_sham_complete" && admin && text) {
    const exId = Number(st.data.ex_id);
    const parts = text.split("|").map(s => s.trim());
    const deliveredAmt = parts[0] || text.trim();
    const note = parts.slice(1).join("|").trim();
    const res = await processShamDecision(env, exId, "complete", deliveredAmt, note, String(id));
    await clearState(env, id);
    if (!res.ok) {
      await send(env, chat, `⚠️ ${esc(res.error)}`, await adminKeyboard(env));
      return true;
    }
    const view = await adminShamRequestsView(env,"completed","all");
    await send(env, chat, `✅ تم اعتماد الطلب <b>#${exId}</b> ونُقل تلقائياً إلى قسم العمليات المكتملة.\n\n` + view.text, view.keyboard);
    return true;
  }

  if (st.state === "admin_rate" && admin && text) {
    const p = text.trim().split(/\s+/);
    const code = String(p[0] || "").toUpperCase();
    const buy = num(p[1]), sell = num(p[2]);
    const n = CURRENCIES[code];

    if (!n || !buy || !sell) {
      await send(env, chat, "الصيغة الصحيحة:\nUSD 12000 12500", {
        inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_panel" }]]
      });
      return true;
    }

    await saveRate(env, code, buy, sell);
    await clearState(env, id);
    await send(env, chat, "✅ تم حفظ السعر وتحويل الوضع إلى يدوي، وتم فحص التنبيهات.", await adminKeyboard(env));
    return true;
  }

  if (st.state === "admin_gold" && admin && text) {
    const p = text.trim().split(/\s+/);
    const k = Number(normalizeDigits(p[0])), price = num(p[1]);
    const usd = await getRate(env, "USD");
    const usdSell = Number(usd?.sell);

    if (!KARATS.includes(k) || !price) {
      await send(env, chat, "الصيغة الصحيحة:\n21 1500000\n\nالترتيب: العيار، سعر الغرام بالليرة السورية.", {
        inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_panel" }]]
      });
      return true;
    }

    const hasUsd = Number.isFinite(usdSell) && usdSell > 0;
    const priceUsd = hasUsd ? price / usdSell : 0;
    await saveGold(env, k, price, priceUsd);
    await clearState(env, id);
    const note = hasUsd ? "" : "\n⚠️ تنبيه: لم يتوفر سعر مبيع للدولار (USD) فتم ضبط القيمة بالدولار على 0.";
    await send(env, chat, "✅ تم حفظ سعر الذهب." + note, await adminKeyboard(env));
    return true;
  }

  if (st.state === "admin_faq" && admin && text) {
    const parts = text.split("|");
    if (parts.length < 2) {
      await send(env, chat, "أرسل السؤال والجواب بهذا الشكل:\nالسؤال | الجواب", {
        inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_panel" }]]
      });
      return true;
    }

    await database(env).prepare("INSERT INTO faq(question_ar,answer_ar) VALUES(?,?)").bind(parts[0].trim(), parts.slice(1).join("|").trim()).run();
    await clearState(env, id);
    await send(env, chat, "✅ تمت إضافة السؤال الشائع.", await adminKeyboard(env));
    return true;
  }

  if (st.state === "admin_reply" && admin && text) {
    const target = String(st.data.target || "");
    const supportId = Number(st.data.support_id || 0);
    if (!/^\d+$/.test(target)) {
      await clearState(env,id);
      await send(env,chat,"⚠️ معرف المستخدم غير صالح.",await adminKeyboard(env));
      return true;
    }
    if (supportId > 0) {
      const ticket = await database(env).prepare("SELECT id FROM support_messages WHERE id=? AND telegram_id=?").bind(supportId,target).first();
      if (!ticket) {
        await clearState(env,id);
        await send(env,chat,"⚠️ طلب الدعم غير موجود.",await adminKeyboard(env));
        return true;
      }
      await database(env).prepare("UPDATE support_messages SET admin_reply=?,status='replied',replied_at=? WHERE id=? AND telegram_id=?").bind(text.slice(0,MAX_SUPPORT_REPLY_CHARS),now(),supportId,target).run();
    }
    await send(env,target,`📩 <b>${supportId > 0 ? "رد الإدارة على طلب الدعم #" + supportId : "رد الإدارة"}</b>\n\n${esc(text)}`);
    await clearState(env,id);
    await send(env,chat,"✅ تم إرسال الرد.",await adminKeyboard(env));
    return true;
  }

  if (st.state === "admin_maint_msg" && admin && text) {
    const msg = text.trim();
    if (!msg || msg.length > 1500) {
      await send(env, chat, "أرسل رسالة صيانة صالحة (حتى 1500 حرف).", {
        inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_panel" }]]
      });
      return true;
    }
    await putSetting(env, "maintenance_msg", msg);
    await clearState(env, id);
    await log(env, "maintenance_msg", "Updated maintenance message");
    await send(env, chat, "✅ تم تحديث رسالة الصيانة.", await adminKeyboard(env));
    return true;
  }

  if (st.state === "admin_ad_text" && admin && text) {
    const adText = text.trim();
    if (!adText || adText.length > 2000) {
      await send(env, chat, "أرسل نصاً تحفيزياً صالحاً (حتى 2000 حرف).", {
        inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_panel" }]]
      });
      return true;
    }
    await putSetting(env, "ad_promo_text", adText);
    await clearState(env, id);
    await log(env, "ad_promo_update", "Updated ad promo text");
    await send(env, chat, "✅ تم حفظ النص التحفيزي للإعلان الممول بنجاح.", await adminKeyboard(env));
    return true;
  }

  if (st.state === "admin_ad_plan" && admin && text) {
    const parts = text.split("|").map(s => s.trim());
    const label = parts[0] || "";
    const hours = Number(parts[1]);
    const priceText = parts.slice(2).join("|").trim();

    if (!label || !Number.isFinite(hours) || hours <= 0 || hours > 8760 || !priceText) {
      await send(env, chat, "الصيغة الصحيحة:\n<code>التسمية | عدد_الساعات | السعر</code>\nمثال: <code>48 ساعة | 48 | 18$</code>", {
        inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_ad_plans" }]]
      });
      return true;
    }

    await database(env).prepare("INSERT INTO ad_plans(label,duration_hours,price_text,active) VALUES(?,?,?,1)").bind(label, Math.round(hours), priceText).run();
    await setState(env, id, "admin_ad_plan");
    await log(env, "ad_plan_add", `${label}:${hours}h:${priceText}`);
    const view = await adminAdPlansView(env);
    await send(env, chat, "✅ تمت إضافة باقة الإعلان.\n\n" + view.text, view.keyboard);
    return true;
  }

  if (st.state === "admin_edit_ad_plan" && admin && text) {
    const planId = Number(st.data?.plan_id);
    const parts = text.split("|").map(s => s.trim());
    const label = parts[0] || "";
    const hours = Number(parts[1]);
    const priceText = parts.slice(2).join("|").trim();

    if (!Number.isInteger(planId) || planId <= 0 || !label || !Number.isFinite(hours) || hours <= 0 || hours > 8760 || !priceText) {
      await send(env, chat, "الصيغة الصحيحة للتعديل:\n<code>التسمية الجديدة | عدد_الساعات | السعر الجديد</code>\nمثال: <code>48 ساعة | 48 | 15$</code>", {
        inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_ad_plans" }]]
      });
      return true;
    }

    await database(env).prepare("UPDATE ad_plans SET label=?, duration_hours=?, price_text=? WHERE id=? AND active=1").bind(label, Math.round(hours), priceText, planId).run();
    await setState(env, id, "admin_ad_plan");
    await log(env, "ad_plan_edit", `id=${planId};${label}:${hours}h:${priceText}`);
    const view = await adminAdPlansView(env);
    await send(env, chat, `✅ تم تعديل الباقة #${planId} بنجاح.\n\n` + view.text, view.keyboard);
    return true;
  }

  return false;
}

async function saveRate(env, code, buy, sell) {
  const oldRow = await getRate(env, code);
  const prevMap = new Map();
  if (oldRow && Number(oldRow.sell) > 0) {
    prevMap.set(code, { buy: Number(oldRow.buy), sell: Number(oldRow.sell) });
  }

  const n = CURRENCIES[code];
  await database(env).prepare(`
    INSERT INTO exchange_rates(
      currency_code,name_ar,name_en,buy,sell,source,updated_at
    ) VALUES(?,?,?,?,?,'Manual',?)
    ON CONFLICT(currency_code) DO UPDATE SET
      buy=excluded.buy,sell=excluded.sell,
      source='Manual',updated_at=excluded.updated_at
  `).bind(code, n[0], n[1], buy, sell, now()).run();

  await putSetting(env, "price_mode", "manual");
  await log(env, "set_rate", `${code}:${buy}/${sell}`);
  await checkAndPostRateFluctuations(env, prevMap, [{ code, buy, sell }]);
  await checkAlerts(env);
}

async function saveGold(env, k, priceSyp, priceUsd) {
  await database(env).prepare(`
    INSERT INTO gold_prices(karat,price_syp,price_usd,updated_at)
    VALUES(?,?,?,?)
    ON CONFLICT(karat) DO UPDATE SET
      price_syp=excluded.price_syp,
      price_usd=excluded.price_usd,
      updated_at=excluded.updated_at
  `).bind(k, priceSyp, priceUsd, now()).run();

  await putSetting(env, "price_mode", "manual");
  await log(env, "set_gold", `${k}:${priceSyp}`);
}

async function guardAccess(env, chat, id, chatType, lang, isCallback = false, knownBanInfo = null) {
  const admin = await isAdmin(env, id, chatType);
  const banInfo = knownBanInfo || await isUserBanned(env, id);
  if (banInfo.banned && !admin) {
    const banMsg = `🚫 <b>${lang === "en" ? "Account Banned" : "حسابك محظور"}</b>${banInfo.reason ? `\n${lang === "en" ? "Reason" : "السبب"}: ${esc(banInfo.reason)}` : ""}`;
    if (!isCallback) await send(env, chat, banMsg);
    return { ok: false, admin, reason: "banned", banMsg };
  }

  const maintActive = (await setting(env, "maintenance_mode", "0")) === "1";
  if (maintActive && !admin) {
    const maintMsg = await setting(env, "maintenance_msg", "البوت قيد الصيانة حالياً، يرجى المحاولة لاحقاً.");
    if (!isCallback) await send(env, chat, `🛠 <b>${lang === "en" ? "Maintenance Mode" : "وضع الصيانة"}</b>\n\n${esc(maintMsg)}`);
    return { ok: false, admin, reason: "maintenance", maintMsg };
  }

  const subCheck = await checkForceSub(env, id, admin);
  if (!subCheck.ok) {
    const prompt = forceSubPrompt(lang, subCheck.url, Boolean(subCheck.verificationError));
    if (!isCallback) await send(env, chat, prompt.text, prompt.keyboard);
    return { ok: false, admin, reason: "force_sub", prompt };
  }

  return { ok: true, admin };
}


async function processReferralStart(env, invitedId, referralCode, lang = "ar") {
  if ((await setting(env, "feat_referrals", "0")) !== "1") return { ok: false, reason: "disabled" };
  const inviterId = String(referralCode || "").trim();
  if (!/^\d{1,20}$/.test(inviterId) || inviterId === String(invitedId)) return { ok: false, reason: "invalid" };

  const inviter = await database(env).prepare(
    "SELECT telegram_id FROM users WHERE telegram_id=?"
  ).bind(inviterId).first();
  if (!inviter) return { ok: false, reason: "unknown_inviter" };

  const reward = Math.max(0, Math.min(100000000, Math.floor(Number(await setting(env, "points_referral_reward", "200")) || 0)));
  const idem = `referral_reward:${invitedId}`;
  const ts = now();
  const results = await database(env).batch([
    database(env).prepare(`
      INSERT OR IGNORE INTO referrals(
        inviter_telegram_id, invited_telegram_id, referral_code,
        status, reward_points, qualified_at, rewarded_at, created_at
      ) VALUES(?,?,?,'rewarded',?,?,?,?)
    `).bind(inviterId, invitedId, inviterId, reward, ts, reward > 0 ? ts : null, ts),
    database(env).prepare(`
      INSERT OR IGNORE INTO points_ledger(
        telegram_id, amount_signed, operation_type, source_type, source_id,
        customer_description, idempotency_key, created_at
      )
      SELECT ?, ?, 'credit', 'referral', ?, ?, ?, ?
      WHERE changes() = 1 AND ? > 0
    `).bind(inviterId, reward, invitedId,
      lang === "en" ? "Successful referral reward" : "مكافأة إحالة ناجحة",
      idem, ts, reward),
    database(env).prepare(`
      INSERT INTO points_accounts(telegram_id, cached_balance, created_at, updated_at)
      SELECT ?, ?, ?, ?
      WHERE changes() = 1
      ON CONFLICT(telegram_id) DO UPDATE SET
        cached_balance = points_accounts.cached_balance + excluded.cached_balance,
        updated_at = excluded.updated_at
    `).bind(inviterId, reward, ts, ts)
  ]);

  const inserted = Number(results?.[0]?.meta?.changes || 0) === 1;
  if (!inserted) return { ok: false, reason: "already_referred" };

  if (reward > 0) {
    try {
      await send(env, inviterId,
        lang === "en"
          ? `🎉 A friend joined through your referral link. You earned ${reward} points!`
          : `🎉 انضم صديق عبر رابط دعوتك!\nتمت إضافة ${reward} نقطة إلى رصيدك.`
      );
    } catch (e) {
      console.error("Referral notification failed", e);
    }
  }
  return { ok: true, reward };
}

async function pointsWalletView(env,userId,lang="ar"){
 const en=lang==="en",uid=String(userId);
 const [a,rate]=await Promise.all([
  database(env).prepare("SELECT COALESCE((SELECT cached_balance FROM points_accounts WHERE telegram_id=?),0) balance,COALESCE(SUM(CASE WHEN amount_signed>0 THEN amount_signed ELSE 0 END),0) earned,COALESCE(SUM(CASE WHEN amount_signed<0 THEN -amount_signed ELSE 0 END),0) spent FROM points_ledger WHERE telegram_id=?").bind(uid,uid).first(),
  setting(env,"points_per_currency_unit","0")
 ]);
 const n=Number(rate||0),rateText=n>0?(en?"1 SYP = ":"كل 1 ل.س = ")+fmt(n)+(en?" points":" نقطة"):(en?"Not configured":"غير محدد");
 const text=(en?"⭐ <b>My Points Wallet</b>":"⭐ <b>محفظة نقاطي</b>")+"\n━━━━━━━━━━━━━━━━━━\n"+(en?"💰 Balance: ":"💰 الرصيد: ")+"<b>"+fmt(a?.balance||0)+"</b> "+(en?"points":"نقطة")+"\n"+(en?"💱 Rate: ":"💱 سعر الرصيد: ")+"<b>"+esc(rateText)+"</b>\n"+(en?"📈 Total earned: ":"📈 إجمالي المكتسب: ")+"<b>"+fmt(a?.earned||0)+"</b>\n"+(en?"📉 Total used: ":"📉 إجمالي المستخدم: ")+"<b>"+fmt(a?.spent||0)+"</b>";
 const rows=[
  [{text:en?"📚 Points history":"📚 سجل النقاط",callback_data:"points_history_0_all_day"}],
  [{text:en?"📤 Redemption requests":"📤 طلبات استبدال النقاط",callback_data:"my_redemptions"}],
  [{text:en?"📜 Promo code history":"📜 سجل الأكواد",callback_data:"my_promo_history"}]
 ];
 if((await setting(env,"raffles_enabled","0"))==="1")rows.unshift([{text:en?"🎟 Raffles":"🎟 المسابقات",callback_data:"raffles_list"},{text:en?"🎫 My tickets":"🎫 تذاكري",callback_data:"raffle_my_tickets"}]);
 if((await setting(env,"points_promo_enabled","0"))==="1")rows.push([{text:en?"🎟 Redeem promo code":"🎟 استبدال كود ترويجي",callback_data:"points_promo_start"}]);
 if((await setting(env,"points_topup_enabled","0"))==="1")rows.push([{text:en?"💳 Top up":"💳 شحن النقاط",callback_data:"points_topup_start"}]);
 if((await setting(env,"points_redemption_enabled","0"))==="1")rows.push([{text:en?"💸 Redeem points":"💸 استبدال النقاط",callback_data:"points_redeem_start"}]);
 rows.push(...actionBar(lang,{back:"home",cancel:false,includeHome:true}).inline_keyboard);
 return {text,keyboard:{inline_keyboard:rows}};
}
async function pointsHistoryView(env,userId,lang="ar",page=0,type="all",period="all"){
 const en=lang==="en",size=30,p=Math.max(0,Number(page)||0),w=["telegram_id=?"],b=[String(userId)];
 if(type==="earned")w.push("amount_signed>0");if(type==="spent")w.push("amount_signed<0");
 if(period==="day")w.push("date(created_at,'+3 hours')=date('now','+3 hours')");
 if(period==="week")w.push("date(created_at,'+3 hours')>=date('now','+3 hours','-'||((CAST(strftime('%w',datetime('now','+3 hours')) AS INTEGER)+6)%7)||' days') AND date(created_at,'+3 hours')<date('now','+3 hours','+'||(7-((CAST(strftime('%w',datetime('now','+3 hours')) AS INTEGER)+6)%7))||' days')");
 if(period==="month")w.push("date(created_at,'+3 hours')>=date('now','+3 hours','start of month') AND date(created_at,'+3 hours')<date('now','+3 hours','start of month','+1 month')");
 if(period==="year")w.push("date(created_at,'+3 hours')>=date('now','+3 hours','start of year') AND date(created_at,'+3 hours')<date('now','+3 hours','start of year','+1 year')");
 const q=await database(env).prepare("SELECT id,amount_signed,customer_description,created_at FROM points_ledger WHERE "+w.join(" AND ")+" ORDER BY id DESC LIMIT ? OFFSET ?").bind(...b,size+1,p*size).all(),list=q.results||[],items=list.slice(0,size),buttons=[];
 for(let i=0;i<items.length;i+=6){buttons.push(items.slice(i,i+6).map((x,j)=>({text:String(i+j+1+p*size),callback_data:"points_history_view_"+x.id+"_"+p+"_"+type+"_"+period,style:"primary"})));}
 const nav=[];if(p)nav.push({text:en?"⬅️ Previous":"⬅️ السابق",callback_data:"points_history_"+(p-1)+"_"+type+"_"+period});if(list.length>size)nav.push({text:en?"Next ➡️":"التالي ➡️",callback_data:"points_history_"+(p+1)+"_"+type+"_"+period});if(nav.length)buttons.push(nav);
 buttons.push(
  [{text:en?"Today 📅":"اليوم 📅",callback_data:"points_history_0_"+type+"_day"},{text:en?"This week 🗓️":"هذا الأسبوع 🗓️",callback_data:"points_history_0_"+type+"_week"}],
  [{text:en?"This month 📆":"هذا الشهر 📆",callback_data:"points_history_0_"+type+"_month"},{text:en?"This year 📊":"هذه السنة 📊",callback_data:"points_history_0_"+type+"_year"}],
  [{text:en?"All operations 📚":"كل العمليات 📚",callback_data:"points_history_0_"+type+"_all"}],
  [{text:en?"↩️ Back to points wallet":"العودة إلى محفظة نقاطي",callback_data:"my_points"}],
  [{text:en?"🏠 Back to main menu":"العودة إلى الرئيسية",callback_data:"home"}]
 );
 return {text:(en?"📚 <b>Points history</b>":"📚 <b>سجل النقاط</b>")+"\n━━━━━━━━━━━━━━━━━━\n"+(items.length?(en?"Select a number to view transaction details.":"اختر رقم الحركة لعرض تفاصيلها."):(en?"No records.":"لا توجد حركات."))+"\n"+(en?"Page ":"الصفحة ")+(p+1),keyboard:{inline_keyboard:buttons}};
}
async function pointsHistoryDetailView(env,userId,entryId,lang="ar",page=0) {
  const en=lang==="en",uid=String(userId);
  const r=await database(env).prepare("SELECT id,amount_signed,customer_description,created_at FROM points_ledger WHERE id=? AND telegram_id=?").bind(Number(entryId),uid).first();
  if(!r)return null;
  const amount=Number(r.amount_signed)||0,ref="SC-PT-"+String(r.id).padStart(8,"0");
  const text=en
    ? "🧾 <b>Points transaction details</b>\n━━━━━━━━━━━━━━━━━━\n<b>"+esc(r.customer_description||"Points transaction")+"</b>\n\nAmount: <b>"+(amount>0?"+":"−")+fmt(Math.abs(amount))+" points</b>\nReference: <code>"+ref+"</code>\nDate: "+esc(fmtSyriaShortDate(r.created_at,lang))
    : "🧾 <b>تفاصيل حركة النقاط</b>\n━━━━━━━━━━━━━━━━━━\n<b>"+esc(r.customer_description||"حركة نقاط")+"</b>\n\nالمبلغ: <b>"+(amount>0?"+":"−")+fmt(Math.abs(amount))+" نقطة</b>\nالرقم المرجعي: <code>"+ref+"</code>\nالتاريخ: "+esc(fmtSyriaShortDate(r.created_at,lang));
  return {text,keyboard:{inline_keyboard:[
    [{text:en?"⬅️ Back to history":"⬅️ العودة إلى السجل",callback_data:"points_history_"+Math.max(0,Number(page)||0)}],
    [{text:en?"🏠 Home":"🏠 الرئيسية",callback_data:"home"}]
  ]}};
}

async function payoutMethodsAdminView(env) {
 const rows=await database(env).prepare("SELECT id,method_key,display_name,instructions,is_enabled FROM payout_methods ORDER BY sort_order,id").all(),list=rows.results||[];
 const lines=list.map(x=>"• <b>"+esc(x.display_name)+"</b> — "+(Number(x.is_enabled)?"🟢 مفعّلة":"🔴 متوقفة")+"\n"+esc(x.instructions||"—"));
 const buttons=list.flatMap(x=>[[{text:(Number(x.is_enabled)?"🔴 تعطيل ":"🟢 تفعيل ")+x.display_name,callback_data:"adm_payout_toggle_"+x.id}],[{text:"✏️ تعديل "+x.display_name,callback_data:"adm_payout_edit_"+x.id},{text:"🗑 حذف",callback_data:"adm_payout_delete_"+x.id}]]);
 buttons.unshift([{text:"➕ إضافة وسيلة استلام",callback_data:"adm_payout_add"}]);buttons.push([{text:"⬅️ رجوع",callback_data:"adm_points_home"}]);
 return {text:"💳 <b>وسائل استلام الأموال</b>\n━━━━━━━━━━━━━━━━━━\n"+(lines.join("\n\n")||"لا توجد وسائل."),keyboard:{inline_keyboard:buttons}};
}
async function pointsPromoAdminView(env) {
  const [summary, codes, recent] = await Promise.all([
    database(env).prepare("SELECT COUNT(*) AS total, COALESCE(SUM(used_count),0) AS used FROM points_promo_codes").first(),
    database(env).prepare("SELECT id,code,reward_points,max_uses,used_count,is_active,created_at FROM points_promo_codes ORDER BY id DESC LIMIT 12").all(),
    database(env).prepare("SELECT r.telegram_id,r.reward_points,r.created_at,c.code FROM points_promo_redemptions r JOIN points_promo_codes c ON c.id=r.code_id ORDER BY r.id DESC LIMIT 10").all()
  ]);
  const codeLines=(codes.results||[]).map(x=>"• <b>"+esc(x.code)+"</b> — "+fmt(x.reward_points)+" نقطة | "+fmt(x.used_count)+"/"+fmt(x.max_uses)+" | "+(Number(x.is_active)===1?"🟢 فعال":"🔴 متوقف")+"\n"+esc(x.created_at||""));
  const usageLines=(recent.results||[]).map(x=>"• <code>"+esc(x.telegram_id)+"</code> استخدم <b>"+esc(x.code)+"</b> (+ "+fmt(x.reward_points)+") | "+esc(x.created_at||""));
  const enabled=(await setting(env,"points_promo_enabled","0"))==="1";
  return {text:"🎟 <b>إدارة الأكواد الترويجية</b>\n━━━━━━━━━━━━━━━━━━\nعدد الأكواد: <b>"+fmt(Number(summary?.total||0))+"</b>\nإجمالي الاستخدامات: <b>"+fmt(Number(summary?.used||0))+"</b>\nالحالة العامة: "+(enabled?"🟢 مفعّلة":"🔴 متوقفة")+"\n\n<b>الأكواد:</b>\n"+(codeLines.join("\n")||"لا توجد أكواد بعد.")+"\n\n<b>آخر عمليات الاستخدام:</b>\n"+(usageLines.join("\n")||"لا توجد عمليات استخدام بعد."),keyboard:{inline_keyboard:[
    [{text:"➕ إنشاء كود جديد",callback_data:"adm_points_promo_create"},{text:enabled?"🔴 إيقاف الأكواد":"🟢 تفعيل الأكواد",callback_data:"adm_points_promo_toggle"}],
    ...(codes.results||[]).map(x=>[{text:(Number(x.is_active)===1?"🔴 إيقاف ":"🟢 تفعيل ")+x.code,callback_data:"adm_ppc_toggle_"+x.id}]),
    [{text:"⬅️ رجوع إلى إدارة النقاط",callback_data:"adm_points_home"}]
  ]}};
}

function pointsPromoWizardView(step, draft = {}) {
  const cancel = { text: "✖️ إلغاء", callback_data: "adm_ppw_cancel" };
  const back = { text: "⬅️ رجوع", callback_data: "adm_ppw_back" };
  const code = esc(String(draft.code || "—"));
  if (step === "code") return { text: "🎟 <b>إنشاء كود ترويجي — الخطوة 1 من 3</b>\nأرسل نص الكود فقط (4 إلى 24 حرفاً/رقماً).\nالمسموح: A-Z و0-9 والشرطة والشرطة السفلية.", keyboard: { inline_keyboard: [[cancel]] } };
  if (step === "reward") return { text: "⭐ <b>إنشاء كود ترويجي — الخطوة 2 من 3</b>\nالكود: <code>" + code + "</code>\nأرسل عدد نقاط المكافأة فقط (1 إلى 1,000,000,000).", keyboard: { inline_keyboard: [[back, cancel]] } };
  if (step === "max_uses") return { text: "🔢 <b>إنشاء كود ترويجي — الخطوة 3 من 3</b>\nالكود: <code>" + code + "</code>\nالمكافأة: <b>" + fmt(draft.reward_points) + " نقطة</b>\nأرسل الحد الأقصى للاستخدامات (1 إلى 1,000,000,000).", keyboard: { inline_keyboard: [[back, cancel]] } };
  return { text: "🧾 <b>مراجعة الكود قبل الإنشاء</b>\n━━━━━━━━━━━━━━━━━━\nالكود: <code>" + code + "</code>\nالمكافأة: <b>" + fmt(draft.reward_points) + " نقطة</b>\nالحد الأقصى: <b>" + fmt(draft.max_uses) + " استخدام</b>\nقاعدة الاستخدام: مرة واحدة لكل مستخدم.\n\nلن يُنشأ الكود قبل ضغط زر التأكيد.", keyboard: { inline_keyboard: [
    [{ text: "✏️ تعديل الكود", callback_data: "adm_ppw_edit_code" }],
    [{ text: "✏️ تعديل المكافأة", callback_data: "adm_ppw_edit_reward" }],
    [{ text: "✏️ تعديل حد الاستخدام", callback_data: "adm_ppw_edit_limit" }],
    [{ text: "✅ تأكيد إنشاء الكود", callback_data: "adm_ppw_confirm", style: "success" }],
    [cancel]
  ] } };
}

async function redeemPointsPromoCode(env,userId,rawCode) {
  const uid=String(userId), code=String(rawCode||"").trim();
  if(!/^[A-Za-z0-9_-]{4,24}$/.test(code)) return {ok:false,error:"صيغة الكود غير صحيحة. تحقق من الحروف والأرقام."};
  if((await setting(env,"points_promo_enabled","0"))!=="1") return {ok:false,error:"خدمة الأكواد الترويجية متوقفة حالياً."};
  const row=await database(env).prepare("SELECT id,reward_points,max_uses,used_count,is_active FROM points_promo_codes WHERE code=? COLLATE BINARY").bind(code).first();
  if(!row) return {ok:false,error:"الكود غير صحيح أو غير موجود."};
  const codeId=Number(row.id);
  const result=await database(env).batch([
    database(env).prepare("INSERT OR IGNORE INTO points_accounts(telegram_id) VALUES(?)").bind(uid),
    database(env).prepare("INSERT OR IGNORE INTO points_promo_redemptions(code_id,telegram_id,reward_points) SELECT id,?,reward_points FROM points_promo_codes WHERE id=? AND code=? COLLATE BINARY AND is_active=1 AND used_count<max_uses AND NOT EXISTS(SELECT 1 FROM points_promo_redemptions WHERE code_id=? AND telegram_id=?)").bind(uid,codeId,code,codeId,uid),
    database(env).prepare("UPDATE points_promo_codes SET used_count=used_count+1 WHERE id=? AND is_active=1 AND used_count<max_uses AND changes()=1").bind(codeId),
    database(env).prepare("UPDATE points_accounts SET cached_balance=cached_balance+(SELECT reward_points FROM points_promo_redemptions WHERE code_id=? AND telegram_id=?) ,updated_at=? WHERE telegram_id=? AND changes()=1").bind(codeId,uid,now(),uid),
    database(env).prepare("INSERT INTO points_ledger(telegram_id,amount_signed,operation_type,source_type,source_id,customer_description,idempotency_key,created_at) SELECT telegram_id,reward_points,'credit','promo_code',CAST(code_id AS TEXT),'مكافأة كود ترويجي: '||?,'promo_code:'||code_id||':'||telegram_id,? FROM points_promo_redemptions WHERE code_id=? AND telegram_id=? AND changes()=1 AND ledger_entry_id IS NULL").bind(code,now(),codeId,uid),
    database(env).prepare("UPDATE points_promo_redemptions SET ledger_entry_id=(SELECT id FROM points_ledger WHERE idempotency_key='promo_code:'||points_promo_redemptions.code_id||':'||points_promo_redemptions.telegram_id) WHERE code_id=? AND telegram_id=? AND ledger_entry_id IS NULL AND EXISTS(SELECT 1 FROM points_ledger WHERE idempotency_key='promo_code:'||points_promo_redemptions.code_id||':'||points_promo_redemptions.telegram_id)").bind(codeId,uid)
  ]);
  const existing=await database(env).prepare("SELECT reward_points,ledger_entry_id FROM points_promo_redemptions WHERE code_id=? AND telegram_id=?").bind(codeId,uid).first();
  if(existing?.ledger_entry_id) {
    const awarded=Number(result?.[1]?.meta?.changes||0)===1;
    if(awarded) {
      await log(env,"points_promo_redeemed","code_id="+codeId+";user="+uid+";points="+Number(existing.reward_points)).catch(e=>console.error("Promo redemption audit log failed",String(e?.message||e).slice(0,180)));
      return {ok:true,points:Number(existing.reward_points),already:false};
    }
    return {ok:false,error:"لقد استخدمت هذا الكود مسبقاً. لا يمكن استخدام الكود نفسه أكثر من مرة."};
  }
  if(Number(row.is_active)!==1) return {ok:false,error:"هذا الكود متوقف حالياً."};
  if(Number(row.used_count)>=Number(row.max_uses)) return {ok:false,error:"انتهى العدد المسموح لاستخدام هذا الكود."};
  return {ok:false,error:"تعذر تفعيل الكود الآن. حاول مرة أخرى."};
}

async function adminPointsView(env) {
  const [summary, recent] = await Promise.all([
    database(env).prepare("SELECT COUNT(*) AS accounts, COALESCE(SUM(cached_balance),0) AS total, (SELECT COUNT(*) FROM admin_reward_grants) AS reward_count, (SELECT COALESCE(SUM(points_amount),0) FROM admin_reward_grants) AS reward_points FROM points_accounts").first(),
    database(env).prepare("SELECT telegram_id,amount_signed,admin_reason,admin_id,created_at FROM points_ledger WHERE operation_type='admin_adjustment' ORDER BY id DESC LIMIT 8").all()
  ]);
  const lines = (recent.results || []).map(r => "• <code>"+esc(r.telegram_id)+"</code> | "+(Number(r.amount_signed)>0?"+":"")+fmt(Number(r.amount_signed))+" | المدير: <code>"+esc(r.admin_id)+"</code> | السبب: "+esc(r.admin_reason)+" | "+esc(r.created_at));
  return { text: "⭐ <b>إدارة النقاط</b>\n━━━━━━━━━━━━━━━━━━\n👥 الحسابات: <b>"+fmt(Number(summary && summary.accounts || 0))+"</b>\n💰 مجموع الأرصدة: <b>"+fmt(Number(summary && summary.total || 0))+"</b> نقطة\n🎁 المكافآت اليدوية: <b>"+fmt(Number(summary && summary.reward_count || 0))+"</b> عملية | <b>"+fmt(Number(summary && summary.reward_points || 0))+"</b> نقطة\n\n🛡 <b>آخر التعديلات الإدارية</b>\n"+(lines.join("\n") || "لا توجد تعديلات إدارية مسجلة."), keyboard: { inline_keyboard: [[{text:"➕ إضافة / خصم نقاط",callback_data:"adm_points_adjust"}],[{text:"🎟 إدارة الأكواد الترويجية",callback_data:"adm_points_promo"}],[{text:"👥 إعدادات الإحالات والمكافآت",callback_data:"adm_referral_config"}],[{text:"💳 إعدادات شحن النقاط",callback_data:"adm_points_topup_config"},{text:(await setting(env,"points_topup_enabled","0"))==="1"?"🔴 إيقاف شحن النقاط":"🟢 تفعيل شحن النقاط",callback_data:"adm_points_topup_toggle"}],[{text:"📥 طلبات شحن النقاط",callback_data:"adm_points_topups"}],[{text:"💸 إعدادات استبدال النقاط",callback_data:"adm_points_redemption_config"},{text:(await setting(env,"points_redemption_enabled","0"))==="1"?"🔴 إيقاف الاستبدال":"🟢 تفعيل الاستبدال",callback_data:"adm_points_redemption_toggle"}],[{text:"💳 إدارة وسائل الاستلام",callback_data:"adm_payout_methods"}],[{text:"📤 طلبات الاستبدال",callback_data:"adm_points_redemptions"}],[{text:"⬅️ رجوع إلى لوحة الإدارة",callback_data:"adm_panel"}]] } };
}

async function adminPointsConfigWizardView(env, d) {
  const topup=d.kind==="topup",title=topup?"إعدادات شحن النقاط":"إعدادات استبدال النقاط";
  const steps=topup?["rate","minimum"]:["rate","minimum","maximum"];
  const labels=topup?{rate:"عدد النقاط لكل 1,000 ل.س",minimum:"الحد الأدنى للشحن بالليرة"}:{rate:"عدد النقاط لكل 1 ل.س",minimum:"الحد الأدنى بالنقاط",maximum:"الحد الأعلى بالنقاط (0 بلا سقف)"};
  const names={rate:"معدل التحويل",minimum:"الحد الأدنى",maximum:"الحد الأعلى"};
  const summary=topup?"• معدل التحويل: <b>"+fmt(d.rate)+" نقطة لكل 1,000 ل.س</b>\n• الحد الأدنى: <b>"+fmt(d.minimum)+" ل.س</b>":"• معدل التحويل: <b>"+fmt(d.rate)+" نقطة لكل 1 ل.س</b>\n• الحد الأدنى: <b>"+fmt(d.minimum)+" نقطة</b>\n• الحد الأعلى: <b>"+(Number(d.maximum)>0?fmt(d.maximum):"غير محدد")+"</b>";
  if(d.step==="review")return {text:"🧾 <b>مراجعة "+title+"</b>\n━━━━━━━━━━━━━━━━━━\n"+summary+"\n\nراجع القيم. لن يتم حفظها إلا بعد التأكيد.",keyboard:{inline_keyboard:[[{text:"✅ تأكيد وحفظ الإعدادات",callback_data:"adm_pcfg_confirm"}],[{text:"⬅️ رجوع للتعديل",callback_data:"adm_pcfg_back"}],[{text:"❌ إلغاء دون حفظ",callback_data:"adm_pcfg_cancel"}]]}};
  const index=steps.indexOf(d.step),current=d[d.step],limit=d.step==="rate"?100000000:d.step==="maximum"?1000000000000:1000000000000,keep=Number.isSafeInteger(Number(current))&&(d.step==="maximum"?(Number(current)>=0&&(Number(current)===0||Number(current)>=Number(d.minimum))):Number(current)>0)&&Number(current)<=limit;
  const text="⚙️ <b>"+title+"</b>\nالخطوة "+(index+1)+" من "+steps.length+" — "+names[d.step]+"\n\nأدخل قيمة واحدة فقط: <b>"+labels[d.step]+"</b>."+(keep?"\nالقيمة الحالية: <b>"+fmt(current)+"</b>":"");
  const keyboard={inline_keyboard:[...(keep?[[{text:"➡️ الاحتفاظ بالقيمة الحالية",callback_data:"adm_pcfg_keep"}]]:[]),...(index>0?[[{text:"⬅️ رجوع للخطوة السابقة",callback_data:"adm_pcfg_back"}]]:[]),[{text:"❌ إلغاء دون حفظ",callback_data:"adm_pcfg_cancel"}]]};
  return {text,keyboard};
}

async function applyAdminPointsAdjustment(env, adminId, targetId, amount, reason) {
  const uid=String(targetId), delta=Number(amount), why=String(reason||"").trim();
  if (!/^\d{1,20}$/.test(uid) || !Number.isSafeInteger(delta) || delta===0 || Math.abs(delta)>1000000000 || why.length<3 || why.length>300) return {ok:false,error:"بيانات التعديل غير صالحة."};
  const user=await database(env).prepare("SELECT telegram_id FROM users WHERE telegram_id=?").bind(uid).first();
  if (!user) return {ok:false,error:"المستخدم غير موجود."};
  const key="admin_points:"+String(adminId)+":"+crypto.randomUUID();
  const result=await database(env).batch([
    database(env).prepare("INSERT OR IGNORE INTO points_accounts(telegram_id) VALUES(?)").bind(uid),
    database(env).prepare("UPDATE points_accounts SET cached_balance=cached_balance+?,updated_at=? WHERE telegram_id=? AND cached_balance+?>=0").bind(delta,now(),uid,delta),
    database(env).prepare("INSERT INTO points_ledger(telegram_id,amount_signed,operation_type,source_type,source_id,customer_description,admin_reason,admin_id,idempotency_key) SELECT ?,?,'admin_adjustment','admin','',?,?,?,? WHERE changes()=1").bind(uid,delta,"تعديل إداري على رصيد النقاط",why,String(adminId),key),
    database(env).prepare("INSERT INTO admin_reward_grants(telegram_id,points_amount,reason,admin_id,ledger_entry_id,created_at) SELECT ?,?,?,?,id,? FROM points_ledger WHERE idempotency_key=? AND amount_signed>0 AND operation_type='admin_adjustment'").bind(uid,delta,why,String(adminId),now(),key)
  ]);
  if (Number(result && result[1] && result[1].meta && result[1].meta.changes || 0)!==1 || Number(result && result[2] && result[2].meta && result[2].meta.changes || 0)!==1) return {ok:false,error:delta<0?"الرصيد الحالي لا يكفي لإتمام الخصم.":"تعذر تسجيل التعديل، لم يتغير الرصيد."};
  await log(env,"points_admin_adjustment","target="+uid+";amount="+delta+";admin="+adminId+";reason="+why);
  return {ok:true};
}

async function pointsTopupsAdminView(env) {
  const rows = await database(env).prepare("SELECT id,telegram_id,points_amount,payment_amount,transaction_reference,created_at FROM points_topups WHERE status='pending' ORDER BY id ASC LIMIT 15").all();
  const list = rows.results || [];
  if (!list.length) return { text: "📥 <b>طلبات شحن النقاط</b>\n━━━━━━━━━━━━━━━━━━\nلا توجد طلبات معلقة حالياً.", keyboard: { inline_keyboard: [[{text:"⬅️ رجوع",callback_data:"adm_points_home"}]] } };
  const lines = list.map(x => "• <b>طلب #"+x.id+"</b> | المستخدم: <code>"+esc(x.telegram_id)+"</code>\nالمبلغ: <b>"+fmt(x.payment_amount)+" ل.س</b> | النقاط: <b>"+fmt(x.points_amount)+"</b>\nرقم العملية: <code>"+esc(x.transaction_reference)+"</code> | "+esc(x.created_at||""));
  const buttons = list.map(x => [{text:"🔎 مراجعة الطلب #"+x.id,callback_data:"adm_ptu_view_"+x.id}]);
  buttons.push([{text:"⬅️ رجوع إلى إدارة النقاط",callback_data:"adm_points_home"}]);
  return { text:"📥 <b>طلبات شحن النقاط المعلقة</b>\n━━━━━━━━━━━━━━━━━━\n"+lines.join("\n\n")+"\n\nاختر طلباً لعرض إثباته ومراجعته خطوة بخطوة.", keyboard:{inline_keyboard:buttons} };
}

async function pointsTopupReviewView(env, requestId) {
  const id=Number(requestId);
  if(!Number.isSafeInteger(id)||id<=0)return {ok:false,error:"رقم الطلب غير صالح."};
  const row=await database(env).prepare("SELECT id,telegram_id,points_amount,payment_amount,payment_currency,transaction_reference,proof_file_id,created_at FROM points_topups WHERE id=? AND status='pending'").bind(id).first();
  if(!row)return {ok:false,error:"الطلب غير موجود أو تمت مراجعته مسبقاً."};
  const text="💳 <b>مراجعة طلب شحن النقاط #"+row.id+"</b>\n━━━━━━━━━━━━━━━━━━\n👤 المستخدم: <code>"+esc(row.telegram_id)+"</code>\n💰 المبلغ المدفوع: <b>"+fmt(row.payment_amount)+" ل.س</b>\n⭐ النقاط المطلوبة: <b>"+fmt(row.points_amount)+"</b>\n🔢 رقم العملية: <code>"+esc(row.transaction_reference)+"</code>\n🕒 تاريخ الطلب: "+esc(row.created_at||"")+"\n\nاختر القرار. لن يتم اعتماد أو رفض الطلب قبل شاشة التأكيد التالية.";
  const keyboard={inline_keyboard:[
    [{text:"✅ اختيار اعتماد الشحن",callback_data:"adm_ptu_decide_ok_"+id}],
    [{text:"❌ اختيار رفض الطلب",callback_data:"adm_ptu_decide_no_"+id}],
    [{text:"⬅️ العودة إلى قائمة الطلبات",callback_data:"adm_ptu_list"}]
  ]};
  return {ok:true,row,text,keyboard};
}

async function reviewPointsTopup(env, adminId, requestId, decision) {
  const id = Number(requestId);
  if (!Number.isSafeInteger(id) || id <= 0 || !["approve","reject"].includes(decision)) return {ok:false,error:"بيانات الطلب غير صالحة."};
  const row = await database(env).prepare("SELECT * FROM points_topups WHERE id=? AND status='pending'").bind(id).first();
  if (!row) return {ok:false,error:"الطلب غير موجود أو تمت مراجعته مسبقاً."};
  const stamp = now();
  if (decision === "reject") {
    const res = await database(env).prepare("UPDATE points_topups SET status='rejected',admin_id=?,reviewed_at=? WHERE id=? AND status='pending'").bind(String(adminId),stamp,id).run();
    if (!res.meta?.changes) return {ok:false,error:"تم التعامل مع الطلب مسبقاً."};
    await log(env,"points_topup_rejected","id="+id+";user="+row.telegram_id+";admin="+adminId);
    try { await send(env,row.telegram_id,"❌ تم رفض طلب شحن النقاط رقم #"+id+". إذا كنت ترى أن هناك خطأ، يرجى التواصل مع الإدارة."); } catch {}
    return {ok:true,status:"rejected"};
  }
  const results = await database(env).batch([
    database(env).prepare("UPDATE points_topups SET status='approved',admin_id=?,reviewed_at=? WHERE id=? AND status='pending'").bind(String(adminId),stamp,id),
    database(env).prepare("INSERT OR IGNORE INTO points_accounts(telegram_id) SELECT telegram_id FROM points_topups WHERE id=? AND status='approved' AND reviewed_at=?").bind(id,stamp),
    database(env).prepare("UPDATE points_accounts SET cached_balance=cached_balance+(SELECT points_amount FROM points_topups WHERE id=?),updated_at=? WHERE telegram_id=(SELECT telegram_id FROM points_topups WHERE id=?) AND EXISTS(SELECT 1 FROM points_topups WHERE id=? AND status='approved' AND reviewed_at=? AND ledger_entry_id IS NULL)").bind(id,stamp,id,id,stamp),
    database(env).prepare("INSERT INTO points_ledger(telegram_id,amount_signed,operation_type,source_type,source_id,customer_description,idempotency_key,created_at) SELECT telegram_id,points_amount,'credit','sham_cash_topup',CAST(id AS TEXT),'شحن نقاط عبر شام كاش','points_topup:'||id,? FROM points_topups WHERE id=? AND status='approved' AND reviewed_at=? AND ledger_entry_id IS NULL AND changes()=1").bind(stamp,id,stamp),
    database(env).prepare("UPDATE points_topups SET ledger_entry_id=(SELECT id FROM points_ledger WHERE idempotency_key='points_topup:'||?) WHERE id=? AND status='approved' AND reviewed_at=? AND ledger_entry_id IS NULL AND EXISTS(SELECT 1 FROM points_ledger WHERE idempotency_key='points_topup:'||?)").bind(id,id,stamp,id)
  ]);
  const claimed = Number(results?.[0]?.meta?.changes || 0) === 1;
  const balanceChanged = Number(results?.[2]?.meta?.changes || 0) === 1;
  const ledgerInserted = Number(results?.[3]?.meta?.changes || 0) === 1;
  const linked = Number(results?.[4]?.meta?.changes || 0) === 1;
  if (!claimed || !balanceChanged || !ledgerInserted || !linked) return {ok:false,error:"تعذر اعتماد الطلب بالكامل. راجع الطلب وسجل النقاط قبل إعادة المحاولة."};
  await log(env,"points_topup_approved","id="+id+";user="+row.telegram_id+";points="+row.points_amount+";amount="+row.payment_amount+";admin="+adminId);
  try { await send(env,row.telegram_id,"🎉 <b>تم تأكيد شحن النقاط بنجاح!</b>\nتمت إضافة <b>"+fmt(row.points_amount)+" نقطة</b> إلى محفظتك مقابل "+fmt(row.payment_amount)+" ل.س."); } catch {}
  return {ok:true,status:"approved"};
}


async function createPointsRedemption(env, userId, pointsAmount, shamDetails, rateSnapshot, requestToken, payoutMethod={}) {
  const uid=String(userId), points=Number(pointsAmount), details=String(shamDetails||"").trim();
  const methodKey=String(payoutMethod.methodKey||"sham_cash"),methodName=String(payoutMethod.methodName||"شام كاش"),detailsSnapshot=String(payoutMethod.detailsSnapshot||details),feeAmountMinor=Number(payoutMethod.feeAmountMinor||0);
  const method=await database(env).prepare("SELECT display_name FROM payout_methods WHERE method_key=? AND is_enabled=1").bind(methodKey).first();
  const rate=Number(rateSnapshot), configuredRate=Number(await setting(env,"points_per_currency_unit","0")), minimum=Number(await setting(env,"points_min_redemption","0"));
  const maximum=Number(await setting(env,"points_max_redemption","0"));
  if ((await setting(env,"points_redemption_enabled","0"))!=="1") return {ok:false,error:"خدمة الاستبدال متوقفة حالياً."};
  if (!/^\d{1,20}$/.test(uid) || !Number.isSafeInteger(points) || points<=0 || points>1000000000000 ||
      !Number.isSafeInteger(rate) || rate<=0 || rate!==configuredRate || !Number.isSafeInteger(minimum) || minimum<=0 ||
      !Number.isSafeInteger(maximum) || maximum<0 || points<minimum || (maximum>0 && points>maximum) ||
      details.length<5 || details.length>300 || !method || method.display_name!==methodName || detailsSnapshot.length<5 || detailsSnapshot.length>300 || !Number.isSafeInteger(feeAmountMinor) || feeAmountMinor<0) return {ok:false,error:"بيانات طلب الاستبدال غير صالحة أو تغيرت الإعدادات."};
  const payout=Math.floor(points/rate);
  if (!Number.isSafeInteger(payout) || payout<=0) return {ok:false,error:"عدد النقاط لا ينتج عنه مبلغ تحويل صالح وفق السعر الحالي."};
  const requestKey=String(requestToken||"");
  if(!/^[a-f0-9-]{36}$/i.test(requestKey)) return {ok:false,error:"رمز الطلب غير صالح."};
  const existing=await database(env).prepare("SELECT id,points_amount,payout_amount,status FROM points_redemptions WHERE request_key=? LIMIT 1").bind(requestKey).first();
  if(existing?.status==="cancelled") return {ok:false,error:"لم يكتمل الطلب السابق ولم تُخصم نقاط. أعد المحاولة من المحفظة."};
  if(existing?.status==="rejected") return {ok:false,error:"تم رفض الطلب السابق وأُعيدت نقاطه بالفعل. إذا أردت المحاولة مجدداً فابدأ طلباً جديداً من المحفظة."};
  if(existing) return {ok:true,id:Number(existing.id),points:Number(existing.points_amount),payout:Number(existing.payout_amount),already:true};
  const stamp=now();
  let results;
  try {
    results=await database(env).batch([
    database(env).prepare("INSERT OR IGNORE INTO points_accounts(telegram_id) VALUES(?)").bind(uid),
    database(env).prepare("INSERT INTO points_redemptions(telegram_id,points_amount,payout_amount,payout_currency,conversion_rate,sham_cash_details,status,request_key,created_at,payout_method_key,payout_method_name_snapshot,payout_details_snapshot,fee_amount_minor) SELECT ?,?,?,'SYP',?,?, 'pending',?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM points_accounts WHERE telegram_id=? AND cached_balance>=?) AND EXISTS(SELECT 1 FROM payout_methods WHERE method_key=? AND is_enabled=1)")
      .bind(uid,points,payout,rate,details,requestKey,stamp,methodKey,methodName,detailsSnapshot,feeAmountMinor,uid,points,methodKey),
    database(env).prepare("UPDATE points_accounts SET cached_balance=cached_balance-?,updated_at=? WHERE telegram_id=? AND cached_balance>=? AND EXISTS(SELECT 1 FROM points_redemptions WHERE request_key=? AND status='pending')")
      .bind(points,stamp,uid,points,requestKey),
    database(env).prepare("INSERT INTO points_ledger(telegram_id,amount_signed,operation_type,source_type,source_id,customer_description,idempotency_key,created_at) SELECT telegram_id,-points_amount,'debit','points_redemption',CAST(id AS TEXT),'طلب استبدال نقاط عبر شام كاش','points_redemption:'||id,? FROM points_redemptions WHERE request_key=? AND status='pending' AND changes()=1")
      .bind(stamp,requestKey),
    database(env).prepare("UPDATE points_redemptions SET ledger_entry_id=(SELECT id FROM points_ledger WHERE idempotency_key='points_redemption:'||points_redemptions.id) WHERE request_key=? AND status='pending' AND EXISTS(SELECT 1 FROM points_ledger WHERE idempotency_key='points_redemption:'||points_redemptions.id)")
      .bind(requestKey),
    database(env).prepare("UPDATE points_redemptions SET status='cancelled' WHERE request_key=? AND status='pending' AND ledger_entry_id IS NULL")
      .bind(requestKey)
    ]);
  } catch(e) {
    const duplicate=await database(env).prepare("SELECT id,points_amount,payout_amount,status FROM points_redemptions WHERE request_key=? LIMIT 1").bind(requestKey).first();
    if(duplicate && !["cancelled","rejected"].includes(duplicate.status)) return {ok:true,id:Number(duplicate.id),points:Number(duplicate.points_amount),payout:Number(duplicate.payout_amount),already:true};
    if(duplicate?.status==="cancelled") return {ok:false,error:"لم يكتمل الطلب السابق ولم تُخصم نقاط. أعد المحاولة من المحفظة."};
    if(duplicate?.status==="rejected") return {ok:false,error:"تم رفض الطلب السابق وأُعيدت نقاطه بالفعل. ابدأ طلباً جديداً من المحفظة."};
    throw e;
  }
  const requestCreated=Number(results?.[1]?.meta?.changes||0)===1;
  const balanceDebited=Number(results?.[2]?.meta?.changes||0)===1;
  const ledgerCreated=Number(results?.[3]?.meta?.changes||0)===1;
  const linked=Number(results?.[4]?.meta?.changes||0)===1;
  if(!requestCreated || !balanceDebited || !ledgerCreated || !linked) {
    const current=await database(env).prepare("SELECT cached_balance FROM points_accounts WHERE telegram_id=?").bind(uid).first();
    return {ok:false,error:Number(current?.cached_balance||0)<points?"رصيد النقاط غير كافٍ لإتمام الطلب.":"تعذر تسجيل طلب الاستبدال؛ لم يتم خصم النقاط."};
  }
  const requestRow=await database(env).prepare("SELECT id FROM points_redemptions WHERE request_key=? AND status='pending' AND ledger_entry_id IS NOT NULL LIMIT 1").bind(requestKey).first();
  const id=Number(requestRow?.id||0);
  if(!id) return {ok:false,error:"تم تسجيل الحجز لكن تعذر استرجاع رقم الطلب. راجع الإدارة قبل إعادة المحاولة."};
  await log(env,"points_redemption_submitted","id="+id+";user="+uid+";points="+points+";payout="+payout+";currency=SYP");
  return {ok:true,id,points,payout};
}

async function pointsRedemptionsAdminView(env) {
  const rows=await database(env).prepare("SELECT id,telegram_id,points_amount,payout_amount,payout_currency,sham_cash_details,payout_method_name_snapshot,payout_details_snapshot,fee_amount_minor,status,created_at FROM points_redemptions WHERE status IN ('pending','approved') ORDER BY id ASC LIMIT 15").all();
  const list=rows.results||[];
  if(!list.length) return {text:"📤 <b>طلبات استبدال النقاط</b>\n━━━━━━━━━━━━━━━━━━\nلا توجد طلبات بانتظار الدفع أو المراجعة حالياً.",keyboard:{inline_keyboard:[[{text:"⬅️ رجوع",callback_data:"adm_points_home"}]]}};
  const lines=list.map(x=>"• <b>طلب #"+x.id+"</b> | <code>"+esc(x.telegram_id)+"</code>\nالوسيلة: <b>"+esc(x.payout_method_name_snapshot||"شام كاش")+"</b>\nالنقاط: <b>"+fmt(x.points_amount)+"</b> → المبلغ: <b>"+fmt(x.payout_amount)+" "+esc(x.payout_currency)+"</b>\nبيانات الاستلام: <code>"+esc(x.payout_details_snapshot||x.sham_cash_details)+"</code>\nالرسوم: <b>"+fmt(x.fee_amount_minor||0)+"</b>\nالحالة: <b>"+(x.status==="approved"?"معتمد — بانتظار تأكيد الدفع":"بانتظار المراجعة")+"</b>\nالتاريخ: "+esc(x.created_at||""));
  const buttons=list.map(x=>[{text:"🔎 فتح تفاصيل الطلب #"+x.id,callback_data:"adm_ptr_open_"+x.id}]);
  buttons.push([{text:"⬅️ رجوع إلى إدارة النقاط",callback_data:"adm_points_home"}]);
  return {text:"📤 <b>طلبات استبدال النقاط</b>\n━━━━━━━━━━━━━━━━━━\n"+lines.join("\n\n"),keyboard:{inline_keyboard:buttons}};
}

async function pointsRedemptionReviewView(env, requestId, decision, payoutReference="") {
  const row=await database(env).prepare("SELECT id,telegram_id,points_amount,payout_amount,payout_currency,sham_cash_details,payout_method_name_snapshot,payout_details_snapshot,fee_amount_minor,status,created_at FROM points_redemptions WHERE id=? AND status IN ('pending','approved')").bind(Number(requestId)).first();
  if(!row) return {ok:false,error:"الطلب غير موجود أو تمت معالجته مسبقاً."};
  const allowed=(decision==="approve"&&row.status==="pending")||(decision==="reject"&&["pending","approved"].includes(row.status))||(decision==="paid"&&row.status==="approved");
  if(!allowed) return {ok:false,error:"تغيرت حالة الطلب. افتح قائمة الطلبات من جديد."};
  const title=decision==="approve"?"اعتماد الطلب للدفع":decision==="reject"?"رفض الطلب وإعادة النقاط":"تأكيد تنفيذ التحويل";
  const action=decision==="approve"?"سيصبح الطلب معتمداً بانتظار تنفيذ التحويل.":decision==="reject"?"سيُرفض الطلب وتُعاد النقاط المحجوزة مرة واحدة.":"سيُسجل الطلب مدفوعاً بعد إدخال مرجع التحويل.";
  const refLine=decision==="paid"?"\nمرجع التحويل: <code>"+esc(payoutReference)+"</code>":"";
  return {ok:true,row,text:"🧾 <b>مراجعة القرار — طلب الاستبدال #"+row.id+"</b>\n━━━━━━━━━━━━━━━━━━\nالمستخدم: <code>"+esc(row.telegram_id)+"</code>\nوسيلة الاستلام: <b>"+esc(row.payout_method_name_snapshot||"شام كاش")+"</b>\nالنقاط المحجوزة: <b>"+fmt(row.points_amount)+"</b>\nمبلغ التحويل: <b>"+fmt(row.payout_amount)+" "+esc(row.payout_currency)+"</b>\nبيانات الاستلام: <code>"+esc(row.payout_details_snapshot||row.sham_cash_details)+"</code>\nالرسوم: <b>"+fmt(row.fee_amount_minor||0)+"</b>\nالحالة الحالية: <b>"+(row.status==="approved"?"معتمد — بانتظار الدفع":"بانتظار المراجعة")+"</b>"+refLine+"\n\n<b>"+title+"</b>\n"+action+"\nلن يُنفذ أي تغيير قبل ضغط زر التأكيد.",keyboard:{inline_keyboard:[[{text:decision==="approve"?"✅ تأكيد الاعتماد":decision==="reject"?"❌ تأكيد الرفض وإعادة النقاط":"💸 تأكيد تسجيل الدفع",callback_data:"adm_ptr_confirm"}],[{text:"⬅️ رجوع",callback_data:"adm_ptr_back"}],[{text:"إلغاء المراجعة",callback_data:"adm_ptr_cancel"}]]}};
}

async function reviewPointsRedemption(env, adminId, requestId, decision, payoutReference="") {
  const id=Number(requestId), admin=String(adminId), stamp=now();
  if(!Number.isSafeInteger(id)||id<=0||!["approve","reject","paid"].includes(decision)) return {ok:false,error:"بيانات الطلب غير صالحة."};
  const row=await database(env).prepare("SELECT * FROM points_redemptions WHERE id=? AND status IN ('pending','approved')").bind(id).first();
  if(!row) return {ok:false,error:"الطلب غير موجود أو تمت معالجته مسبقاً."};
  if(decision==="approve") {
    if(row.status!=="pending") return {ok:false,error:"الطلب ليس بانتظار المراجعة."};
    const r=await database(env).prepare("UPDATE points_redemptions SET status='approved',admin_id=?,reviewed_at=? WHERE id=? AND status='pending'").bind(admin,stamp,id).run();
    if(!r.meta?.changes) return {ok:false,error:"تم التعامل مع الطلب مسبقاً."};
    await log(env,"points_redemption_approved","id="+id+";user="+row.telegram_id+";admin="+admin);
    try { await send(env,row.telegram_id,"✅ <b>تمت مراجعة طلب استبدال النقاط #"+id+" والموافقة عليه.</b>\nالمبلغ: <b>"+fmt(row.payout_amount)+" "+esc(row.payout_currency)+"</b>\nالطلب بانتظار تنفيذ التحويل وتأكيده من الإدارة."); } catch {}
    return {ok:true,status:"approved"};
  }
  if(decision==="paid") {
    const ref=String(payoutReference||"").trim();
    if(row.status!=="approved"||! /^[A-Za-z0-9._:/#-]{3,120}$/.test(ref)) return {ok:false,error:"مرجع التحويل غير صالح أو الطلب لم يعتمد."};
    let paidResults;
    try{
      paidResults=await database(env).batch([
        database(env).prepare("UPDATE points_redemptions SET status='paid',admin_id=?,payout_reference=?,paid_at=? WHERE id=? AND status='approved'").bind(admin,ref,stamp,id),
        database(env).prepare("INSERT INTO payout_records(redemption_id,telegram_id,payout_method_key,amount_minor,currency,payout_reference,confirmed_by,confirmed_at,idempotency_key) SELECT id,telegram_id,payout_method_key,payout_amount,payout_currency,payout_reference,?,?,'points_redemption_payout:'||id FROM points_redemptions WHERE id=? AND status='paid' AND payout_reference=? AND changes()=1").bind(admin,stamp,id,ref)
      ]);
    }catch(e){return {ok:false,error:"تعذر تسجيل سجل الدفع؛ تحقق من أن مرجع التحويل غير مستخدم."};}
    if(Number(paidResults?.[0]?.meta?.changes||0)!==1||Number(paidResults?.[1]?.meta?.changes||0)!==1) return {ok:false,error:"تم تأكيد الدفع مسبقاً أو تعذر إنشاء سجل الدفع."};
    await log(env,"points_redemption_paid","id="+id+";user="+row.telegram_id+";amount="+row.payout_amount+";currency="+row.payout_currency+";ref="+ref+";admin="+admin);
    try { await send(env,row.telegram_id,"🎉 <b>تم تنفيذ طلب استبدال النقاط #"+id+" بنجاح!</b>\nتم تحويل <b>"+fmt(row.payout_amount)+" "+esc(row.payout_currency)+"</b> عبر وسيلة الاستلام إلى البيانات التي قدمتها."); } catch {}
    return {ok:true,status:"paid"};
  }
  const previousStatus=row.status;
  const results=await database(env).batch([
    database(env).prepare("UPDATE points_redemptions SET status='rejected',admin_id=?,admin_note='REFUND_PENDING',reviewed_at=? WHERE id=? AND status IN ('pending','approved')").bind(admin,stamp,id),
    database(env).prepare("UPDATE points_accounts SET cached_balance=cached_balance+?,updated_at=? WHERE telegram_id=? AND EXISTS(SELECT 1 FROM points_redemptions WHERE id=? AND status='rejected' AND admin_id=? AND reviewed_at=? AND admin_note='REFUND_PENDING')").bind(Number(row.points_amount),stamp,String(row.telegram_id),id,admin,stamp),
    database(env).prepare("INSERT INTO points_ledger(telegram_id,amount_signed,operation_type,source_type,source_id,customer_description,admin_id,idempotency_key,created_at) SELECT ?,?,'credit','points_redemption_refund',CAST(? AS TEXT),'إعادة نقاط طلب الاستبدال المرفوض',?,?,? WHERE changes()=1").bind(String(row.telegram_id),Number(row.points_amount),id,admin,"points_redemption_refund:"+id,stamp),
    database(env).prepare("UPDATE points_redemptions SET admin_note='REFUNDED' WHERE id=? AND status='rejected' AND admin_id=? AND reviewed_at=? AND EXISTS(SELECT 1 FROM points_ledger WHERE idempotency_key='points_redemption_refund:'||?)").bind(id,admin,stamp,id)
  ]);
  if(Number(results?.[0]?.meta?.changes||0)!==1||Number(results?.[1]?.meta?.changes||0)!==1||Number(results?.[2]?.meta?.changes||0)!==1||Number(results?.[3]?.meta?.changes||0)!==1) return {ok:false,error:"تعذر إتمام الرفض وإعادة النقاط ذرياً. راجع سجل الطلب والمحفظة قبل أي إعادة محاولة."};
  await log(env,"points_redemption_rejected_refunded","id="+id+";user="+row.telegram_id+";points="+row.points_amount+";previous_status="+previousStatus+";admin="+admin);
  try { await send(env,row.telegram_id,"❌ <b>تم رفض طلب استبدال النقاط #"+id+".</b>\nأُعيدت <b>"+fmt(row.points_amount)+" نقطة</b> إلى محفظتك."); } catch {}
  return {ok:true,status:"rejected"};
}

async function referralsView(env, userId, lang = "ar") {
  const en = lang === "en";
  const enabled = (await setting(env, "feat_referrals", "0")) === "1";
  if (!enabled) {
    return {
      text: en ? "⛔ Referrals are currently unavailable." : "⛔ خدمة الإحالات غير متاحة حالياً.",
      keyboard: actionBar(lang, { back: "home", cancel: false, includeHome: true })
    };
  }
  const code = String(userId);
  let link = "";
  try {
    link = `${await referralBotLink(env)}?start=ref_${encodeURIComponent(code)}`;
  } catch (error) {
    console.error("Referral link generation failed", error?.message || error);
    return {
      text: en
        ? "⚠️ The invitation link is temporarily unavailable. Please try again later."
        : "⚠️ تعذر إنشاء رابط الدعوة حالياً. يرجى المحاولة مرة أخرى لاحقاً.",
      keyboard: actionBar(lang, { back: "home", cancel: false, includeHome: true })
    };
  }
  const [count, balance] = await Promise.all([
    database(env).prepare("SELECT COUNT(*) AS total FROM referrals WHERE inviter_telegram_id=?").bind(code).first(),
    database(env).prepare("SELECT cached_balance FROM points_accounts WHERE telegram_id=?").bind(code).first()
  ]);
  const total = Number(count?.total || 0);
  const points = Number(balance?.cached_balance || 0);
  const text = en
    ? `👥 <b>Invite friends</b>\n\nShare your personal link with friends. When a new user opens the bot for the first time through your link, you receive the configured points reward.\n\n🔗 Your invitation link:\n<code>${esc(link)}</code>\n\n👤 Successful referrals: <b>${total}</b>\n⭐ Current points balance: <b>${points}</b>`
    : `👥 <b>دعوة الأصدقاء</b>\n\nشارك رابطك الخاص مع أصدقائك، وعند دخول مستخدم جديد إلى البوت لأول مرة عبر رابطك تحصل على مكافأة النقاط المحددة.\n\n🔗 رابط دعوتك الخاص:\n<code>${esc(link)}</code>\n\n👤 عدد الإحالات الناجحة: <b>${total}</b>\n⭐ رصيد نقاطك الحالي: <b>${points}</b>`;
  return {
    text,
    keyboard: {
      inline_keyboard: [
        [{ text: en ? "📤 Share link" : "📤 مشاركة الرابط", url: `https://t.me/share/url?url=${encodeURIComponent(link)}` }],
        ...actionBar(lang, { back: "home", cancel: false, includeHome: true }).inline_keyboard
      ]
    }
  };
}

async function handleTelegram(env, update) {
  const m = update.message;
  if (!m?.chat || !m.from) return;

  const chat = m.chat.id;
  const id = m.from.id;
  const txt = String(m.text || "").trim();
  const lang = await userLang(env, id);
  const admin = await isAdmin(env, id, m.chat?.type);

  const preBan = await isUserBanned(env, id);
  if (preBan.banned && !admin) {
    await send(env, chat, `🚫 <b>${lang === "en" ? "Account Banned" : "حسابك محظور"}</b>${preBan.reason ? `\n${lang === "en" ? "Reason" : "السبب"}: ${esc(preBan.reason)}` : ""}`);
    return;
  }

  const isStartCommand = /^\/start(?:@\w+)?(?:\s|$)/.test(txt);
  const startMatch = isStartCommand
    ? txt.match(/^\/start(?:@\w+)?(?:\s+ref_(\d{1,20}))?$/)
    : null;
  const startExistingUser = isStartCommand
    ? await database(env).prepare("SELECT telegram_id FROM users WHERE telegram_id=?").bind(String(id)).first()
    : null;

  await upsertUser(env, m.from);

  const access = await guardAccess(env, chat, id, m.chat?.type, lang, false, preBan);
  if (isStartCommand && !startExistingUser && startMatch?.[1] &&
      (access.ok || access.reason === "force_sub")) {
    try {
      await processReferralStart(env, String(id), startMatch[1], lang);
    } catch (error) {
      console.error("Referral start processing failed", error?.message || error);
    }
  }
  if (!access.ok) return;

  if (isStartCommand) {
    await clearState(env, id);
    await showHome(env, chat, lang);
    return;
  }

  const adminCmd = getAdminCmd(env);
  if (txt === adminCmd) {
    if (!admin) {
      await log(env, "unauthorized_admin_cmd", `user=${id};chat=${chat}`);
      return;
    }
    await clearState(env, id);
    await log(env, "admin_panel_open", `user=${id}`);
    await send(env, chat, "🛠 <b>لوحة إدارة Syria Cash</b>\nاختر الإجراء:", await adminKeyboard(env));
    return;
  }

  if (txt === "/stats") {
    if (!admin) return;
    await send(env, chat, await adminStats(env, false), await adminKeyboard(env));
    return;
  }

  if (txt === "/sync") {
    if (!admin) return;
    const r = await syncSafe(env, true);
    await send(env, chat, r.ok ? `✅ تم تحديث ${r.currencies} عملة و${r.gold} عيار ذهب.` : `❌ ${esc(r.error)}`, await adminKeyboard(env));
    return;
  }

  if (txt === "/cancel") {
    await clearState(env, id);
    const rm = await tg(env, "sendMessage", {
      chat_id: chat,
      text: "⏳",
      reply_markup: { remove_keyboard: true }
    }).catch(() => null);
    if (rm?.message_id) {
      await tg(env, "deleteMessage", { chat_id: chat, message_id: rm.message_id }).catch(() => {});
    }
    await send(env, chat, lang === "en" ? "Operation cancelled." : "تم إلغاء العملية.", actionBar(lang, { back: "home", cancel: false, includeHome: true }));
    return;
  }

  if (txt === "/home") {
    await showHome(env, chat, lang);
    return;
  }

  if(m.photo?.length&&admin){const st=await getState(env,id);if(st?.state==="raffle_media_upload"){const d=st.data||{},rid=Number(d.raffle_id),stage=String(d.stage||""),column={start:"start_file_id",end:"end_file_id",winners:"winners_file_id"}[stage],fileId=String(m.photo[m.photo.length-1]?.file_id||"");if(!rid||!column||!fileId){await send(env,chat,"⚠️ تعذر قراءة الصورة. أعد إرسالها كصورة عادية.");return;}await database(env).prepare("INSERT INTO raffle_stage_media(raffle_id,"+column+",updated_at) VALUES(?,?,?) ON CONFLICT(raffle_id) DO UPDATE SET "+column+"=excluded."+column+",updated_at=excluded.updated_at").bind(rid,fileId,now()).run();await database(env).prepare("INSERT INTO raffle_audit(raffle_id,admin_id,action,private_details) VALUES(?,?,?,?)").bind(rid,String(id),"stage_media_uploaded",stage).run().catch(()=>{});if(d.wizard_flow){const next={start:"end",end:"winners",winners:null}[stage];if(next){await setState(env,id,"raffle_media_upload",{raffle_id:rid,stage:next,wizard_flow:true});const names={end:"الانتهاء",winners:"الفائزين"};await send(env,chat,"✅ تم حفظ صورة "+({start:"البداية",end:"الانتهاء",winners:"الفائزين"}[stage])+".\\n\\n📤 <b>الآن صورة "+names[next]+"</b>\\nأرسل الصورة أو اضغط تخطي.",{inline_keyboard:[[{text:"⏭️ تخطي هذه الصورة",callback_data:"adm_raffle_media_skip_"+next+"_"+rid}],[{text:"❌ إنهاء إعداد الصور",callback_data:"adm_raffle_media_skip_winners_"+rid}]]});}else{await clearState(env,id);const v=await raffleCampaignView(env,rid);await send(env,chat,"✅ اكتمل إنشاء المسابقة وإعداد صورها الاختيارية.\\n\\n"+v.text,v.keyboard);}}else{await clearState(env,id);const mm=await database(env).prepare("SELECT start_file_id,end_file_id,winners_file_id FROM raffle_stage_media WHERE raffle_id=?").bind(rid).first();await send(env,chat,"✅ تم حفظ صورة المرحلة بنجاح.\\nالبداية: "+(mm.start_file_id?"✅":"—")+" | الانتهاء: "+(mm.end_file_id?"✅":"—")+" | الفائزون: "+(mm.winners_file_id?"✅":"—"),{inline_keyboard:[[{text:"🖼️ متابعة صور المسابقة",callback_data:"adm_raffle_media_"+rid}],[{text:"⬅️ العودة للمسابقة",callback_data:"adm_raffle_view_"+rid}]]});}return;}}
  if (await handleMessageState(env, chat, id, m, txt, lang, admin)) return;

  if (txt === "/help") {
    await send(env, chat, lang === "en" ? "Use the buttons below to navigate." : "استخدم الأزرار الظاهرة للتنقل بين خدمات البوت.", actionBar(lang, { back: "home", cancel: false, includeHome: true }));
    return;
  }

  if (txt) {
    await activity(env, id, "message", "User message received");
    await send(env, chat, lang === "en" ? "Please use the navigation buttons." : "استخدم أزرار التنقل الظاهرة.", actionBar(lang, { back: "home", cancel: false, includeHome: true }));
  }
}

async function handleCallback(env, c, publicOrigin) {
  const id = c.from.id;
  const chat = c.message?.chat?.id;
  const messageId = c.message?.message_id || null;
  if (!chat) return;

  const data = String(c.data || "");
  const lang = await userLang(env, id);
  const admin = await isAdmin(env, id, c.message?.chat?.type);

  await answerCallback(env, c);

  const cbBan = await isUserBanned(env, id);
  if (cbBan.banned && !admin) {
    await edit(env, chat, messageId, `🚫 <b>${lang === "en" ? "Account Banned" : "حسابك محظور"}</b>${cbBan.reason ? `\n${lang === "en" ? "Reason" : "السبب"}: ${esc(cbBan.reason)}` : ""}`);
    return;
  }

  const cbAccess = await guardAccess(env, chat, id, c.message?.chat?.type, lang, true, cbBan);
  if (!cbAccess.ok) {
    if (cbAccess.reason === "maintenance") {
      await edit(env, chat, messageId, `🛠 <b>${lang === "en" ? "Maintenance Mode" : "وضع الصيانة"}</b>\n\n${esc(cbAccess.maintMsg)}`);
    } else if (cbAccess.reason === "force_sub") {
      await edit(env, chat, messageId, cbAccess.prompt.text, cbAccess.prompt.keyboard);
    }
    return;
  }

  if (data === "games_open") {
    const scratchEnabled=(await setting(env,"scratch_enabled","0"))==="1";
    const wheelEnabled=(await setting(env,"wheel_enabled","0"))==="1";
    const goldenTreeEnabled=(await setting(env,"golden_tree_enabled","0"))==="1";
    if(!scratchEnabled&&!wheelEnabled&&!goldenTreeEnabled){await showHome(env,chat,lang,messageId);return;}
    const origin=publicOrigin||"https://syria-cash-v4.workers.dev";
    const rows=[];
    if(goldenTreeEnabled) rows.push([{text:lang==="en"?"🌳 Golden Tree":"🌳 Golden Tree",web_app:{url:new URL("/golden-tree",origin).toString()}}]);
    if(wheelEnabled) rows.push([{text:lang==="en"?"🎡 Lucky Wheel":"🎡 عجلة الحظ",web_app:{url:new URL("/wheel",origin).toString()}}]);
    if(scratchEnabled) rows.push([{text:lang==="en"?"🎟️ Scratch & Win":"🎟️ اكشط واربح",web_app:{url:new URL("/scratch",origin).toString()}}]);
    rows.push([{text:lang==="en"?"⬅️ Back":"⬅️ رجوع",callback_data:"home"}]);
    const kb={inline_keyboard:rows};
    await edit(env,chat,messageId,lang==="en"?"Choose the game you want to play:":"اختر اللعبة التي تريد لعبها:",kb);
    return;
  }

  if (data === "wheel_open") {
    if ((await setting(env,"wheel_enabled","0")) !== "1") { await showHome(env,chat,lang,messageId); return; }
    const wheelUrl = new URL("/wheel", publicOrigin || "https://syria-cash-v4.workers.dev").toString();
    const label = lang === "en" ? "🎡 Open Lucky Wheel" : "🎡 افتح عجلة الحظ";
    const kb = { inline_keyboard: [[{ text: label, web_app: { url: wheelUrl } }],[{ text: lang==="en"?"⬅️ Back":"⬅️ رجوع",callback_data:"home" }]] };
    await edit(env,chat,messageId,lang==="en"?"Try your luck on the Syria Cash wheel!":"جرّب حظك في عجلة سوريا كاش!",kb);
    return;
  }

  if (data === "check_sub" || data === "home" || data === "restore_menu") {
    await showHome(env, chat, lang, messageId);
    return;
  }

  const callbackFeatureMap = {
    rates: "rates",
    gold: "gold",
    calc: "calc",
    goldcalc: "goldcalc",
    sham_exchange: "sham_exchange",
    my_referrals: "referrals",
    hub_alerts: "alerts",
    alert: "alerts",
    my_alerts: "alerts",
    pause_alert: "alerts",
    resume_alert: "alerts",
    my_support: "support",
    hub_ads: "ads",
    sponsored_ad: "ads",
    my_ads: "ads",
    make_bot: "make_bot",
    my_bots: "my_bots",
    allrates: "allrates",
    faq: "faq",
    support: "support",
    contact: "contact",
    support_bot: "support_bot",
    refresh: "refresh",
    language: "language",
    share: "share"
  };

  let reqFeat = callbackFeatureMap[data] || null;
  if (!reqFeat) {
    if (data.startsWith("src_") || data.startsWith("dst_")) reqFeat = "calc";
    else if (data.startsWith("goldk_")) reqFeat = "goldcalc";
    else if (data.startsWith("shamc_") || data.startsWith("shamfrom_") || data.startsWith("shamto_") || data.startsWith("shamfee_") || data === "sham_confirm_yes") reqFeat = "sham_exchange";
    else if (data.startsWith("alrc_") || data.startsWith("alrd_") || data.startsWith("alrp_") || data.startsWith("alrcust_") || data.startsWith("del_alert_") || data.startsWith("pause_alert_") || data.startsWith("resume_alert_")) reqFeat = "alerts";
    else if (data.startsWith("adreq_plan_") || data === "ad_skip_url" || data === "ad_finish_photos" || data === "ad_clear_photos") reqFeat = "ads";
    else if (data === "lang_ar" || data === "lang_en") reqFeat = "language";
  }

  if (reqFeat && !(await isFeatureEnabled(env, reqFeat))) {
    await clearState(env, id);
    await edit(env, chat, messageId, featureDisabledMsg(lang), actionBar(lang, { back: "home", cancel: false, includeHome: true }));
    return;
  }



  if(data==="points_redeem_start"){
    const enabled=(await setting(env,"points_redemption_enabled","0"))==="1";
    const rate=Number(await setting(env,"points_per_currency_unit","0")),minimum=Number(await setting(env,"points_min_redemption","0")),maximum=Number(await setting(env,"points_max_redemption","0"));
    if(!enabled||!Number.isSafeInteger(rate)||rate<=0||!Number.isSafeInteger(minimum)||minimum<=0||!Number.isSafeInteger(maximum)||maximum<0){await edit(env,chat,messageId,featureDisabledMsg(lang),actionBar(lang,{back:"my_points",cancel:false,includeHome:true}));return;}
    const methods=await database(env).prepare("SELECT id,method_key,display_name,instructions FROM payout_methods WHERE is_enabled=1 ORDER BY sort_order,id").all(),available=methods.results||[];
    if(!available.length){await edit(env,chat,messageId,"⚠️ لا توجد وسائل استلام مفعّلة حالياً.",actionBar(lang,{back:"my_points",cancel:false,includeHome:true}));return;}
    await setState(env,id,"points_redeem_method",{});
    await edit(env,chat,messageId,"💳 <b>اختر وسيلة استلام الأموال</b>",{inline_keyboard:[...available.map(m=>[{text:m.display_name,callback_data:"points_redeem_method_"+m.id}]),[{text:"❌ إلغاء",callback_data:"points_redeem_cancel"}]]});return;
  }
  const methodChoice=data.match(/^points_redeem_method_(\d+)$/);
  if(methodChoice){
    const m=await database(env).prepare("SELECT id,method_key,display_name,instructions FROM payout_methods WHERE id=? AND is_enabled=1").bind(Number(methodChoice[1])).first();
    if(!m){await edit(env,chat,messageId,"⚠️ الوسيلة غير متاحة. ابدأ من جديد.");return;}
    const rate=Number(await setting(env,"points_per_currency_unit","0")),minimum=Number(await setting(env,"points_min_redemption","0")),maximum=Number(await setting(env,"points_max_redemption","0"));
    await setState(env,id,"points_redeem_amount",{payout_method_id:m.id,payout_method_key:m.method_key,payout_method_name:m.display_name,payout_method_instructions:m.instructions||""});
    await edit(env,chat,messageId,"💸 <b>استبدال النقاط</b>\nالوسيلة: <b>"+esc(m.display_name)+"</b>\nالسعر: "+fmt(rate)+" نقطة لكل 1 ل.س\nالحد الأدنى: "+fmt(minimum)+(maximum>0?"\nالحد الأعلى: "+fmt(maximum):"")+"\nأرسل عدد النقاط:",actionBar(lang,{back:"my_points",cancel:true,includeHome:true}));return;
  }
  if(data==="points_redeem_confirm"){
    const st=await getState(env,id),d=st?.data||{};
    if(!st||st.state!=="points_redeem_confirm"){await clearState(env,id);await edit(env,chat,messageId,"⚠️ انتهت صلاحية طلب الاستبدال. ابدأ من جديد.",actionBar(lang,{back:"my_points",cancel:false,includeHome:true}));return;}
    const res=await createPointsRedemption(env,id,Number(d.points_amount),d.sham_cash_details,Number(d.rate_snapshot),d.request_token,{methodKey:d.payout_method_key,methodName:d.payout_method_name,detailsSnapshot:d.sham_cash_details,feeAmountMinor:0});
    await clearState(env,id);
    if(!res.ok){await edit(env,chat,messageId,"⚠️ "+esc(res.error),actionBar(lang,{back:"my_points",cancel:false,includeHome:true}));return;}
    const adminText="💸 <b>طلب استبدال نقاط جديد #"+res.id+"</b>\nالمستخدم: <code>"+esc(id)+"</code>\nالنقاط المحجوزة: <b>"+fmt(res.points)+"</b>\nالمبلغ: <b>"+fmt(res.payout)+" ل.س</b>\nبيانات الاستلام: <code>"+esc(d.sham_cash_details)+"</code>\nالحالة: بانتظار المراجعة.";
    if(!res.already) await sendToAdmins(env,adminText,{inline_keyboard:[[{text:"🔎 فتح تفاصيل الطلب #"+res.id,callback_data:"adm_ptr_open_"+res.id}]]});
    await edit(env,chat,messageId,lang==="en"?"✅ <b>Redemption request #"+res.id+" received</b>\n<b>"+fmt(res.points)+" points</b> have been reserved.\nEstimated payout: <b>"+fmt(res.payout)+" SYP</b>\nPoints will be fully returned if rejected. We will notify you when the transfer is completed.":"✅ <b>تم استلام طلب الاستبدال #"+res.id+"</b>\nتم حجز <b>"+fmt(res.points)+" نقطة</b> من رصيدك.\nالمبلغ المتوقع: <b>"+fmt(res.payout)+" ل.س</b>\nستتم إعادة النقاط كاملة إذا رُفض الطلب، وسنبلغك عند إتمام التحويل.",actionBar(lang,{back:"my_points",cancel:false,includeHome:true}));return;
  }
  if(data==="points_redeem_cancel"){
    await clearState(env,id);const view=await pointsWalletView(env,id,lang);
    await edit(env,chat,messageId,"تم إلغاء طلب الاستبدال.\n\n"+view.text,view.keyboard);return;
  }
  if(data==="my_redemptions"){
    await clearState(env,id);const rows=await database(env).prepare("SELECT id,points_amount,payout_amount,payout_currency,status,created_at FROM points_redemptions WHERE telegram_id=? ORDER BY id DESC LIMIT 10").bind(String(id)).all();
    const labels=lang==="en"?{pending:"Pending",approved:"Approved",paid:"Paid",rejected:"Rejected",cancelled:"Cancelled"}:{pending:"قيد المراجعة",approved:"معتمد",paid:"مدفوع",rejected:"مرفوض",cancelled:"ملغى"};
    const lines=(rows.results||[]).map(x=>"• #"+x.id+" — "+fmt(x.points_amount)+" نقطة ← "+fmt(x.payout_amount)+" "+esc(x.payout_currency)+" | "+esc(labels[x.status]||x.status)+"\n"+esc(x.created_at||""));
    const buttons=[["all","pending","approved","paid","rejected","cancelled"].map((v,i)=>({text:lang==="en"?["All","Pending","Approved","Paid","Rejected","Cancelled"][i]:["الكل","قيد المراجعة","معتمد","مدفوع","مرفوض","ملغى"][i],callback_data:"my_redemptions_filter_"+v}))];
    buttons.push(...actionBar(lang,{back:"my_points",cancel:false,includeHome:true}).inline_keyboard);
    await edit(env,chat,messageId,(lang==="en"?"📤 <b>My redemption requests</b>":"📤 <b>طلبات استبدال النقاط</b>")+"\n━━━━━━━━━━━━━━━━━━\n"+(lines.join("\n\n")||(lang==="en"?"No requests.":"لا توجد طلبات.")),{inline_keyboard:buttons});return;
  }
  const redemptionFilter=data.match(/^my_redemptions_filter_(all|pending|approved|paid|rejected|cancelled)$/);
  if(redemptionFilter){
    const status=redemptionFilter[1],rows=await database(env).prepare("SELECT id,points_amount,payout_amount,payout_currency,status,created_at FROM points_redemptions WHERE telegram_id=?"+(status==="all"?"":" AND status=?")+" ORDER BY id DESC LIMIT 10").bind(...(status==="all"?[String(id)]:[String(id),status])).all();
    const labels=lang==="en"?{pending:"Pending",approved:"Approved",paid:"Paid",rejected:"Rejected",cancelled:"Cancelled"}:{pending:"قيد المراجعة",approved:"معتمد",paid:"مدفوع",rejected:"مرفوض",cancelled:"ملغى"};
    const lines=(rows.results||[]).map(x=>"• #"+x.id+" — "+fmt(x.points_amount)+" نقطة ← "+fmt(x.payout_amount)+" "+esc(x.payout_currency)+" | "+esc(labels[x.status]||x.status)+"\n"+esc(x.created_at||""));
    const buttons=[["all","pending","approved","paid","rejected","cancelled"].map((v,i)=>({text:(status===v?"✅ ":"")+(lang==="en"?["All","Pending","Approved","Paid","Rejected","Cancelled"][i]:["الكل","قيد المراجعة","معتمد","مدفوع","مرفوض","ملغى"][i]),callback_data:"my_redemptions_filter_"+v}))];
    buttons.push(...actionBar(lang,{back:"my_points",cancel:false,includeHome:true}).inline_keyboard);
    await edit(env,chat,messageId,(lang==="en"?"📤 <b>My redemption requests</b>":"📤 <b>طلبات استبدال النقاط</b>")+"\n━━━━━━━━━━━━━━━━━━\n"+(lines.join("\n\n")||(lang==="en"?"No requests.":"لا توجد طلبات.")),{inline_keyboard:buttons});return;
  }

  if (data === "points_topup_start") {
    if ((await setting(env,"points_topup_enabled","0"))!=="1") { await edit(env,chat,messageId,featureDisabledMsg(lang),actionBar(lang,{back:"my_points",cancel:false,includeHome:true})); return; }
    const rate=Number(await setting(env,"points_topup_rate_points_per_1000","0"));
    const minimum=Number(await setting(env,"points_min_topup_amount","0"));
    const shamLink=String(await setting(env,"sham_cash_link","")||"").trim();
    if(!Number.isSafeInteger(rate)||rate<=0||!Number.isSafeInteger(minimum)||minimum<=0||!shamLink){await edit(env,chat,messageId,"⚠️ خدمة شحن النقاط غير جاهزة حالياً. يرجى مراجعة الإدارة.",actionBar(lang,{back:"my_points",cancel:false,includeHome:true}));return;}
    await setState(env,id,"points_topup_amount");
    await edit(env,chat,messageId,lang==="en"?"💳 <b>Top up points via Sham Cash</b>\n━━━━━━━━━━━━━━━━━━\nSend to this Sham Cash account:\n<code>"+esc(shamLink)+"</code>\n\nRate: <b>"+fmt(rate)+" points per 1,000 SYP</b>\nMinimum top-up: <b>"+fmt(minimum)+" SYP</b>\n\nSend the amount in SYP:":"💳 <b>شحن النقاط عبر شام كاش</b>\n━━━━━━━━━━━━━━━━━━\nحساب شام كاش للإرسال:\n<code>"+esc(shamLink)+"</code>\n\nمعدل التحويل: كل 1,000 ل.س = <b>"+fmt(rate)+" نقطة</b>\nالحد الأدنى للشحن: <b>"+fmt(minimum)+" ل.س</b>\n\nأرسل مبلغ الشحن بالليرة السورية:",actionBar(lang,{back:"my_points",cancel:true,includeHome:true}));
    return;
  }
  if (data === "points_topup_confirm") {
    const st=await getState(env,id);
    if(!st||st.state!=="points_topup_confirm"||(await setting(env,"points_topup_enabled","0"))!=="1"){await clearState(env,id);await edit(env,chat,messageId,"⚠️ انتهت صلاحية طلب الشحن أو تم إيقاف الخدمة.",actionBar(lang,{back:"my_points",cancel:false,includeHome:true}));return;}
    const minimum=Number(await setting(env,"points_min_topup_amount","0"));
    if(!Number.isSafeInteger(minimum)||minimum<=0||Number(st.data?.payment_amount)<minimum){await clearState(env,id);await edit(env,chat,messageId,"⚠️ تغير الحد الأدنى للشحن. ابدأ طلباً جديداً.",actionBar(lang,{back:"my_points",cancel:false,includeHome:true}));return;}
    const shamLink=String(await setting(env,"sham_cash_link","")||"").trim();
    if(!shamLink){await clearState(env,id);await edit(env,chat,messageId,"⚠️ حساب شام كاش غير مضبوط حالياً.",actionBar(lang,{back:"my_points",cancel:false,includeHome:true}));return;}
    await setState(env,id,"points_topup_tx",st.data);
    await edit(env,chat,messageId,lang==="en"?"💳 <b>Complete payment</b>\n━━━━━━━━━━━━━━━━━━\nTransfer <b>"+fmt(st.data.payment_amount)+" SYP</b> to this Sham Cash account:\n<code>"+esc(shamLink)+"</code>\n\nAfter completing the transfer, send the transaction reference here.":"💳 <b>إتمام الدفع</b>\n━━━━━━━━━━━━━━━━━━\nحوّل <b>"+fmt(st.data.payment_amount)+" ل.س</b> إلى حساب شام كاش:\n<code>"+esc(shamLink)+"</code>\n\nبعد إتمام التحويل، أرسل رقم العملية هنا.",actionBar(lang,{back:"my_points",cancel:true,includeHome:true}));
    return;
  }
  if (data === "points_topup_cancel") {
    await clearState(env,id);
    const view=await pointsWalletView(env,id,lang);
    await edit(env,chat,messageId,(lang==="en"?"The top-up request was cancelled.\n\n":"تم إلغاء طلب الشحن.\n\n")+view.text,view.keyboard);
    return;
  }
  const buyStart=data.match(/^raffle_buy_(\d+)$/);
  if(buyStart){
    if((await setting(env,"raffles_enabled","0"))!=="1"||(await setting(env,"raffle_ticket_sales_enabled","0"))!=="1"){await edit(env,chat,messageId,"⚠️ شراء التذاكر متوقف حالياً.",actionBar(lang,{back:"raffles_list",cancel:false,includeHome:true}));return;}
    const rid=Number(buyStart[1]),v=await raffleCustomerDetailView(env,rid,id,lang);
    if(!v||!v.salesOpen){await edit(env,chat,messageId,"⚠️ المبيعات غير مفتوحة لهذه المسابقة حالياً.",(await raffleCustomerListView(env,lang)).keyboard);return;}
    await setState(env,id,"raffle_buy_quantity",{raffle_id:rid});
    await edit(env,chat,messageId,"🎟 <b>شراء تذاكر</b>\nالمسابقة: <b>"+esc(v.raffle.title)+"</b>\nسعر التذكرة: <b>"+fmt(v.raffle.ticket_price_points)+" نقطة</b>\nأرسل عدد التذاكر التي تريد شراءها (1–100).",actionBar(lang,{back:"raffle_customer_"+rid,cancel:true,includeHome:true}));return;
  }
  if(data==="raffle_buy_confirm"){
    const st=await getState(env,id),d=st?.data||{};
    if(!st||st.state!=="raffle_buy_review"){await clearState(env,id);await edit(env,chat,messageId,"⚠️ انتهت صلاحية مراجعة الشراء. ابدأ من جديد.",actionBar(lang,{back:"raffles_list",cancel:false,includeHome:true}));return;}
    const result=await createRaffleTicketPurchase(env,id,d.raffle_id,d.count,d.request_key);
    await clearState(env,id);
    if(!result.ok){await edit(env,chat,messageId,"⚠️ "+esc(result.error),actionBar(lang,{back:"raffles_list",cancel:false,includeHome:true}));return;}
    const view=await raffleMyTicketsView(env,id,lang);
    await edit(env,chat,messageId,"✅ <b>تم شراء التذاكر بنجاح!</b>\nعدد التذاكر: <b>"+fmt(result.count)+"</b>\nالنقاط المخصومة: <b>"+fmt(result.total)+"</b>\nرقم الطلب: <code>"+result.purchaseId+"</code>\n\n"+view.text,view.keyboard);return;
  }
  if(data==="raffle_buy_cancel"){
    await clearState(env,id);const view=await raffleCustomerListView(env,lang);await edit(env,chat,messageId,"تم إلغاء الشراء دون خصم نقاط.\n\n"+view.text,view.keyboard);return;
  }
  if(data==="raffles_list"){
    if((await setting(env,"ui_raffles_visible","1"))!=="1"){await edit(env,chat,messageId,featureDisabledMsg(lang),actionBar(lang,{back:"home",cancel:false,includeHome:true}));return;}
    await clearState(env,id);const view=await raffleCustomerListView(env,lang);await edit(env,chat,messageId,view.text,view.keyboard);return;
  }
  if(data==="my_prizes"){
    if((await setting(env,"ui_my_prizes_visible","1"))!=="1"){await edit(env,chat,messageId,featureDisabledMsg(lang),actionBar(lang,{back:"home",cancel:false,includeHome:true}));return;}
    await clearState(env,id);const view=await raffleMyPrizesView(env,id,lang);await edit(env,chat,messageId,view.text,view.keyboard);return;
  }
  const prizeClaimMatch=data.match(/^prize_claim_([0-9]+)$/);
  if(prizeClaimMatch){
    const entitlementId=Number(prizeClaimMatch[1]),row=await database(env).prepare("SELECT title_snapshot,status FROM winner_prize_entitlements WHERE id=? AND telegram_id=?").bind(entitlementId,String(id)).first();
    if(!row||row.status!=="pending_claim"){await edit(env,chat,messageId,"⚠️ هذه الجائزة غير متاحة للمطالبة.",(await raffleMyPrizesView(env,id,lang)).keyboard);return;}
    await setState(env,id,"prize_claim_input",{entitlement_id:entitlementId});
    await edit(env,chat,messageId,"📩 <b>المطالبة بالجائزة</b>\nالجائزة: <b>"+esc(row.title_snapshot)+"</b>\n\nأرسل بيانات التواصل أو الاستلام المطلوبة لهذه الجائزة في رسالة واحدة (حتى 1,500 حرف). لا ترسل كلمات مرور أو رموز تحقق.",actionBar(lang,{back:"my_prizes",cancel:true,includeHome:true}));return;
  }
  if(data==="adm_prize_claims"){
    if(!admin)return;const view=await adminPrizeClaimsView(env);await edit(env,chat,messageId,view.text,view.keyboard);return;
  }
  if(data==="adm_digital_delivered"){if(!admin)return;await clearState(env,id);const v=await adminDeliveredDigitalPrizesView(env);await edit(env,chat,messageId,v.text,v.keyboard);return;}
   const delAvailable=data.match(/^adm_digital_delete_available_(\d+)$/);
   if(delAvailable){if(!admin)return;const pid=Number(delAvailable[1]),row=await database(env).prepare("SELECT p.title,COUNT(i.id) AS n FROM raffle_prizes p LEFT JOIN digital_prize_inventory i ON i.prize_id=p.id AND i.status='available' WHERE p.id=? AND p.prize_type='digital' GROUP BY p.id").bind(pid).first();if(!row||Number(row.n||0)<1){await edit(env,chat,messageId,"لا توجد أكواد متاحة للحذف.",(await digitalPrizeInventoryView(env)).keyboard);return;}await edit(env,chat,messageId,"⚠️ <b>تأكيد حذف الأكواد المتاحة</b>\nالجائزة: "+esc(row.title)+"\nعدد الأكواد: <b>"+fmt(row.n)+"</b>\nلن تُحذف الأكواد المخصصة أو المسلّمة.",{inline_keyboard:[[{text:"🗑 تأكيد حذف المتاح فقط",callback_data:"adm_digital_delete_confirm_"+pid}],[{text:"❌ إلغاء",callback_data:"adm_digital_inventory"}]]});return;}
   const delConfirm=data.match(/^adm_digital_delete_confirm_(\d+)$/);
   if(delConfirm){if(!admin)return;const pid=Number(delConfirm[1]),prize=await database(env).prepare("SELECT id,raffle_id FROM raffle_prizes WHERE id=? AND prize_type='digital'").bind(pid).first();if(!prize){await edit(env,chat,messageId,"⚠️ الجائزة غير موجودة.",(await digitalPrizeInventoryView(env)).keyboard);return;}const deleted=await database(env).prepare("DELETE FROM digital_prize_inventory WHERE prize_id=? AND status='available'").bind(pid).run();await database(env).prepare("INSERT INTO digital_prize_admin_actions(action,prize_id,admin_id,outcome,details) VALUES('inventory_delete',?,?, 'success',?)").bind(pid,String(id),"deleted_available="+Number(deleted.meta?.changes||0)).run();await database(env).prepare("INSERT INTO raffle_audit(raffle_id,admin_id,action,private_details) VALUES(?,?,?,?)").bind(prize.raffle_id,String(id),"digital_codes_available_deleted","prize_id="+pid+";count="+Number(deleted.meta?.changes||0)).run();const v=await digitalPrizeInventoryView(env);await edit(env,chat,messageId,"✅ تم حذف "+fmt(deleted.meta?.changes||0)+" كود متاح. لم يتم المساس بأي كود مخصص أو مسلّم.\n\n"+v.text,v.keyboard);return;}
   const resend=data.match(/^adm_digital_resend_(\d+)$/);
   if(resend){if(!admin)return;const eid=Number(resend[1]),row=await database(env).prepare("SELECT e.id,e.telegram_id,e.title_snapshot FROM winner_prize_entitlements e JOIN digital_prize_inventory i ON i.assigned_entitlement_id=e.id WHERE e.id=? AND e.prize_type='digital' AND e.status='delivered' AND i.status='delivered'").bind(eid).first();if(!row){await edit(env,chat,messageId,"⚠️ هذا الكود ليس ضمن الجوائز الرقمية المسلّمة.",(await adminDeliveredDigitalPrizesView(env)).keyboard);return;}await edit(env,chat,messageId,"⚠️ <b>تأكيد إعادة إرسال الكود</b>\nالجائزة: "+esc(row.title_snapshot)+"\nالمستلم الأصلي: <code>"+esc(row.telegram_id)+"</code>\nسيُرسل الكود نفسه إلى حساب الفائز فقط، دون إنشاء تسليم أو خصم جديد.",{inline_keyboard:[[{text:"📨 تأكيد إعادة الإرسال",callback_data:"adm_digital_resend_confirm_"+eid}],[{text:"❌ إلغاء",callback_data:"adm_digital_delivered"}]]});return;}
   const resendConfirm=data.match(/^adm_digital_resend_confirm_(\d+)$/);
   if(resendConfirm){if(!admin)return;const eid=Number(resendConfirm[1]),row=await database(env).prepare("SELECT e.id,e.telegram_id,e.title_snapshot,i.id AS inventory_id,i.encrypted_payload FROM winner_prize_entitlements e JOIN digital_prize_inventory i ON i.assigned_entitlement_id=e.id WHERE e.id=? AND e.prize_type='digital' AND e.status='delivered' AND i.status='delivered'").bind(eid).first();if(!row){await edit(env,chat,messageId,"⚠️ لم يعد الكود مؤهلاً لإعادة الإرسال.",(await adminDeliveredDigitalPrizesView(env)).keyboard);return;}try{const code=await decryptDigitalPrizeCode(env,row.encrypted_payload);await send(env,row.telegram_id,"📨 <b>إعادة إرسال كود جائزتك بناءً على مراجعة الإدارة</b>\nالجائزة: <b>"+esc(row.title_snapshot)+"</b>\n<code>"+esc(code)+"</code>\n\nيرجى الاحتفاظ بالكود في مكان آمن.");await database(env).prepare("INSERT INTO digital_prize_admin_actions(action,prize_id,inventory_id,entitlement_id,telegram_id,admin_id,outcome,details) VALUES('resend',(SELECT prize_id FROM digital_prize_inventory WHERE id=?),?,?,?,?,'success','admin_resend')").bind(row.inventory_id,row.inventory_id,eid,String(row.telegram_id),String(id)).run();await log(env,"digital_prize_admin_resend","entitlement="+eid+";user="+row.telegram_id+";admin="+id);await edit(env,chat,messageId,"✅ تمت إعادة إرسال الكود إلى حساب الفائز الأصلي. لم تتغير حالة التسليم ولم يُخصم كود آخر.",(await adminDeliveredDigitalPrizesView(env)).keyboard);return;}catch(e){await database(env).prepare("INSERT INTO digital_prize_admin_actions(action,entitlement_id,telegram_id,admin_id,outcome,details) VALUES('resend',?,?,?,'failed',?)").bind(eid,String(row.telegram_id),String(id),String(e?.message||e).slice(0,180)).run();await edit(env,chat,messageId,"⚠️ فشل إرسال الكود أو تسجيل العملية. لم يتم تغيير حالة الجائزة. راجع سجل الإدارة.",(await adminDeliveredDigitalPrizesView(env)).keyboard);return;}}
   if(data==="adm_digital_inventory"){
    if(!admin)return;await clearState(env,id);const view=await digitalPrizeInventoryView(env);await edit(env,chat,messageId,view.text,view.keyboard);return;
  }
  const digitalAddMatch=data.match(/^adm_digital_add_([0-9]+)$/);
  if(digitalAddMatch){
    if(!admin)return;const prizeId=Number(digitalAddMatch[1]),prize=await database(env).prepare("SELECT id,title FROM raffle_prizes WHERE id=? AND prize_type='digital'").bind(prizeId).first();
    if(!prize){await edit(env,chat,messageId,"⚠️ الجائزة الرقمية غير موجودة.",(await digitalPrizeInventoryView(env)).keyboard);return;}
    try{await digitalPrizeKey(env);}catch(e){await edit(env,chat,messageId,"⚠️ لم يتم إعداد مفتاح تشفير الأكواد في Cloudflare Worker. أضف Secret باسم DIGITAL_PRIZE_ENCRYPTION_KEY بطول 32 حرفاً على الأقل قبل إضافة الأكواد.",(await digitalPrizeInventoryView(env)).keyboard);return;}
    await setState(env,id,"admin_digital_code_input",{prize_id:prizeId,prize_title:prize.title});
    await edit(env,chat,messageId,"🔐 <b>إضافة كود رقمي — خطوة 1</b>\nالجائزة: <b>"+esc(prize.title)+"</b>\nأرسل كوداً واحداً فقط. بعد حفظه يمكنك إضافة الكود التالي.",{inline_keyboard:[[{text:"❌ إلغاء",callback_data:"adm_digital_cancel"}]]});return;
  }
  if(data==="adm_digital_cancel"){
    if(!admin)return;await clearState(env,id);const view=await digitalPrizeInventoryView(env);await edit(env,chat,messageId,"تم الإلغاء دون حفظ الكود.\n"+view.text,view.keyboard);return;
  }
  if(data==="adm_digital_code_confirm"){
    if(!admin)return;const st=await getState(env,id),d=st?.data||{};
    if(!st||st.state!=="admin_digital_code_review"||!d.encrypted_payload||!d.fingerprint||!d.prize_id){await clearState(env,id);await edit(env,chat,messageId,"⚠️ انتهت جلسة إضافة الكود.",(await digitalPrizeInventoryView(env)).keyboard);return;}
    try{
      await database(env).prepare("INSERT INTO digital_prize_inventory(prize_id,encrypted_payload,payload_fingerprint,status,created_by,created_at) SELECT ?,?,?, 'available',?,? WHERE EXISTS(SELECT 1 FROM raffle_prizes WHERE id=? AND prize_type='digital')").bind(Number(d.prize_id),d.encrypted_payload,d.fingerprint,String(id),now(),Number(d.prize_id)).run();
    }catch(e){await edit(env,chat,messageId,"⚠️ تعذر حفظ الكود. قد يكون مكرراً أو حدث خطأ بالتشفير. لم نعرض محتوى الكود في السجل.",(await digitalPrizeInventoryView(env)).keyboard);return;}
    await clearState(env,id);await log(env,"digital_prize_code_added","prize="+d.prize_id+";admin="+id);
    const view=await digitalPrizeInventoryView(env);await edit(env,chat,messageId,"✅ تمت إضافة الكود وتخزينه مشفّراً. يمكنك إضافة أكواد أخرى من القائمة.\n"+view.text,view.keyboard);return;
  }
  const digitalRevealMatch=data.match(/^digital_prize_reveal_([0-9]+)$/);
  if(digitalRevealMatch){
    const entitlementId=Number(digitalRevealMatch[1]),row=await database(env).prepare("SELECT e.id,e.title_snapshot,e.status,i.id AS inventory_id,i.encrypted_payload FROM winner_prize_entitlements e JOIN digital_prize_inventory i ON i.assigned_entitlement_id=e.id WHERE e.id=? AND e.telegram_id=? AND e.prize_type='digital' AND e.status='ready' AND i.status='assigned'").bind(entitlementId,String(id)).first();
    if(!row){await edit(env,chat,messageId,"⚠️ الكود غير متاح أو سبق استلامه.",(await raffleMyPrizesView(env,id,lang)).keyboard);return;}
    let code;try{code=await decryptDigitalPrizeCode(env,row.encrypted_payload);}catch(e){await edit(env,chat,messageId,"⚠️ تعذر فك تشفير الكود. تواصل مع الإدارة دون مشاركة بيانات الدخول.");return;}
    const stamp=now();
    const results=await database(env).batch([
      database(env).prepare("UPDATE digital_prize_inventory SET status='delivered',delivered_at=? WHERE id=? AND status='assigned' AND assigned_entitlement_id=?").bind(stamp,row.inventory_id,entitlementId),
      database(env).prepare("UPDATE winner_prize_entitlements SET status='delivered',updated_at=? WHERE id=? AND telegram_id=? AND status='ready' AND EXISTS(SELECT 1 FROM digital_prize_inventory WHERE id=? AND status='delivered' AND assigned_entitlement_id=?)").bind(stamp,entitlementId,String(id),row.inventory_id,entitlementId),
      database(env).prepare("UPDATE prize_deliveries SET delivery_method='digital_code',delivery_reference='revealed_in_bot',delivered_by='system',delivered_at=?,status='delivered',notes='One-time encrypted code reveal' WHERE entitlement_id=? AND status='ready'").bind(stamp,entitlementId)
    ]);
    if(Number(results?.[0]?.meta?.changes||0)!==1||Number(results?.[1]?.meta?.changes||0)!==1){await edit(env,chat,messageId,"⚠️ تعذر تأكيد استلام الكود. يرجى مراجعة الإدارة.");return;}
    await log(env,"digital_prize_code_revealed","entitlement="+entitlementId+";user="+id);const rr=await database(env).prepare("SELECT raffle_id FROM winner_prize_entitlements WHERE id=?").bind(entitlementId).first();if(rr?.raffle_id)await maybeAutoArchiveRaffle(env,rr.raffle_id,"system");
    await edit(env,chat,messageId,"🎉 <b>كود جائزتك الرقمية</b>\nالجائزة: <b>"+esc(row.title_snapshot)+"</b>\n<code>"+esc(code)+"</code>\n\nاحتفظ بالكود في مكان آمن. لن يظهر مرة أخرى داخل البوت.",{inline_keyboard:[[{text:"🎁 جوائزي",callback_data:"my_prizes"}],[{text:"🏠 الرئيسية",callback_data:"home"}]]});return;
  }
  const claimViewMatch=data.match(/^adm_prize_claim_view_([0-9]+)$/);
  if(claimViewMatch){
    if(!admin)return;const view=await adminPrizeClaimDetailView(env,Number(claimViewMatch[1]));if(!view){await edit(env,chat,messageId,"⚠️ المطالبة غير موجودة.",(await adminPrizeClaimsView(env)).keyboard);return;}await edit(env,chat,messageId,view.text,view.keyboard);return;
  }
  const claimAcceptMatch=data.match(/^adm_prize_claim_accept_([0-9]+)$/);
  if(claimAcceptMatch){
    if(!admin)return;const claimId=Number(claimAcceptMatch[1]),claim=await database(env).prepare("SELECT c.entitlement_id,c.telegram_id,e.prize_type,e.title_snapshot FROM prize_claims c JOIN winner_prize_entitlements e ON e.id=c.entitlement_id WHERE c.id=? AND c.status='submitted'").bind(claimId).first();
    if(!claim){await edit(env,chat,messageId,"⚠️ المطالبة لم تعد بانتظار المراجعة.",(await adminPrizeClaimsView(env)).keyboard);return;}
    const stamp=now(),entitlementId=Number(claim.entitlement_id);
    if(claim.prize_type==="digital"){
      const stock=await database(env).prepare("SELECT id,encrypted_payload FROM digital_prize_inventory WHERE prize_id=(SELECT prize_id FROM winner_prize_entitlements WHERE id=?) AND status='available' ORDER BY id LIMIT 1").bind(entitlementId).first();
      if(!stock){await edit(env,chat,messageId,"⚠️ لا يوجد كود متاح لهذه الجائزة. أضف أكواداً من «مخزون الأكواد الرقمية» ثم أعد المحاولة.",{inline_keyboard:[[{text:"🔐 فتح مخزون الأكواد",callback_data:"adm_digital_inventory"}],[{text:"⬅️ المطالبة",callback_data:"adm_prize_claim_view_"+claimId}]]});return;}
      try{await decryptDigitalPrizeCode(env,stock.encrypted_payload);}catch(e){await edit(env,chat,messageId,"⚠️ مفتاح التشفير غير مضبوط أو لا يطابق مفتاح حفظ الأكواد. لم يتم تسليم الكود.",{inline_keyboard:[[{text:"⬅️ المطالبة",callback_data:"adm_prize_claim_view_"+claimId}]]});return;}
      const results=await database(env).batch([
        database(env).prepare("UPDATE prize_claims SET status='accepted',reviewed_by=?,reviewed_at=? WHERE id=? AND status='submitted'").bind(String(id),stamp,claimId),
        database(env).prepare("UPDATE digital_prize_inventory SET status='assigned',assigned_entitlement_id=?,assigned_at=? WHERE id=? AND status='available' AND NOT EXISTS(SELECT 1 FROM digital_prize_inventory WHERE assigned_entitlement_id=?)").bind(entitlementId,stamp,stock.id,entitlementId),
        database(env).prepare("UPDATE winner_prize_entitlements SET status='ready',updated_at=? WHERE id=? AND status='claim_submitted' AND EXISTS(SELECT 1 FROM prize_claims WHERE id=? AND status='accepted') AND EXISTS(SELECT 1 FROM digital_prize_inventory WHERE id=? AND status='assigned' AND assigned_entitlement_id=?)").bind(stamp,entitlementId,claimId,stock.id,entitlementId),
        database(env).prepare("INSERT OR IGNORE INTO prize_deliveries(entitlement_id,delivery_method,status,created_at) SELECT ?,'digital_code','ready',? WHERE EXISTS(SELECT 1 FROM winner_prize_entitlements WHERE id=? AND status='ready')").bind(entitlementId,stamp,entitlementId)
      ]);
      if(Number(results?.[0]?.meta?.changes||0)!==1||Number(results?.[1]?.meta?.changes||0)!==1||Number(results?.[2]?.meta?.changes||0)!==1){await edit(env,chat,messageId,"⚠️ تعذر تخصيص الكود بسبب تغيير متزامن. لم يتم تأكيد التسليم؛ أعد فتح المطالبة.");return;}
      await send(env,claim.telegram_id,"🎉 تمت الموافقة على مطالبتك بالجائزة الرقمية <b>"+esc(claim.title_snapshot)+"</b>. أصبح الكود جاهزاً للاستلام من زر «جوائزي» داخل البوت.");
      await log(env,"digital_prize_code_assigned","entitlement="+entitlementId+";inventory="+stock.id+";admin="+id);
      const view=await adminPrizeClaimDetailView(env,claimId);await edit(env,chat,messageId,"✅ تم تخصيص كود حصري للفائز. سيظهر له زر استلام الكود.\n"+view.text,view.keyboard);return;
    }
    await database(env).batch([
      database(env).prepare("UPDATE prize_claims SET status='accepted',reviewed_by=?,reviewed_at=? WHERE id=? AND status='submitted'").bind(String(id),stamp,claimId),
      database(env).prepare("UPDATE winner_prize_entitlements SET status='processing',updated_at=? WHERE id=? AND status='claim_submitted' AND EXISTS(SELECT 1 FROM prize_claims WHERE id=? AND status='accepted')").bind(stamp,entitlementId,claimId),
      database(env).prepare("INSERT OR IGNORE INTO prize_deliveries(entitlement_id,status,created_at) SELECT ?, 'pending',? WHERE EXISTS(SELECT 1 FROM winner_prize_entitlements WHERE id=? AND status='processing')").bind(entitlementId,stamp,entitlementId)
    ]);
    await send(env,claim.telegram_id,"✅ قبلت الإدارة مطالبتك بالجائزة، وبدأت مرحلة التجهيز. سنبلغك عند إتمام التسليم.");
    const view=await adminPrizeClaimDetailView(env,claimId);await edit(env,chat,messageId,view.text,view.keyboard);return;
  }
  const claimRejectMatch=data.match(/^adm_prize_claim_reject_([0-9]+)$/);
  if(claimRejectMatch){
    if(!admin)return;const claimId=Number(claimRejectMatch[1]),claim=await database(env).prepare("SELECT entitlement_id,telegram_id FROM prize_claims WHERE id=? AND status='submitted'").bind(claimId).first();
    if(!claim){await edit(env,chat,messageId,"⚠️ المطالبة لم تعد بانتظار المراجعة.",(await adminPrizeClaimsView(env)).keyboard);return;}
    await database(env).batch([
      database(env).prepare("UPDATE prize_claims SET status='rejected',reviewed_by=?,reviewed_at=? WHERE id=? AND status='submitted'").bind(String(id),now(),claimId),
      database(env).prepare("UPDATE winner_prize_entitlements SET status='rejected',updated_at=? WHERE id=? AND status='claim_submitted'").bind(now(),Number(claim.entitlement_id))
    ]);
    await send(env,claim.telegram_id,"⚠️ لم تتم الموافقة على مطالبتك بالجائزة. يرجى التواصل مع الإدارة عند الحاجة.");
    const view=await adminPrizeClaimsView(env);await edit(env,chat,messageId,"تم رفض المطالبة.\n\n"+view.text,view.keyboard);return;
  }
  const deliverMatch=data.match(/^adm_prize_deliver_([0-9]+)$/);
  if(deliverMatch){
    if(!admin)return;const entitlementId=Number(deliverMatch[1]),row=await database(env).prepare("SELECT title_snapshot,status FROM winner_prize_entitlements WHERE id=?").bind(entitlementId).first();
    if(!row||row.status!=="processing"){await edit(env,chat,messageId,"⚠️ الجائزة ليست في مرحلة التجهيز.");return;}
    await setState(env,id,"admin_prize_delivery_note",{entitlement_id:entitlementId});
    await edit(env,chat,messageId,"📦 <b>تأكيد تسليم الجائزة</b>\n"+esc(row.title_snapshot)+"\nأرسل مرجع التسليم أو وصفاً مختصراً يثبت إتمام التسليم (حتى 500 حرف). لن تُسجل كمسلمة قبل هذه الخطوة.",{inline_keyboard:[[{text:"❌ إلغاء",callback_data:"adm_prize_claims"}]]});return;
  }
  if(data==="raffle_my_wins"){
    if((await setting(env,"ui_my_prizes_visible","1"))!=="1"){await edit(env,chat,messageId,featureDisabledMsg(lang),actionBar(lang,{back:"home",cancel:false,includeHome:true}));return;}
    await clearState(env,id);const view=await raffleMyWinsView(env,id,lang);await edit(env,chat,messageId,view.text,view.keyboard);return;
  }
  if(data==="raffle_my_tickets"||/^raffle_tickets_page_\d+(?:_(?:all|active|ended))?$/.test(data)){
    if((await setting(env,"ui_raffles_visible","1"))!=="1"){await edit(env,chat,messageId,featureDisabledMsg(lang),actionBar(lang,{back:"home",cancel:false,includeHome:true}));return;}
    await clearState(env,id);const m=data.match(/^raffle_tickets_page_(\d+)(?:_(all|active|ended))?$/),view=await raffleMyTicketsView(env,id,lang,m?Number(m[1]):0,m?.[2]||"all");await edit(env,chat,messageId,view.text,view.keyboard);return;
  }
  const ticketViewMatch=data.match(/^raffle_ticket_view_(\d+)_(\d+)(?:_(all|active|ended))?$/);
  if(ticketViewMatch){const view=await raffleTicketDetailView(env,id,Number(ticketViewMatch[1]),lang,Number(ticketViewMatch[2]),ticketViewMatch[3]||"all");if(!view){await edit(env,chat,messageId,"لم يتم العثور على التذكرة.",actionBar(lang,{back:"raffle_my_tickets",cancel:false,includeHome:true}));return;}await edit(env,chat,messageId,view.text,view.keyboard);return;}
  const raffleCustomerMatch=data.match(/^raffle_customer_(\d+)$/);
  if(raffleCustomerMatch){
    if((await setting(env,"raffles_enabled","0"))!=="1"){await clearState(env,id);await edit(env,chat,messageId,featureDisabledMsg(lang),actionBar(lang,{back:"home",cancel:false,includeHome:true}));return;}
    await clearState(env,id);const view=await raffleCustomerDetailView(env,Number(raffleCustomerMatch[1]),id,lang);
    if(!view){await edit(env,chat,messageId,lang==="en"?"This raffle is no longer available.":"هذه المسابقة لم تعد متاحة.",(await raffleCustomerListView(env,lang)).keyboard);return;}
    await edit(env,chat,messageId,view.text,view.keyboard);return;
  }
  if (data === "my_points") {
    if((await setting(env,"ui_points_wallet_visible","1"))!=="1"){await edit(env,chat,messageId,featureDisabledMsg(lang),actionBar(lang,{back:"home",cancel:false,includeHome:true}));return;}
    await clearState(env,id);
    const view = await pointsWalletView(env, id, lang);
    await edit(env, chat, messageId, view.text, view.keyboard);
    return;
  }
  const pointsDetailMatch=data.match(/^points_history_view_(\d+)_(\d+)(?:_(all|earned|spent)_(all|day|week|month|year))?$/);
  if(pointsDetailMatch){await clearState(env,id);const view=await pointsHistoryDetailView(env,id,Number(pointsDetailMatch[1]),lang,Number(pointsDetailMatch[2]));if(!view){await edit(env,chat,messageId,"لم يتم العثور على الحركة.",actionBar(lang,{back:"my_points",cancel:false,includeHome:true}));return;}if(pointsDetailMatch[3]&&pointsDetailMatch[4])view.keyboard.inline_keyboard[0][0].callback_data="points_history_"+pointsDetailMatch[2]+"_"+pointsDetailMatch[3]+"_"+pointsDetailMatch[4];await edit(env,chat,messageId,view.text,view.keyboard);return;}
  const pointsHistoryMatch=data.match(/^points_history_(\d+)(?:_(all|earned|spent)_(all|day|week|month|year))?$/);
  if(pointsHistoryMatch){await clearState(env,id);const view=await pointsHistoryView(env,id,lang,Number(pointsHistoryMatch[1]),pointsHistoryMatch[2]||"all",pointsHistoryMatch[3]||"all");await edit(env,chat,messageId,view.text,view.keyboard);return;}
  if(data==="points_promo_start"){
    if((await setting(env,"points_promo_enabled","0"))!=="1"){await edit(env,chat,messageId,lang==="en"?"Promo codes are currently unavailable.":"خدمة الأكواد الترويجية غير متاحة حالياً.",actionBar(lang,{back:"my_points",cancel:false,includeHome:true}));return;}
    await setState(env,id,"points_promo_redeem_input");
    await edit(env,chat,messageId,lang==="en"?"🎟 <b>Redeem a promo code</b>\nSend your code below. Each code can be used once per account.":"🎟 <b>استبدال كود ترويجي</b>\nأرسل الكود الذي حصلت عليه. يمكن استخدام كل كود مرة واحدة فقط لكل حساب.",actionBar(lang,{back:"my_points",cancel:true,includeHome:true}));
    return;
  }
  if(data==="my_promo_history"||/^my_promo_filter_(all|day|week|month|year)$/.test(data)){
    await clearState(env,id);const p=data==="my_promo_history"?"all":data.slice("my_promo_filter_".length);
    let clause="";
    if(p==="day")clause=" AND date(r.created_at,'+3 hours')=date('now','+3 hours')";
    if(p==="week")clause=" AND date(r.created_at,'+3 hours')>=date('now','+3 hours','-'||((CAST(strftime('%w',datetime('now','+3 hours')) AS INTEGER)+6)%7)||' days') AND date(r.created_at,'+3 hours')<date('now','+3 hours','+'||(7-((CAST(strftime('%w',datetime('now','+3 hours')) AS INTEGER)+6)%7))||' days')";
    if(p==="month")clause=" AND date(r.created_at,'+3 hours')>=date('now','+3 hours','start of month') AND date(r.created_at,'+3 hours')<date('now','+3 hours','start of month','+1 month')";
    if(p==="year")clause=" AND date(r.created_at,'+3 hours')>=date('now','+3 hours','start of year') AND date(r.created_at,'+3 hours')<date('now','+3 hours','start of year','+1 year')";
    const rows=await database(env).prepare("SELECT c.code,r.reward_points,r.created_at FROM points_promo_redemptions r JOIN points_promo_codes c ON c.id=r.code_id WHERE r.telegram_id=?"+clause+" ORDER BY r.id DESC LIMIT 10").bind(String(id)).all();
    const lines=(rows.results||[]).map(x=>"• <b>"+esc(x.code)+"</b> — +"+fmt(x.reward_points)+" نقطة | "+esc(x.created_at||""));
    const buttons=[
      [{text:(lang==="en"?"Today 📅":"اليوم 📅"),callback_data:"my_promo_filter_day"},{text:(lang==="en"?"This week 🗓️":"هذا الأسبوع 🗓️"),callback_data:"my_promo_filter_week"}],
      [{text:(lang==="en"?"This month 📆":"هذا الشهر 📆"),callback_data:"my_promo_filter_month"},{text:(lang==="en"?"This year 📊":"هذه السنة 📊"),callback_data:"my_promo_filter_year"}],
      [{text:(lang==="en"?"All operations 📚":"كل العمليات 📚"),callback_data:"my_promo_filter_all"}],
      [{text:lang==="en"?"↩️ Back to points wallet":"العودة إلى محفظة نقاطي",callback_data:"my_points"}],
      [{text:lang==="en"?"🏠 Back to main menu":"العودة إلى الرئيسية",callback_data:"home"}]
    ];
    await edit(env,chat,messageId,(lang==="en"?"📜 <b>Promo code history</b>":"📜 <b>سجل الأكواد الترويجية</b>")+"\n━━━━━━━━━━━━━━━━━━\n"+(lines.join("\n")||(lang==="en"?"No codes used.":"لا توجد أكواد ضمن الفترة.")),{inline_keyboard:buttons});return;
  }
  if (data === "my_referrals") {
    const view = await referralsView(env, id, lang);
    await edit(env, chat, messageId, view.text, view.keyboard);
    return;
  }
  if(data==="account_summary"){
    const view=await accountSummaryView(env,id,"all",lang);await edit(env,chat,messageId,view.text,view.keyboard);return;
  }
  const summaryMatch=data.match(/^summary_(day|month|all)$/);
  if(summaryMatch){const view=await accountSummaryView(env,id,summaryMatch[1],lang);await edit(env,chat,messageId,view.text,view.keyboard);return;}
  if(data==="operation_search"){
    await setState(env,id,"operation_search");
    await edit(env,chat,messageId,lang==="en"?"🔎 Send the operation number or exact amount to search.":"🔎 أرسل رقم العملية أو المبلغ للبحث عنه.",{inline_keyboard:[[{text:lang==="en"?"↩️ Back":"↩️ رجوع",callback_data:"home"}]]});return;
  }
  if(data==="my_favorites"||data==="favorites_manage"){
    const view=await favoritesView(env,id,lang,data==="favorites_manage");await edit(env,chat,messageId,view.text,view.keyboard);return;
  }
  const favoriteToggle=data.match(/^fav_toggle_(rates|gold|calc|goldcalc|sham_exchange|hub_alerts|hub_ads|hub_bots)$/);
  if(favoriteToggle){
    await toggleFavorite(env,id,favoriteToggle[1]);
    const view=await favoritesView(env,id,lang,true);await edit(env,chat,messageId,view.text,view.keyboard);return;
  }
  if (data === "my_operations") {
    await clearState(env, id);
    const view = await userOperationsView(env, id, lang);
    await edit(env, chat, messageId, view.text, view.keyboard);
    return;
  }
  const shamStatusMatch=data.match(/^ops_sham_status_(pending|completed|rejected|refunded)$/);
  if(shamStatusMatch){
    await clearState(env,id);
    const view=await userShamStatusPeriodView(env,id,shamStatusMatch[1],lang);
    await edit(env,chat,messageId,view.text,view.keyboard);
    return;
  }
  const shamPeriodMatch=data.match(/^ops_sham_period_(pending|completed|rejected|refunded)_(day|week|month|year|all)$/);
  if(shamPeriodMatch){
    await clearState(env,id);
    const view=await userOperationsPeriodView(env,id,"sham",shamPeriodMatch[2],lang,shamPeriodMatch[1]);
    await edit(env,chat,messageId,view.text,view.keyboard);
    return;
  }
  const operationsSectionMatch=data.match(/^ops_section_(sham|ad|support|alert)$/);
  if(operationsSectionMatch){
    await clearState(env,id);
    const view=await userOperationsSectionView(env,id,operationsSectionMatch[1],lang);
    await edit(env,chat,messageId,view.text,view.keyboard);
    return;
  }
  const operationsPeriodMatch=data.match(/^ops_period_(sham|ad|support|alert)_(day|week|month|year|all)$/);
  if(operationsPeriodMatch){
    await clearState(env,id);
    const view=await userOperationsPeriodView(env,id,operationsPeriodMatch[1],operationsPeriodMatch[2],lang);
    await edit(env,chat,messageId,view.text,view.keyboard);
    return;
  }
  if (data === "my_support") {
    await clearState(env,id);
    const view=await userSupportHistoryView(env,id,lang);
    await edit(env,chat,messageId,view.text,view.keyboard);
    return;
  }
  const operationMatch=data.match(/^op_(sham|ad|support|alert)_(\d+)$/);
  if(operationMatch){
    await clearState(env,id);
    const view=await userOperationDetailView(env,id,operationMatch[1],operationMatch[2],lang,publicOrigin);
    await edit(env,chat,messageId,view.text,view.keyboard);
    return;
  }

  if (data === "hub_market") {
    await clearState(env, id);
    const flags = await featuresEnabled(env, ["rates", "gold", "allrates"]);
    await edit(env, chat, messageId,
      lang === "en" ? "📈 <b>Market Prices</b>\nChoose what you want to view:" : "📈 <b>أسعار السوق</b>\nاختر الأسعار التي تريد عرضها:",
      marketHubKeyboard(lang, flags)
    );
    return;
  }

  if (data === "hub_calculators") {
    await clearState(env, id);
    await edit(env, chat, messageId,
      lang === "en" ? "🧮 <b>Financial Calculators</b>\nChoose a calculator:" : "🧮 <b>الحاسبات المالية</b>\nاختر الحاسبة المطلوبة:",
      await calculatorsHubKeyboard(env, lang)
    );
    return;
  }

  if (data === "hub_account") {
    await clearState(env, id);
    await edit(env, chat, messageId,
      lang === "en" ? "👤 <b>My Account</b>\nChoose an option:" : "👤 <b>حسابي</b>\nاختر الخدمة المطلوبة:",
      accountHubKeyboard(lang)
    );
    return;
  }

  if (data === "hub_alerts") {
    await clearState(env, id);
    await edit(
      env,
      chat,
      messageId,
      lang === "en" ? "🎯 <b>Price Alerts</b>\nChoose an action:" : "🎯 <b>إدارة تنبيهات الأسعار</b>\nاختر الإجراء المطلوب:",
      alertsHubKeyboard(lang)
    );
    return;
  }

  if (data === "hub_ads") {
    await clearState(env, id);
    await edit(
      env,
      chat,
      messageId,
      lang === "en" ? "📣 <b>Sponsored Ads</b>\nOrder a new ad or view your ads:" : "📣 <b>الإعلانات الممولة</b>\nاطلب إعلاناً جديداً أو تابع حالة إعلاناتك:",
      adsHubKeyboard(lang)
    );
    return;
  }

  if (data === "hub_bots") {
    await clearState(env, id);
    await edit(
      env,
      chat,
      messageId,
      lang === "en" ? "🤖 <b>Bots & Services</b>\nChoose a service:" : "🤖 <b>البوتات والخدمات الإضافية</b>\nاختر الخدمة التي تريدها:",
      await botsHubKeyboard(env, lang)
    );
    return;
  }

  if (data === "hub_help") {
    await clearState(env, id);
    await edit(
      env,
      chat,
      messageId,
      lang === "en" ? "ℹ️ <b>Help & Support</b>\nChoose an option:" : "ℹ️ <b>المساعدة والدعم</b>\nاختر الخيار المناسب:",
      await helpHubKeyboard(env, lang)
    );
    return;
  }

  if (data === "hub_settings") {
    await clearState(env, id);
    await edit(
      env,
      chat,
      messageId,
      lang === "en" ? "⚙️ <b>Settings & Channel</b>\nChoose an option:" : "⚙️ <b>الإعدادات والقناة</b>\nاختر الخيار المطلوب:",
      await settingsHubKeyboard(env, lang)
    );
    return;
  }

  if (data === "cancel") {
    await clearState(env, id);
    await edit(env, chat, messageId, lang === "en" ? "Operation cancelled." : "تم إلغاء العملية.", actionBar(lang, { back: "home", cancel: false, includeHome: true }));
    return;
  }

  if (data === "rates" || data === "allrates" || data === "gold") {
    const html = data === "gold" ? await goldText(env, lang) : await ratesText(env, lang, data === "allrates");
    const shareText = await bulletinShareText(env, html);
    const shareLink = await createWhatsAppShareLink(env, publicOrigin, shareText);
    const bar = actionBar(lang, { back: "hub_market", cancel: false, includeHome: true });
    await edit(env, chat, messageId, html, {
      inline_keyboard: [
        [{ text: lang === "en" ? "🟢 Share bulletin on WhatsApp" : "🟢 مشاركة النشرة عبر واتساب", url: shareLink }],
        ...bar.inline_keyboard
      ]
    });
    return;
  }

  if (data === "refresh") {
    await edit(
      env,
      chat,
      messageId,
      lang === "en" ? "ℹ️ Manual price refresh is no longer available. Prices update automatically." : "ℹ️ تم إلغاء التحديث اليدوي. تُحدّث الأسعار تلقائياً.",
      actionBar(lang, { back: "hub_settings", cancel: false, includeHome: true })
    );
    return;
  }

  if (data === "calc") {
    await setState(env, id, "currency_amount");
    await edit(env, chat, messageId, lang === "en" ? "🧮 <b>Currency Calculator</b>\nSend the amount to convert:" : "🧮 <b>حاسبة العملات</b>\nأرسل المبلغ الذي تريد تحويله:", actionBar(lang, { back: "hub_calculators", cancel: true, includeHome: true }));
    return;
  }

  if (data.startsWith("src_") || data.startsWith("dst_")) {
    const code = data.slice(4);
    const st = await getState(env, id);
    if (!st) {
      await edit(env, chat, messageId, lang === "en" ? "⚠️ Session expired. Please start again." : "⚠️ انتهت الجلسة السابقة. يرجى البدء من جديد.", actionBar(lang, { back: "calc", retry: "calc", cancel: false, includeHome: true }));
      return;
    }

    if (data.startsWith("src_") && st.state === "currency_source") {
      await setState(env, id, "currency_target", { ...st.data, from: code });
      await edit(env, chat, messageId, lang === "en" ? `Choose target currency from <b>${code}</b>:` : `اختر العملة التي تريد التحويل إليها من <b>${code}</b>:`, currencyPicker("dst", lang, true, "calc", null, true));
      return;
    }

    if (data.startsWith("dst_") && st.state === "currency_target") {
      try {
        await currencyResult(env, chat, id, st.data.from, code, Number(st.data.amount), lang, messageId);
      } catch (e) {
        await clearState(env, id);
        await edit(env, chat, messageId, lang === "en" ? `Calculation failed: ${esc(e.message)}` : `تعذر الحساب: ${esc(e.message)}`, actionBar(lang, { back: "calc", retry: "calc", cancel: false, includeHome: true }));
      }
      return;
    }
  }

  if (data === "goldcalc") {
    await setState(env, id, "gold_weight");
    await edit(env, chat, messageId, lang === "en" ? "⚖️ <b>Gold Calculator</b>\nSend weight in grams:" : "⚖️ <b>حاسبة الذهب</b>\nأرسل الوزن بالغرام:", actionBar(lang, { back: "hub_calculators", cancel: true, includeHome: true }));
    return;
  }

  if (data.startsWith("goldk_")) {
    const k = Number(data.split("_")[1]);
    const st = await getState(env, id);
    if (!st || st.state !== "gold_karat") {
      await edit(env, chat, messageId, lang === "en" ? "⚠️ Session expired. Please start again." : "⚠️ انتهت الجلسة السابقة. يرجى البدء من جديد.", actionBar(lang, { back: "goldcalc", retry: "goldcalc", cancel: false, includeHome: true }));
      return;
    }
    if (KARATS.includes(k)) await finishGoldCalc(env, chat, id, k, lang, messageId);
    return;
  }

  if (data === "alert") {
    await clearState(env, id);
    const kb = currencyPicker("alrc", lang, false, "hub_alerts", null, false);
    kb.inline_keyboard.unshift([{
      text: lang === "en" ? "🔔 My alerts" : "🔔 تنبيهاتي النشطة",
      callback_data: "my_alerts"
    }]);
    await edit(
      env,
      chat,
      messageId,
      lang === "en"
        ? "🎯 <b>Create Price Alert</b>\nChoose currency (based on Sell price):"
        : "🎯 <b>تنبيه السعر الحدي</b>\nاختر العملة (يعتمد التنبيه على سعر المبيع Sell):",
      kb
    );
    return;
  }

  if (data.startsWith("alrc_")) {
    const code = data.slice(5).toUpperCase();
    if (!CURRENCIES[code]) return;
    const mode = await setting(env, "price_mode", "auto");
    const last = await setting(env, "last_sync");
    if (mode === "auto" && (!last || Date.now() - Date.parse(last) >= SYNC_MINUTES * 60000)) {
      await syncSafe(env, false);
    }
    const r = await getRate(env, code);
    if (!r) {
      await edit(env, chat, messageId, lang === "en" ? `⚠️ Rate for ${esc(code)} is unavailable.` : `⚠️ سعر العملة ${esc(code)} غير متوفر حالياً.`, actionBar(lang, { back: "alert", retry: `alrc_${code}`, cancel: false, includeHome: true }));
      return;
    }
    const sellPrice = Number(r.sell);
    await edit(
      env,
      chat,
      messageId,
      lang === "en"
        ? `🎯 <b>Alert for ${esc(code)}</b>\n💵 Current Sell Price: <b>${fmt(sellPrice)}</b> SYP\n\nChoose alert direction:`
        : `🎯 <b>تنبيه ${esc(code)}</b>\n💵 سعر المبيع الحالي: <b>${fmt(sellPrice)}</b> ل.س\n\nاختر اتجاه التنبيه:`,
      alertDirectionKeyboard(code, lang)
    );
    return;
  }

  if (data.startsWith("alrd_above_") || data.startsWith("alrd_below_")) {
    const isAbove = data.startsWith("alrd_above_");
    const dir = isAbove ? "above" : "below";
    const code = data.replace(/^alrd_(above|below)_/, "").toUpperCase();
    if (!CURRENCIES[code]) return;

    const r = await getRate(env, code);
    if (!r) {
      await edit(env, chat, messageId, lang === "en" ? `⚠️ Rate for ${esc(code)} is unavailable.` : `⚠️ سعر العملة ${esc(code)} غير متوفر حالياً.`, actionBar(lang, { back: "alert", retry: `alrc_${code}`, cancel: false, includeHome: true }));
      return;
    }
    const sellPrice = Number(r.sell);
    const dirText = lang === "en"
      ? (dir === "above" ? "Above current price" : "Below current price")
      : (dir === "above" ? "أعلى من السعر الحالي" : "أقل من السعر الحالي");

    await edit(
      env,
      chat,
      messageId,
      lang === "en"
        ? `🎯 <b>${esc(code)} — ${dirText}</b>\n💵 Current Sell Price: <b>${fmt(sellPrice)}</b> SYP\n\nChoose a quick percentage or enter a custom target:`
        : `🎯 <b>${esc(code)} — ${dirText}</b>\n💵 سعر المبيع الحالي: <b>${fmt(sellPrice)}</b> ل.س\n\nاختر نسبة سريعة أو أدخل سعراً مخصصاً:`,
      alertTargetKeyboard(code, dir, sellPrice, lang)
    );
    return;
  }

  if (data.startsWith("alrp_")) {
    const parts = data.split("_");
    const code = String(parts[1] || "").toUpperCase();
    const dir = parts[2];
    const price = num(parts[3]);
    if (!CURRENCIES[code] || !["above", "below"].includes(dir) || !price) return;

    const created = await createAlertSafe(env, id, code, price, dir);
    await clearState(env, id);

    const kb = actionBar(lang, { back: "hub_alerts", cancel: false, includeHome: true });
    if (!created.ok && created.reason === "duplicate") {
      await edit(env, chat, messageId, lang === "en" ? "⚠️ You already have an active alert with this target and direction." : "⚠️ يوجد لديك بالفعل تنبيه نشط مطابق لهذا الهدف والاتجاه.", kb);
      return;
    }

    await edit(
      env,
      chat,
      messageId,
      lang === "en"
        ? `✅ <b>Price alert created!</b>\n\nCurrency: <b>${esc(code)}</b>\nReference: <b>Sell Price</b>\nTarget: <b>${fmt(price)}</b> SYP\nCondition: ${dir === "above" ? "Sell >= target" : "Sell <= target"}\n\nYou will be notified once when reached.`
        : `✅ تم إنشاء التنبيه بنجاح.\n\nالعملة: <b>${esc(code)}</b>\nالمرجع: <b>سعر المبيع (Sell)</b>\nالسعر المستهدف: <b>${fmt(price)}</b> ل.س\nالشرط: ${dir === "above" ? "عند وصول سعر المبيع إلى هذا الرقم أو أعلى" : "عند وصول سعر المبيع إلى هذا الرقم أو أقل"}\n\nسيصلك إشعار مرة واحدة عند تحقق الشرط.`,
      kb
    );
    return;
  }

  if (data.startsWith("alrcust_")) {
    const parts = data.split("_");
    const code = String(parts[1] || "").toUpperCase();
    const dir = parts[2];
    if (!CURRENCIES[code] || !["above", "below"].includes(dir)) return;

    await setState(env, id, "alert_custom_price", { code, direction: dir });
    await edit(
      env,
      chat,
      messageId,
      lang === "en"
        ? `✍️ <b>Custom target price for ${esc(code)}</b>\nSend the target price in SYP (e.g., 13500):`
        : `✍️ <b>إدخال سعر مستهدف مخصص لعملة ${esc(code)}</b>\nأرسل السعر المستهدف بالليرة السورية (مثال: 13500):`,
      actionBar(lang, { back: `alrd_${dir}_${code}`, cancel: true, includeHome: true })
    );
    return;
  }

  if (data === "my_alerts") {
    const view = await userAlertsView(env, id, lang);
    await edit(env, chat, messageId, view.text, view.keyboard);
    return;
  }

  if (data.startsWith("pause_alert_") || data.startsWith("resume_alert_")) {
    const pause=data.startsWith("pause_alert_");
    const alertId=Number(data.slice(pause ? "pause_alert_".length : "resume_alert_".length));
    if(!Number.isInteger(alertId)||alertId<=0)return;
    const changed=await database(env).prepare("UPDATE price_alerts SET paused=? WHERE id=? AND telegram_id=? AND active=1").bind(pause?1:0,alertId,String(id)).run();
    const view=await userAlertsView(env,id,lang);
    const prefix=changed.meta?.changes?(pause?(lang==="en"?"⏸ Alert paused.\n\n":"⏸ تم إيقاف التنبيه مؤقتاً.\n\n"):(lang==="en"?"▶️ Alert resumed.\n\n":"▶️ تم استئناف التنبيه.\n\n")):(lang==="en"?"⚠️ Alert not found or not yours.\n\n":"⚠️ التنبيه غير موجود أو لا يخصك.\n\n");
    await edit(env,chat,messageId,prefix+view.text,view.keyboard);
    return;
  }

  if (data.startsWith("del_alert_")) {
    const alertId = Number(data.slice("del_alert_".length));
    if (!Number.isInteger(alertId) || alertId <= 0) return;

    const del = await database(env).prepare("DELETE FROM price_alerts WHERE id=? AND telegram_id=?").bind(alertId, String(id)).run();

    const view = await userAlertsView(env, id, lang);
    const prefix = del.meta?.changes
      ? (lang === "en" ? "✅ Alert deleted.\n\n" : "✅ تم حذف التنبيه.\n\n")
      : (lang === "en" ? "⚠️ Alert not found or not yours.\n\n" : "⚠️ التنبيه غير موجود أو لا يخصك.\n\n");
    await edit(env, chat, messageId, prefix + view.text, view.keyboard);
    return;
  }

  if (data === "my_ads") {
    const view = await userAdsView(env, id, lang);
    await edit(env, chat, messageId, view.text, view.keyboard);
    return;
  }

  if (data === "sponsored_ad") {
    await clearState(env, id);
    const view = await sponsoredAdView(env, lang);
    await edit(env, chat, messageId, view.text, view.keyboard);
    return;
  }

  if (data.startsWith("adreq_plan_")) {
    const planId = Number(data.slice("adreq_plan_".length));
    if (!Number.isInteger(planId) || planId <= 0) return;

    const plan = await database(env).prepare("SELECT * FROM ad_plans WHERE id=? AND active=1").bind(planId).first();
    if (!plan) {
      await edit(env, chat, messageId, lang === "en" ? "⚠️ This plan is unavailable." : "⚠️ هذه الباقة غير متاحة حالياً.", actionBar(lang, { back: "sponsored_ad", cancel: false, includeHome: true }));
      return;
    }

    await setState(env, id, "ad_req_text", {
      plan_id: plan.id,
      duration_label: plan.label,
      duration_hours: plan.duration_hours,
      price_text: plan.price_text
    });

    await edit(
      env,
      chat,
      messageId,
      lang === "en"
        ? `📝 <b>Sponsored Ad Request — Step 1</b>\nDuration: <b>${esc(plan.label)}</b> (${plan.duration_hours}h)\nPrice: <b>${esc(plan.price_text)}</b>\n\nSend the ad text you want to publish:`
        : `📝 <b>طلب إعلان ممول — الخطوة 1</b>\nالمدة: <b>${esc(plan.label)}</b> (${plan.duration_hours} ساعة)\nالسعر: <b>${esc(plan.price_text)}</b>\n\nأرسل الآن نص الإعلان الذي تريد نشره:`,
      actionBar(lang, { back: "sponsored_ad", cancel: true, includeHome: true })
    );
    return;
  }

  if (data === "ad_skip_url") {
    const st = await getState(env, id);
    if (!st) {
      await edit(env, chat, messageId, lang === "en" ? "⚠️ This ad session has expired. Please start a new request." : "⚠️ انتهت جلسة الإعلان. ابدأ طلباً جديداً من قائمة الإعلانات.", actionBar(lang, { back: "sponsored_ad", retry: "sponsored_ad", cancel: false, includeHome: true }));
      return;
    }
    // Telegram may deliver an old/retried callback after the next step was already saved.
    // Resume the current step instead of incorrectly declaring the whole session expired.
    if (st.state === "ad_req_url") {
      await setState(env, id, "ad_req_phone", { ...st.data, ad_url: "" });
    } else if (!["ad_req_phone", "ad_req_location", "ad_req_photos"].includes(st.state)) {
      await edit(env, chat, messageId, lang === "en" ? "⚠️ This ad request is no longer active. Please start a new request." : "⚠️ طلب الإعلان هذا لم يعد نشطاً. ابدأ طلباً جديداً من قائمة الإعلانات.", actionBar(lang, { back: "sponsored_ad", retry: "sponsored_ad", cancel: false, includeHome: true }));
      return;
    }
    const current = await getState(env, id);
    if (current?.state === "ad_req_phone") {
      await send(env, chat, "📱 <b>الخطوة 3: رقم الهاتف للتواصل (اختياري)</b>\nاضغط على زر <b>مشاركة رقم الهاتف</b> بالأسفل أو اختر <b>تخطي</b>:", {
        keyboard: [[{ text: "📱 مشاركة رقم الهاتف", request_contact: true }], [{ text: "⏭ تخطي رقم الهاتف" }]], resize_keyboard: true, one_time_keyboard: true
      });
    } else if (current?.state === "ad_req_location") {
      await send(env, chat, "📍 <b>الخطوة 4: مشاركة الموقع الجغرافي (اختياري)</b>\nاضغط على زر <b>مشاركة الموقع</b> بالأسفل أو اختر <b>تخطي</b>:", {
        keyboard: [[{ text: "📍 مشاركة الموقع", request_location: true }], [{ text: "⏭ تخطي الموقع" }]], resize_keyboard: true, one_time_keyboard: true
      });
    } else if (current?.state === "ad_req_photos") {
      await send(env, chat, "🖼 <b>الخطوة 5: صور الإعلان (اختياري)</b>\nأرسل حتى 5 صور أو اضغط على زر تخطي الصور وإرسال الطلب.", { inline_keyboard: [[{ text: "⏭ تخطي الصور وإرسال الطلب", callback_data: "ad_finish_photos" }]] });
    }
    return;
  }

  if (data === "ad_clear_photos") {
    const st = await getState(env, id);
    if (!st || st.state !== "ad_req_photos") return;
    await setState(env, id, "ad_req_photos", { ...st.data, photos: [] });
    const bar = actionBar(lang, { back: "sponsored_ad", cancel: true, includeHome: true });
    await edit(env, chat, messageId, "🗑 تم مسح الصور المرفقة. أرسل صوراً جديدة أو اضغط على <b>تخطي الصور وإرسال الطلب</b>:", {
      inline_keyboard: [
        [{ text: "⏭ تخطي الصور وإرسال الطلب", callback_data: "ad_finish_photos" }],
        ...bar.inline_keyboard
      ]
    });
    return;
  }

  if (data === "ad_finish_photos") {
    const st = await getState(env, id);
    if (st?.state === "ad_payment_tx" || st?.state === "ad_submitting") {
      await edit(env, chat, messageId, lang === "en" ? "✅ Your ad request is already being submitted or was submitted. Please wait for the payment step." : "✅ طلب إعلانك قيد الإرسال أو تم إرساله بالفعل. انتظر ظهور خطوة الدفع.", actionBar(lang, { back: "sponsored_ad", cancel: false, includeHome: true }));
      return;
    }
    if (!st || st.state !== "ad_req_photos") {
      await edit(env, chat, messageId, lang === "en" ? "⚠️ This ad request is no longer active. Please start a new request." : "⚠️ طلب الإعلان هذا لم يعد نشطاً. ابدأ طلباً جديداً من قائمة الإعلانات.", actionBar(lang, { back: "sponsored_ad", retry: "sponsored_ad", cancel: false, includeHome: true }));
      return;
    }
    await setState(env, id, "ad_submitting", st.data);
    await finalizeAdRequest(env, chat, id, st.data, lang);
    return;
  }

  if (data === "sham_exchange") {
    await clearState(env, id);
    const shamLink = String(await setting(env, "sham_cash_link", "") || "").trim();
    const defaultShamLinkMessage = "لم تحدد الإدارة رابط شام كاش بعد — يرجى مراجعة الإدارة.";
    const displayShamLink = lang === "en" && shamLink === defaultShamLinkMessage
      ? "The administrator has not configured the Sham Cash account yet. Please contact the administrator."
      : shamLink;
    await edit(env, chat, messageId,
      lang === "en"
        ? `💸 <b>Automatic exchange via Sham Cash</b>\n━━━━━━━━━━━━━━━━━━\nSham Cash account for sending: <code>${esc(displayShamLink)}</code>\n\nSupported currencies: USD, TRY and SYP only.\nEnter the sending amount to begin:`
        : `💸 <b>الصرافة الآلية عبر شام كاش</b>\n━━━━━━━━━━━━━━━━━━\nحساب شام كاش للإرسال: <code>${esc(displayShamLink)}</code>\n\nالعملات المدعومة: USD وTRY وSYP فقط.\nأدخل مبلغ الإرسال للبدء:`,
      actionBar(lang, { back: "home", cancel: true, includeHome: true }));
    await setState(env, id, "sham_amount", {});
    return;
  }

  if (data.startsWith("shamfrom_")) {
    const from = data.slice("shamfrom_".length).toUpperCase();
    if (!SHAM_CURRENCIES.includes(from)) return;
    const st = await getState(env, id);
    if (!st || st.state !== "sham_from") {
      await edit(env, chat, messageId, lang === "en" ? "⚠️ Session expired. Please start a new request." : "⚠️ انتهت الجلسة. ابدأ طلباً جديداً.", actionBar(lang, { back: "sham_exchange", retry: "sham_exchange", cancel: false, includeHome: true }));
      return;
    }
    await setState(env, id, "sham_to", { ...st.data, from_currency: from });
    await edit(env, chat, messageId, lang === "en" ? `Choose the receiving currency (different from ${from}):` : `اختر عملة الاستلام (مختلفة عن ${from}):`, shamCurrencyKeyboard("shamto", from, lang));
    return;
  }

  if (data.startsWith("shamto_")) {
    const to = data.slice("shamto_".length).toUpperCase();
    const st = await getState(env, id);
    if (!st || st.state !== "sham_to") {
      await edit(env, chat, messageId, lang === "en" ? "⚠️ Session expired. Please start a new request." : "⚠️ انتهت الجلسة. ابدأ طلباً جديداً.", actionBar(lang, { back: "sham_exchange", retry: "sham_exchange", cancel: false, includeHome: true }));
      return;
    }
    try {
      const quote = await getShamQuote(env, st.data.from_currency, to, st.data.sent_amount);
      await setState(env, id, "sham_fee_mode", { quote });
      await edit(env, chat, messageId,
        lang === "en"
          ? `💱 <b>Final customer quote</b>\nSending amount: <b>${fmt(quote.sentAmount, shamCurrencyDecimals(quote.fromCurrency))} ${quote.fromCurrency}</b>\nReceiving currency: <b>${quote.toCurrency}</b>\nExchange rate after margin: <b>${fmt(quote.appliedRate, 8)}</b> ${quote.toCurrency} per 1 ${quote.fromCurrency}\nExpected amount before fees: <b>${fmt(roundCurrency(quote.receiveBeforeFee, quote.toCurrency), shamCurrencyDecimals(quote.toCurrency))} ${quote.toCurrency}</b>\n\nChoose the fee payment method (fee: ${fmt(quote.feePer100Usd, 4)} USD per 100 USD):`
          : `💱 <b>عرض السعر النهائي للزبون</b>\nمبلغ الإرسال: <b>${fmt(quote.sentAmount, shamCurrencyDecimals(quote.fromCurrency))} ${quote.fromCurrency}</b>\nعملة الاستلام: <b>${quote.toCurrency}</b>\nسعر الصرف بعد هامش الصرافة: <b>${fmt(quote.appliedRate, 8)}</b> ${quote.toCurrency} لكل 1 ${quote.fromCurrency}\nالمبلغ المتوقع استلامه قبل احتساب الأجور: <b>${fmt(roundCurrency(quote.receiveBeforeFee, quote.toCurrency), shamCurrencyDecimals(quote.toCurrency))} ${quote.toCurrency}</b>\n\nاختر طريقة دفع الأجور (الأجور ${fmt(quote.feePer100Usd, 4)}$ لكل 100$):`,
        shamFeeModeKeyboard(lang));
    } catch (e) {
      await edit(env, chat, messageId, `⚠️ ${esc(e.message)}`, actionBar(lang, { back: "sham_exchange", retry: "sham_exchange", cancel: false, includeHome: true }));
    }
    return;
  }

  if (data === "shamfee_separate" || data === "shamfee_deduct") {
    const st = await getState(env, id);
    if (!st || st.state !== "sham_fee_mode" || !st.data?.quote) {
      await edit(env, chat, messageId, lang === "en" ? "⚠️ The quote session expired. Please start a new request." : "⚠️ انتهت جلسة التسعير. ابدأ طلباً جديداً.", actionBar(lang, { back: "sham_exchange", retry: "sham_exchange", cancel: false, includeHome: true }));
      return;
    }
    const feeMode = data === "shamfee_separate" ? "separate" : "deduct";
    const quote = { ...st.data.quote, feeMode };
    const breakdown = calculateShamSendBreakdown(quote.sentAmount, quote.fromCurrency, feeMode, quote.feePer100Usd, quote.usdToSendRate);
    const expected = roundCurrency(breakdown.conversionAmount * quote.appliedRate, quote.toCurrency);
    quote.feeMode = feeMode;
    const invoice = shamInvoiceText(quote, breakdown, expected, lang);
    await setState(env, id, "sham_confirm", { quote, breakdown, expected });
    await edit(env, chat, messageId, invoice, shamInvoiceKeyboard(lang));
    return;
  }

  if (data === "sham_back_to_currencies") {
    const st = await getState(env, id);
    const quote = st?.data?.quote;
    if (!quote || !quote.fromCurrency || !quote.sentAmount) {
      await edit(env, chat, messageId, lang === "en" ? "⚠️ Quote data expired. Please start a new request." : "⚠️ انتهت بيانات التسعير. ابدأ طلباً جديداً.", actionBar(lang, { back: "home", retry: "sham_exchange", cancel: false, includeHome: true }));
      return;
    }
    await setState(env, id, "sham_to", { sent_amount: quote.sentAmount, from_currency: quote.fromCurrency });
    await edit(env, chat, messageId, `اختر عملة الاستلام (مختلفة عن ${quote.fromCurrency}):`, shamCurrencyKeyboard("shamto", quote.fromCurrency, lang));
    return;
  }

  if (data === "sham_back_fee_mode") {
    const st = await getState(env, id);
    if (!st || st.state !== "sham_confirm" || !st.data?.quote) {
      await edit(env, chat, messageId, lang === "en" ? "⚠️ Invoice expired. Please start a new request." : "⚠️ انتهت الفاتورة. ابدأ طلباً جديداً.", actionBar(lang, { back: "home", retry: "sham_exchange", cancel: false, includeHome: true }));
      return;
    }
    const q = st.data.quote;
    await setState(env, id, "sham_fee_mode", { quote: q });
    await edit(env, chat, messageId,
      lang === "en"
        ? `💱 <b>Final customer quote</b>\nSending amount: <b>${fmt(q.sentAmount, shamCurrencyDecimals(q.fromCurrency))} ${q.fromCurrency}</b>\nReceiving currency: <b>${q.toCurrency}</b>\nExchange rate after margin: <b>${fmt(q.appliedRate, 8)}</b> ${q.toCurrency} per 1 ${q.fromCurrency}\nExpected amount before fees: <b>${fmt(roundCurrency(q.receiveBeforeFee, q.toCurrency), shamCurrencyDecimals(q.toCurrency))} ${q.toCurrency}</b>\n\nChoose the fee payment method (fee: ${fmt(q.feePer100Usd, 4)} USD per 100 USD):`
        : `💱 <b>عرض السعر النهائي للزبون</b>\nمبلغ الإرسال: <b>${fmt(q.sentAmount, shamCurrencyDecimals(q.fromCurrency))} ${q.fromCurrency}</b>\nعملة الاستلام: <b>${q.toCurrency}</b>\nسعر الصرف بعد هامش الصرافة: <b>${fmt(q.appliedRate, 8)}</b> ${q.toCurrency} لكل 1 ${q.fromCurrency}\nالمبلغ المتوقع استلامه قبل احتساب الأجور: <b>${fmt(roundCurrency(q.receiveBeforeFee, q.toCurrency), shamCurrencyDecimals(q.toCurrency))} ${q.toCurrency}</b>\n\nاختر طريقة دفع الأجور (الأجور ${fmt(q.feePer100Usd, 4)}$ لكل 100$):`,
      shamFeeModeKeyboard(lang));
    return;
  }

  if (data === "sham_back_invoice") {
    const st = await getState(env, id);
    if (!st || st.state !== "sham_tx_id" || !st.data?.quote || !st.data?.breakdown) {
      await edit(env, chat, messageId, "⚠️ انتهت بيانات الفاتورة. ابدأ طلباً جديداً.", actionBar(lang, { back: "home", retry: "sham_exchange", cancel: false, includeHome: true }));
      return;
    }
    const { quote, breakdown, expected } = st.data;
    await setState(env, id, "sham_confirm", { quote, breakdown, expected });
    await edit(env, chat, messageId, shamInvoiceText(quote, breakdown, expected, lang), shamInvoiceKeyboard(lang));
    return;
  }

  if (data === "sham_confirm_yes") {
    const st = await getState(env, id);
    if (!st || st.state !== "sham_confirm" || !st.data?.quote) {
      await edit(env, chat, messageId, lang === "en" ? "⚠️ Invoice expired. Please start a new request." : "⚠️ انتهت الفاتورة. ابدأ طلباً جديداً.", actionBar(lang, { back: "sham_exchange", retry: "sham_exchange", cancel: false, includeHome: true }));
      return;
    }
    const { quote, breakdown, expected } = st.data;
    if (!quote || !breakdown) {
      await edit(env, chat, messageId, lang === "en" ? "⚠️ Invoice data is incomplete. Please start a new request." : "⚠️ بيانات الفاتورة غير مكتملة. ابدأ طلباً جديداً.", actionBar(lang, { back: "home", retry: "sham_exchange", cancel: false, includeHome: true }));
      return;
    }
    const shamLink = String(await setting(env, "sham_cash_link", "") || "").trim();
    if (!shamLink) {
      await edit(env, chat, messageId, lang === "en" ? "⚠️ The administrator has not configured a Sham Cash account yet. Your request was not confirmed. Contact the administrator or try again later." : "⚠️ لم تضبط الإدارة حساب شام كاش بعد. لم يتم تأكيد الطلب. تواصل مع الإدارة أو حاول لاحقاً.", actionBar(lang, { back: "home", cancel: true, includeHome: false }));
      return;
    }
    const confirmedQuote = { ...quote, confirmedAt: now() };
    const confirmedData = { ...st.data, quote: confirmedQuote };
    await setState(env, id, "sham_tx_id", confirmedData);
    const payAmount = breakdown.transferAmount;
    const payCurrency = quote.fromCurrency;
    const paymentText = lang === "en"
      ? `💳 <b>Sham Cash payment</b>\n━━━━━━━━━━━━━━━━━━\nAdministrator's Sham Cash account:\n<code>${esc(shamLink)}</code>\n\nAmount to transfer: <b>${fmt(payAmount, shamCurrencyDecimals(payCurrency))} ${payCurrency}</b>\nFee method: <b>${quote.feeMode === "separate" ? "Pay fees separately" : "Deduct fees from the sent amount"}</b>\n\nTransfer the exact amount above to the administrator's account, then send the transaction ID here. Do not send the ID before completing the transfer. The administrator will review the transaction manually before approving the request.`
      : `💳 <b>خطوة الدفع عبر شام كاش</b>\n━━━━━━━━━━━━━━━━━━\nحساب شام كاش للإدارة:\n<code>${esc(shamLink)}</code>\n\nالمبلغ المطلوب تحويله: <b>${fmt(payAmount, shamCurrencyDecimals(payCurrency))} ${payCurrency}</b>\nطريقة الأجور: <b>${quote.feeMode === "separate" ? "دفع الأجور منفصلة" : "خصم الأجور من مبلغ الإرسال"}</b>\n\nحوّل المبلغ الموضح أعلاه إلى حساب الإدارة، ثم أرسل رقم عملية التحويل هنا. لا ترسل رقم العملية قبل إتمام التحويل. ستراجع الإدارة العملية يدوياً قبل اعتماد الطلب.`;
    await edit(env, chat, messageId, paymentText, { inline_keyboard: [[{ text: lang === "en" ? "⬅️ Back to invoice" : "⬅️ رجوع إلى الفاتورة", callback_data: "sham_back_invoice" }], ...actionBar(lang, { back: "home", cancel: true, includeHome: false }).inline_keyboard] });
    return;
  }

  if (data === "make_bot") {
    const devText = await setting(env, "bot_dev_contact", "لطلب صناعة بوت خاص تواصل مع الإدارة: @DCo_Sy");
    await edit(
      env,
      chat,
      messageId,
      lang === "en"
        ? `🤖 <b>Order Custom Bot</b>\n━━━━━━━━━━━━━━━━━━\n${esc(devText)}`
        : `🤖 <b>طلب صناعة بوت خاص</b>\n━━━━━━━━━━━━━━━━━━\n${esc(devText)}`,
      actionBar(lang, { back: "hub_bots", cancel: false, includeHome: true })
    );
    return;
  }

  if (data === "my_bots") {
    const view = await myBotsView(env, lang);
    await edit(env, chat, messageId, view.text, view.keyboard);
    return;
  }

  if (data === "support_bot") {
    const supBotText = await setting(env, "support_bot_text", "💝 لدعم استمرار وتطوير البوت تواصل مع الإدارة: @DCo_Sy");
    await edit(
      env,
      chat,
      messageId,
      lang === "en"
        ? `💝 <b>Support Bot</b>\n━━━━━━━━━━━━━━━━━━\n${esc(supBotText)}`
        : `💝 <b>دعم البوت</b>\n━━━━━━━━━━━━━━━━━━\n${esc(supBotText)}`,
      actionBar(lang, { back: "hub_help", cancel: false, includeHome: true })
    );
    return;
  }

  if (data === "faq") {
    await edit(env, chat, messageId, await faqText(env, lang), actionBar(lang, { back: "hub_help", cancel: false, includeHome: true }));
    return;
  }

  if (data === "contact") {
    await edit(env, chat, messageId, await contactText(env), actionBar(lang, { back: "hub_help", cancel: false, includeHome: true }));
    return;
  }

  if (data === "support") {
    await setState(env, id, "support_message");
    await edit(env, chat, messageId, lang === "en" ? "💬 <b>Support</b>\nWrite your message and we will forward it to admin." : "💬 <b>الدعم الفني</b>\nاكتب رسالتك وسنقوم بإرسالها إلى الإدارة.", actionBar(lang, { back: "hub_help", cancel: true, includeHome: true }));
    return;
  }

  if (data === "language") {
    const bar = actionBar(lang, { back: "hub_settings", cancel: false, includeHome: true });
    await edit(env, chat, messageId, "اختر اللغة / Choose language:", {
      inline_keyboard: [
        [
          { text: "العربية 🇸🇾", callback_data: "lang_ar" },
          { text: "English 🇬🇧", callback_data: "lang_en" }
        ],
        ...bar.inline_keyboard
      ]
    });
    return;
  }

  if (data === "lang_ar" || data === "lang_en") {
    const l = data === "lang_en" ? "en" : "ar";
    await database(env).prepare("UPDATE users SET language=? WHERE telegram_id=?").bind(l, String(id)).run();
    await showHome(env, chat, l, messageId);
    return;
  }

  if (data === "share") {
    const link = await botLink(env);
    const shareText = lang === "en" ? "Track exchange and gold rates in Syria via Syria Cash" : "تابع أسعار العملات والذهب في سوريا عبر Syria Cash";
    const whatsAppLink = await createWhatsAppShareLink(env, publicOrigin, `${shareText}\n\n${link}`);
    const bar = actionBar(lang, { back: "hub_settings", cancel: false, includeHome: true });
    await edit(env, chat, messageId, lang === "en" ? "📤 <b>Share Syria Cash</b>" : "📤 <b>شارك Syria Cash</b>", {
      inline_keyboard: [
        [{
          text: lang === "en" ? "📤 Share Bot on Telegram" : "📤 مشاركة البوت على تيليجرام",
          url: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(shareText)}`
        }],
        [{
          text: lang === "en" ? "🟢 Share Bot on WhatsApp" : "🟢 مشاركة البوت على واتساب",
          url: whatsAppLink
        }],
        ...bar.inline_keyboard
      ]
    });
    return;
  }

  if (data.startsWith("adm_") && !admin) {
    await send(env, chat, "⛔ غير مصرح لك باستخدام لوحة الإدارة.");
    return;
  }



  if(data==="adm_points_redemption_config"){
    if(!admin)return;
    const rate=String(await setting(env,"points_per_currency_unit","0")),minimum=String(await setting(env,"points_min_redemption","0")),maximum=String(await setting(env,"points_max_redemption","0"));
    const d={kind:"redemption",step:"rate",rate:Number(rate),minimum:Number(minimum),maximum:Number(maximum),baseline:{rate,minimum,maximum}};
    await setState(env,id,"admin_points_config_wizard",d);const view=await adminPointsConfigWizardView(env,d);await edit(env,chat,messageId,view.text,view.keyboard);return;
  }
  if(data==="adm_points_redemption_toggle"){
    if(!admin)return;
    const current=(await setting(env,"points_redemption_enabled","0"))==="1";
    const next=current?"0":"1";
    const snapshot={
      rate:String(await setting(env,"points_per_currency_unit","0")),
      minimum:String(await setting(env,"points_min_redemption","0")),
      maximum:String(await setting(env,"points_max_redemption","0"))
    };
    if(next==="1"){
      const rate=Number(snapshot.rate),minimum=Number(snapshot.minimum),maximum=Number(snapshot.maximum);
      if(!Number.isSafeInteger(rate)||rate<=0||!Number.isSafeInteger(minimum)||minimum<=0||
         !Number.isSafeInteger(maximum)||maximum<0||(maximum>0&&maximum<minimum)){
        await edit(env,chat,messageId,"⚠️ لا يمكن تفعيل الاستبدال قبل ضبط سعر التحويل والحد الأدنى والحد الأعلى بشكل صحيح.",await adminPointsView(env));
        return;
      }
    }
    const token=crypto.randomUUID().replace(/-/g,"");
    await setState(env,id,"admin_points_service_toggle_review",{token,service:"redemption",current,next,snapshot});
    await edit(env,chat,messageId,
      "⚠️ <b>مراجعة تغيير خدمة استبدال النقاط</b>\n━━━━━━━━━━━━━━━━━━\nالحالة الحالية: <b>"+(current?"مفعّلة":"متوقفة")+
      "</b>\nالحالة بعد التأكيد: <b>"+(next==="1"?"مفعّلة":"متوقفة")+"</b>\n"+
      (next==="1"?"سيتم إتاحة طلبات استبدال النقاط وفق سعر التحويل والحدود الحالية.":"سيتوقف استقبال طلبات الاستبدال الجديدة، ولن تتأثر الطلبات السابقة.")+
      "\n\nلن يتغير الإعداد قبل التأكيد النهائي.",
      {inline_keyboard:[[ {text:"✅ تأكيد التغيير",callback_data:"adm_pts_service_confirm_"+token} ],
        [ {text:"❌ إلغاء",callback_data:"adm_pts_service_cancel_"+token} ]]});
    return;
  }

  if(data.startsWith("adm_pts_service_cancel_")){
    if(!admin)return;
    const token=data.slice("adm_pts_service_cancel_".length),st=await getState(env,id);
    if(!st||st.state!=="admin_points_service_toggle_review"||st.data?.token!==token)return;
    await clearState(env,id);
    const view=await adminPointsView(env);
    await edit(env,chat,messageId,"تم إلغاء تغيير الخدمة دون حفظ أي إعداد.\n\n"+view.text,view.keyboard);
    return;
  }

  if(data.startsWith("adm_pts_service_confirm_")){
    if(!admin)return;
    const token=data.slice("adm_pts_service_confirm_".length),st=await getState(env,id);
    if(!st||st.state!=="admin_points_service_toggle_review"||st.data?.token!==token||
       !["topup","redemption"].includes(st.data?.service)){
      await edit(env,chat,messageId,"⚠️ انتهت صلاحية التأكيد أو أن الزر قديم. افتح إدارة النقاط وابدأ من جديد.",
        {inline_keyboard:[[ {text:"⬅️ إدارة النقاط",callback_data:"adm_points_home"} ]]});
      return;
    }
    const service=st.data.service;
    const settingKey=service==="topup"?"points_topup_enabled":"points_redemption_enabled";
    const current=(await setting(env,settingKey,"0"))==="1";
    const next=String(st.data.next);
    if(current!==Boolean(st.data.current)||!["0","1"].includes(next)||next===(current?"1":"0")){
      await clearState(env,id);
      await edit(env,chat,messageId,"⚠️ تغيرت حالة الخدمة منذ بدء المراجعة. لم يتم تطبيق التغيير.",
        {inline_keyboard:[[ {text:"⬅️ إدارة النقاط",callback_data:"adm_points_home"} ]]});
      return;
    }
    if(next==="1"){
      let latest={};
      if(service==="topup"){
        latest={
          rate:String(await setting(env,"points_topup_rate_points_per_1000","0")),
          minimum:String(await setting(env,"points_min_topup_amount","0")),
          shamLink:String(await setting(env,"sham_cash_link","")||"").trim()
        };
        if(latest.rate!==st.data.snapshot?.rate||latest.minimum!==st.data.snapshot?.minimum||
           latest.shamLink!==st.data.snapshot?.shamLink||
           !Number.isSafeInteger(Number(latest.rate))||Number(latest.rate)<=0||
           !Number.isSafeInteger(Number(latest.minimum))||Number(latest.minimum)<=0||!latest.shamLink){
          await clearState(env,id);
          await edit(env,chat,messageId,"⚠️ تغيرت إعدادات شحن النقاط أو لم تعد مكتملة. لم يتم التفعيل؛ راجع الإعدادات وابدأ من جديد.",
            {inline_keyboard:[[ {text:"⚙️ إعدادات شحن النقاط",callback_data:"adm_points_topup_config"} ]]});
          return;
        }
      }else{
        latest={
          rate:String(await setting(env,"points_per_currency_unit","0")),
          minimum:String(await setting(env,"points_min_redemption","0")),
          maximum:String(await setting(env,"points_max_redemption","0"))
        };
        const rate=Number(latest.rate),minimum=Number(latest.minimum),maximum=Number(latest.maximum);
        if(latest.rate!==st.data.snapshot?.rate||latest.minimum!==st.data.snapshot?.minimum||
           latest.maximum!==st.data.snapshot?.maximum||!Number.isSafeInteger(rate)||rate<=0||
           !Number.isSafeInteger(minimum)||minimum<=0||!Number.isSafeInteger(maximum)||maximum<0||
           (maximum>0&&maximum<minimum)){
          await clearState(env,id);
          await edit(env,chat,messageId,"⚠️ تغيرت إعدادات الاستبدال أو لم تعد مكتملة. لم يتم التفعيل؛ راجع الإعدادات وابدأ من جديد.",
            {inline_keyboard:[[ {text:"⚙️ إعدادات استبدال النقاط",callback_data:"adm_points_redemption_config"} ]]});
          return;
        }
      }
    }
    await putSetting(env,settingKey,next);
    await clearState(env,id);
    await log(env,service==="topup"?"points_topup_toggle":"points_redemption_toggle","enabled="+next+";admin="+id);
    const view=await adminPointsView(env);
    const label=service==="topup"?"شحن النقاط":"استبدال النقاط";
    await edit(env,chat,messageId,(next==="1"?"🟢 تم تفعيل ":"🔴 تم إيقاف ")+label+".\n\n"+view.text,view.keyboard);
    return;
  }
  if(data==="adm_points_redemptions"){
    if(!admin)return;await clearState(env,id);const view=await pointsRedemptionsAdminView(env);await edit(env,chat,messageId,view.text,view.keyboard);return;
  }
  if(data==="adm_payout_methods"){if(!admin)return;await clearState(env,id);const v=await payoutMethodsAdminView(env);await edit(env,chat,messageId,v.text,v.keyboard);return;}
  if(data==="adm_payout_add"){if(!admin)return;await setState(env,id,"admin_payout_method_name",{});await edit(env,chat,messageId,"➕ <b>إضافة وسيلة استلام</b>\nأرسل اسم الوسيلة.",{inline_keyboard:[[{text:"❌ إلغاء",callback_data:"adm_payout_cancel"}]]});return;}
  if(data==="adm_payout_cancel"){if(!admin)return;await clearState(env,id);const v=await payoutMethodsAdminView(env);await edit(env,chat,messageId,"تم الإلغاء.\n"+v.text,v.keyboard);return;}
  const payoutEdit=data.match(/^adm_payout_edit_(\d+)$/);
  if(payoutEdit){if(!admin)return;const m=await database(env).prepare("SELECT id,display_name,instructions FROM payout_methods WHERE id=?").bind(Number(payoutEdit[1])).first();if(!m){const v=await payoutMethodsAdminView(env);await edit(env,chat,messageId,"⚠️ الوسيلة غير موجودة.\n"+v.text,v.keyboard);return;}await setState(env,id,"admin_payout_method_name",{method_id:Number(m.id)});await edit(env,chat,messageId,"✏️ <b>تعديل وسيلة الاستلام</b>\nالاسم الحالي: <b>"+esc(m.display_name)+"</b>\nأرسل الاسم الجديد، أو أرسل الاسم نفسه للإبقاء عليه.",{inline_keyboard:[[{text:"❌ إلغاء",callback_data:"adm_payout_cancel"}]]});return;}
  const payoutDelete=data.match(/^adm_payout_delete_(\d+)$/);
  if(payoutDelete){if(!admin)return;const methodId=Number(payoutDelete[1]),m=await database(env).prepare("SELECT id,display_name FROM payout_methods WHERE id=?").bind(methodId).first();if(!m){const v=await payoutMethodsAdminView(env);await edit(env,chat,messageId,"⚠️ الوسيلة غير موجودة.\n"+v.text,v.keyboard);return;}await setState(env,id,"admin_payout_method_delete_review",{method_id:methodId,display_name:m.display_name});await edit(env,chat,messageId,"⚠️ <b>تأكيد حذف وسيلة الاستلام</b>\nهل تريد حذف <b>"+esc(m.display_name)+"</b> نهائياً من قائمة الوسائل؟\nلن تتأثر الطلبات السابقة لأن بيانات الوسيلة محفوظة داخل الطلب.",{inline_keyboard:[[{text:"🗑 نعم، احذف الوسيلة",callback_data:"adm_payout_delete_confirm"}],[{text:"❌ إلغاء",callback_data:"adm_payout_cancel"}]]});return;}
  if(data==="adm_payout_delete_confirm"){if(!admin)return;const st=await getState(env,id),methodId=Number(st?.data?.method_id);if(!st||st.state!=="admin_payout_method_delete_review"||!Number.isSafeInteger(methodId)||methodId<=0){await clearState(env,id);const v=await payoutMethodsAdminView(env);await edit(env,chat,messageId,"⚠️ انتهت صلاحية عملية الحذف.\n"+v.text,v.keyboard);return;}const m=await database(env).prepare("SELECT display_name FROM payout_methods WHERE id=?").bind(methodId).first();if(!m){await clearState(env,id);const v=await payoutMethodsAdminView(env);await edit(env,chat,messageId,"⚠️ الوسيلة محذوفة مسبقاً.\n"+v.text,v.keyboard);return;}await database(env).prepare("DELETE FROM payout_methods WHERE id=?").bind(methodId).run();await clearState(env,id);await log(env,"payout_method_deleted","id="+methodId+";admin="+id);const v=await payoutMethodsAdminView(env);await edit(env,chat,messageId,"🗑 تم حذف الوسيلة: <b>"+esc(m.display_name)+"</b>.\n"+v.text,v.keyboard);return;}
  if(data==="adm_payout_method_edit_confirm"){if(!admin)return;const st=await getState(env,id),d=st?.data||{},methodId=Number(d.method_id);if(!st||st.state!=="admin_payout_method_edit_review"||!Number.isSafeInteger(methodId)||methodId<=0){await clearState(env,id);const v=await payoutMethodsAdminView(env);await edit(env,chat,messageId,"⚠️ انتهت صلاحية التعديل.\n"+v.text,v.keyboard);return;}const result=await database(env).prepare("UPDATE payout_methods SET display_name=?,instructions=?,updated_at=? WHERE id=?").bind(String(d.name||""),String(d.instructions||""),now(),methodId).run();if(Number(result?.meta?.changes||0)!==1){await clearState(env,id);const v=await payoutMethodsAdminView(env);await edit(env,chat,messageId,"⚠️ لم يتم العثور على الوسيلة لتحديثها.\n"+v.text,v.keyboard);return;}await clearState(env,id);await log(env,"payout_method_updated","id="+methodId+";admin="+id);const v=await payoutMethodsAdminView(env);await edit(env,chat,messageId,"✅ تم تعديل وسيلة الاستلام بنجاح.\n"+v.text,v.keyboard);return;}
  const pmt=data.match(/^adm_payout_toggle_(\d+)$/);
  if(pmt){if(!admin)return;const m=await database(env).prepare("SELECT id,display_name,is_enabled FROM payout_methods WHERE id=?").bind(Number(pmt[1])).first();if(!m)return;const next=Number(m.is_enabled)?0:1;await database(env).prepare("UPDATE payout_methods SET is_enabled=?,updated_at=? WHERE id=?").bind(next,now(),m.id).run();await log(env,"payout_method_toggle","id="+m.id+";enabled="+next+";admin="+id);const v=await payoutMethodsAdminView(env);await edit(env,chat,messageId,(next?"🟢 تم التفعيل: ":"🔴 تم التعطيل: ")+esc(m.display_name)+"\n"+v.text,v.keyboard);return;}
  if(data==="adm_payout_method_confirm"){if(!admin)return;const st=await getState(env,id),d=st?.data||{};if(!st||st.state!=="admin_payout_method_review"){await clearState(env,id);return;}const key="custom_"+crypto.randomUUID().replace(/-/g,"").slice(0,20);await database(env).prepare("INSERT INTO payout_methods(method_key,display_name,instructions,is_enabled,sort_order,created_by) VALUES(?,?,?,?,?,?)").bind(key,d.name,d.instructions||"",1,100,String(id)).run();await clearState(env,id);await log(env,"payout_method_created","key="+key+";admin="+id);const v=await payoutMethodsAdminView(env);await edit(env,chat,messageId,"✅ تمت إضافة الوسيلة.\n"+v.text,v.keyboard);return;}
  const redemptionOpen=data.match(/^adm_ptr_(?:open|ok|no|paid)_(\d+)$/);
  if(redemptionOpen){
    if(!admin)return;
    const requestId=Number(redemptionOpen[1]);
    const row=await database(env).prepare("SELECT id,telegram_id,points_amount,payout_amount,payout_currency,sham_cash_details,payout_method_name_snapshot,payout_details_snapshot,fee_amount_minor,status,created_at FROM points_redemptions WHERE id=? AND status IN ('pending','approved')").bind(requestId).first();
    if(!row){const list=await pointsRedemptionsAdminView(env);await edit(env,chat,messageId,"⚠️ الطلب غير موجود أو تمت معالجته.\n\n"+list.text,list.keyboard);return;}
    await setState(env,id,"admin_points_redemption_review",{request_id:requestId,step:"detail"});
    const options=row.status==="pending"?[[{text:"✅ اعتماد للدفع",callback_data:"adm_ptr_choose_approve_"+requestId},{text:"❌ رفض وإعادة النقاط",callback_data:"adm_ptr_choose_reject_"+requestId}]]:[[ {text:"💸 تسجيل الدفع",callback_data:"adm_ptr_choose_paid_"+requestId},{text:"↩️ رفض وإعادة النقاط",callback_data:"adm_ptr_choose_reject_"+requestId} ]];
    options.push([{text:"⬅️ رجوع للقائمة",callback_data:"adm_ptr_cancel"}]);
    await edit(env,chat,messageId,"📄 <b>تفاصيل طلب الاستبدال #"+row.id+"</b>\n━━━━━━━━━━━━━━━━━━\nالمستخدم: <code>"+esc(row.telegram_id)+"</code>\nوسيلة الاستلام: <b>"+esc(row.payout_method_name_snapshot||"شام كاش")+"</b>\nالنقاط المحجوزة: <b>"+fmt(row.points_amount)+"</b>\nمبلغ التحويل: <b>"+fmt(row.payout_amount)+" "+esc(row.payout_currency)+"</b>\nبيانات الاستلام: <code>"+esc(row.payout_details_snapshot||row.sham_cash_details)+"</code>\nالرسوم: <b>"+fmt(row.fee_amount_minor||0)+"</b>\nالحالة: <b>"+(row.status==="approved"?"معتمد — بانتظار الدفع":"بانتظار المراجعة")+"</b>\nتاريخ الطلب: "+esc(row.created_at||"")+"\n\nاختر الإجراء المطلوب:",{inline_keyboard:options});return;
  }
  const redemptionChoose=data.match(/^adm_ptr_choose_(approve|reject|paid)_(\d+)$/);
  if(redemptionChoose){
    if(!admin)return;
    const requestId=Number(redemptionChoose[2]),decision=redemptionChoose[1],st=await getState(env,id);
    if(!st||st.state!=="admin_points_redemption_review"||st.data?.step!=="detail"||Number(st.data?.request_id)!==requestId){
      await clearState(env,id);const list=await pointsRedemptionsAdminView(env);await edit(env,chat,messageId,"⚠️ انتهت صلاحية هذه المراجعة. افتح الطلب من جديد.\n\n"+list.text,list.keyboard);return;
    }
    if(decision==="paid"){
      const fresh=await pointsRedemptionReviewView(env,requestId,"paid","");
      if(!fresh.ok){await clearState(env,id);const list=await pointsRedemptionsAdminView(env);await edit(env,chat,messageId,"⚠️ "+esc(fresh.error)+"\n\n"+list.text,list.keyboard);return;}
      await setState(env,id,"admin_points_redemption_review",{request_id:requestId,decision,step:"reference"});
      await edit(env,chat,messageId,"💸 <b>مرجع التحويل لطلب #"+requestId+"</b>\nبعد تنفيذ التحويل فعلياً عبر شام كاش، أرسل مرجع العملية فقط. لن يتم تسجيل الدفع قبل شاشة المراجعة والتأكيد النهائي.",{inline_keyboard:[[ {text:"⬅️ رجوع للتفاصيل",callback_data:"adm_ptr_back"} ],[ {text:"❌ إلغاء",callback_data:"adm_ptr_cancel"} ]]});return;
    }
    const view=await pointsRedemptionReviewView(env,requestId,decision);
    if(!view.ok){await clearState(env,id);const list=await pointsRedemptionsAdminView(env);await edit(env,chat,messageId,"⚠️ "+esc(view.error)+"\n\n"+list.text,list.keyboard);return;}
    await setState(env,id,"admin_points_redemption_review",{request_id:requestId,decision,step:"confirm"});
    await edit(env,chat,messageId,view.text,view.keyboard);return;
  }
  if(data==="adm_ptr_back"){
    if(!admin)return;
    const st=await getState(env,id),d=st?.data||{};
    if(!st||st.state!=="admin_points_redemption_review"){const list=await pointsRedemptionsAdminView(env);await edit(env,chat,messageId,list.text,list.keyboard);return;}
    if(d.decision==="paid"&&d.step==="confirm"){
      await setState(env,id,"admin_points_redemption_review",{request_id:Number(d.request_id),decision:"paid",step:"reference"});
      await edit(env,chat,messageId,"💸 <b>مرجع التحويل لطلب #"+d.request_id+"</b>\nأرسل مرجع التحويل الذي نفذته فعلياً.",{inline_keyboard:[[ {text:"⬅️ رجوع للتفاصيل",callback_data:"adm_ptr_back"} ],[ {text:"❌ إلغاء",callback_data:"adm_ptr_cancel"} ]]});return;
    }
    const requestId=Number(d.request_id),row=await database(env).prepare("SELECT id,telegram_id,points_amount,payout_amount,payout_currency,sham_cash_details,payout_method_name_snapshot,payout_details_snapshot,fee_amount_minor,status,created_at FROM points_redemptions WHERE id=? AND status IN ('pending','approved')").bind(requestId).first();
    if(!row){await clearState(env,id);const list=await pointsRedemptionsAdminView(env);await edit(env,chat,messageId,"⚠️ الطلب تغيرت حالته.\n\n"+list.text,list.keyboard);return;}
    await setState(env,id,"admin_points_redemption_review",{request_id:requestId,step:"detail"});
    const options=row.status==="pending"?[[{text:"✅ اعتماد للدفع",callback_data:"adm_ptr_choose_approve_"+requestId},{text:"❌ رفض وإعادة النقاط",callback_data:"adm_ptr_choose_reject_"+requestId}]]:[[ {text:"💸 تسجيل الدفع",callback_data:"adm_ptr_choose_paid_"+requestId},{text:"↩️ رفض وإعادة النقاط",callback_data:"adm_ptr_choose_reject_"+requestId} ]];
    options.push([{text:"⬅️ رجوع للقائمة",callback_data:"adm_ptr_cancel"}]);
    await edit(env,chat,messageId,"📄 <b>تفاصيل طلب الاستبدال #"+row.id+"</b>\n━━━━━━━━━━━━━━━━━━\nالمستخدم: <code>"+esc(row.telegram_id)+"</code>\nوسيلة الاستلام: <b>"+esc(row.payout_method_name_snapshot||"شام كاش")+"</b>\nالنقاط المحجوزة: <b>"+fmt(row.points_amount)+"</b>\nمبلغ التحويل: <b>"+fmt(row.payout_amount)+" "+esc(row.payout_currency)+"</b>\nبيانات الاستلام: <code>"+esc(row.payout_details_snapshot||row.sham_cash_details)+"</code>\nالرسوم: <b>"+fmt(row.fee_amount_minor||0)+"</b>\nالحالة: <b>"+(row.status==="approved"?"معتمد — بانتظار الدفع":"بانتظار المراجعة")+"</b>\nتاريخ الطلب: "+esc(row.created_at||"")+"\n\nاختر الإجراء المطلوب:",{inline_keyboard:options});return;
  }
  if(data==="adm_ptr_confirm"){
    if(!admin)return;
    const st=await getState(env,id),d=st?.data||{};
    if(!st||st.state!=="admin_points_redemption_review"||d.step!=="confirm"||!["approve","reject","paid"].includes(d.decision)){
      await clearState(env,id);const list=await pointsRedemptionsAdminView(env);await edit(env,chat,messageId,"⚠️ لا توجد مراجعة صالحة للتأكيد.\n\n"+list.text,list.keyboard);return;
    }
    const fresh=await pointsRedemptionReviewView(env,Number(d.request_id),d.decision,d.payout_reference||"");
    if(!fresh.ok){await clearState(env,id);const list=await pointsRedemptionsAdminView(env);await edit(env,chat,messageId,"⚠️ "+esc(fresh.error)+"\n\n"+list.text,list.keyboard);return;}
    const res=await reviewPointsRedemption(env,id,Number(d.request_id),d.decision,d.payout_reference||"");
    await clearState(env,id);const list=await pointsRedemptionsAdminView(env);
    await edit(env,chat,messageId,(res.ok?(res.status==="approved"?"✅ تم اعتماد الطلب وهو بانتظار تنفيذ التحويل.":res.status==="paid"?"🎉 تم تسجيل الدفع بنجاح وإشعار العميل.":"❌ تم رفض الطلب وإعادة النقاط كاملة."):"⚠️ "+esc(res.error))+"\n\n"+list.text,list.keyboard);return;
  }
  if(data==="adm_ptr_cancel"){
    if(!admin)return;
    await clearState(env,id);const list=await pointsRedemptionsAdminView(env);await edit(env,chat,messageId,"تم إلغاء المراجعة دون تغيير الطلب.\n\n"+list.text,list.keyboard);return;
  }

  if (data === "adm_points_topup_config") {
    if (!admin) return;
    const rate=String(await setting(env,"points_topup_rate_points_per_1000","0")),minimum=String(await setting(env,"points_min_topup_amount","0"));
    const d={kind:"topup",step:"rate",rate:Number(rate),minimum:Number(minimum),baseline:{rate,minimum}};
    await setState(env,id,"admin_points_config_wizard",d);const view=await adminPointsConfigWizardView(env,d);await edit(env,chat,messageId,view.text,view.keyboard);return;
  }
  if(data==="adm_pcfg_keep"){
    if(!admin)return;const st=await getState(env,id),d=st?.state==="admin_points_config_wizard"?st.data:null;
    if(!d||!["topup","redemption"].includes(d.kind)){await clearState(env,id);const view=await adminPointsView(env);await edit(env,chat,messageId,"⚠️ انتهت جلسة الإعدادات.\n\n"+view.text,view.keyboard);return;}
    if(d.step==="rate")d.step="minimum";else if(d.kind==="topup"&&d.step==="minimum")d.step="review";else if(d.kind==="redemption"&&d.step==="minimum")d.step="maximum";else if(d.kind==="redemption"&&d.step==="maximum"){if(Number(d.maximum)>0&&Number(d.maximum)<Number(d.minimum)){await send(env,chat,"⚠️ الحد الأعلى المحفوظ أقل من الحد الأدنى الجديد. أدخل حداً أعلى صالحاً أو 0 بلا سقف.");return;}d.step="review";}else return;
    await setState(env,id,"admin_points_config_wizard",d);const view=await adminPointsConfigWizardView(env,d);await edit(env,chat,messageId,view.text,view.keyboard);return;
  }
  if(data==="adm_pcfg_back"){
    if(!admin)return;const st=await getState(env,id),d=st?.state==="admin_points_config_wizard"?st.data:null;
    if(!d||!["topup","redemption"].includes(d.kind)){await clearState(env,id);const view=await adminPointsView(env);await edit(env,chat,messageId,"⚠️ انتهت جلسة الإعدادات.\n\n"+view.text,view.keyboard);return;}
    if(d.step==="review")d.step=d.kind==="topup"?"minimum":"maximum";else if(d.step==="maximum")d.step="minimum";else if(d.step==="minimum")d.step="rate";else return;
    await setState(env,id,"admin_points_config_wizard",d);const view=await adminPointsConfigWizardView(env,d);await edit(env,chat,messageId,view.text,view.keyboard);return;
  }
  if(data==="adm_pcfg_cancel"){
    if(!admin)return;await clearState(env,id);const view=await adminPointsView(env);await edit(env,chat,messageId,"تم إلغاء الإعدادات دون حفظ أي تغيير.\n\n"+view.text,view.keyboard);return;
  }
  if(data==="adm_pcfg_confirm"){
    if(!admin)return;const st=await getState(env,id),d=st?.state==="admin_points_config_wizard"?st.data:null;
    const valid=d&&d.step==="review"&&(d.kind==="topup"?Number.isSafeInteger(Number(d.rate))&&Number(d.rate)>=1&&Number(d.rate)<=100000000&&Number.isSafeInteger(Number(d.minimum))&&Number(d.minimum)>=1&&Number(d.minimum)<=1000000000000:d.kind==="redemption"&&Number.isSafeInteger(Number(d.rate))&&Number(d.rate)>=1&&Number(d.rate)<=100000000&&Number.isSafeInteger(Number(d.minimum))&&Number(d.minimum)>=1&&Number(d.minimum)<=1000000000000&&Number.isSafeInteger(Number(d.maximum))&&Number(d.maximum)>=0&&Number(d.maximum)<=1000000000000&&(Number(d.maximum)===0||Number(d.maximum)>=Number(d.minimum)));
    if(!valid){await clearState(env,id);const view=await adminPointsView(env);await edit(env,chat,messageId,"⚠️ بيانات المعالج غير مكتملة أو غير صالحة؛ لم يتم الحفظ.\n\n"+view.text,view.keyboard);return;}
    const baseline=d.baseline||{};
    const latest=d.kind==="topup"?{
      rate:String(await setting(env,"points_topup_rate_points_per_1000","0")),
      minimum:String(await setting(env,"points_min_topup_amount","0"))
    }:{
      rate:String(await setting(env,"points_per_currency_unit","0")),
      minimum:String(await setting(env,"points_min_redemption","0")),
      maximum:String(await setting(env,"points_max_redemption","0"))
    };
    const unchanged=d.kind==="topup"
      ?latest.rate===baseline.rate&&latest.minimum===baseline.minimum
      :latest.rate===baseline.rate&&latest.minimum===baseline.minimum&&latest.maximum===baseline.maximum;
    if(!unchanged){
      await clearState(env,id);const view=await adminPointsView(env);
      await edit(env,chat,messageId,"⚠️ تغيرت إعدادات النقاط منذ بدء المعالج بواسطة عملية أخرى. لم يتم حفظ القيم؛ افتح الإعدادات مجدداً وراجع القيم الحالية.\n\n"+view.text,view.keyboard);return;
    }
    const stamp=now();
    const writes=d.kind==="topup"?[
      database(env).prepare("INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").bind("points_topup_rate_points_per_1000",String(d.rate),stamp),
      database(env).prepare("INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").bind("points_min_topup_amount",String(d.minimum),stamp)
    ]:[
      database(env).prepare("INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").bind("points_per_currency_unit",String(d.rate),stamp),
      database(env).prepare("INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").bind("points_min_redemption",String(d.minimum),stamp),
      database(env).prepare("INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").bind("points_max_redemption",String(d.maximum),stamp)
    ];
    await database(env).batch(writes);
    SETTINGS_CACHE.clear();
    await log(env,d.kind==="topup"?"points_topup_config":"points_redemption_config",d.kind==="topup"?"rate_points_per_1000="+d.rate+";minimum_syp="+d.minimum+";admin="+id:"points_per_syp="+d.rate+";minimum_points="+d.minimum+";maximum_points="+d.maximum+";admin="+id);
    await clearState(env,id);const view=await adminPointsView(env);
    const summary=d.kind==="topup"?"تم حفظ إعدادات الشحن.\nكل 1,000 ل.س = "+fmt(d.rate)+" نقطة\nالحد الأدنى = "+fmt(d.minimum)+" ل.س":"تم حفظ إعدادات الاستبدال.\nكل 1 ل.س = "+fmt(d.rate)+" نقطة\nالحد الأدنى = "+fmt(d.minimum)+" نقطة\nالحد الأعلى = "+(Number(d.maximum)>0?fmt(d.maximum):"غير محدد");
    await edit(env,chat,messageId,"✅ <b>"+summary+"</b>\n\n"+view.text,view.keyboard);return;
  }

  if (data === "adm_points_topup_toggle") {
    if (!admin) return;
    const current = (await setting(env, "points_topup_enabled", "0")) === "1";
    const next = current ? "0" : "1";
    const snapshot = {
      rate: String(await setting(env, "points_topup_rate_points_per_1000", "0")),
      minimum: String(await setting(env, "points_min_topup_amount", "0")),
      shamLink: String(await setting(env, "sham_cash_link", "") || "").trim()
    };
    if (next === "1" &&
        (!Number.isSafeInteger(Number(snapshot.rate)) || Number(snapshot.rate) <= 0 ||
         !Number.isSafeInteger(Number(snapshot.minimum)) || Number(snapshot.minimum) <= 0 || !snapshot.shamLink)) {
      await edit(env, chat, messageId,
        "⚠️ لا يمكن تفعيل شحن النقاط قبل ضبط معدل التحويل والحد الأدنى ورابط/حساب شام كاش.",
        await adminPointsView(env));
      return;
    }
    const token = crypto.randomUUID().replace(/-/g, "");
    await setState(env, id, "admin_points_service_toggle_review",
      { token, service: "topup", current, next, snapshot });
    await edit(env, chat, messageId,
      "⚠️ <b>مراجعة تغيير خدمة شحن النقاط</b>\n━━━━━━━━━━━━━━━━━━\nالحالة الحالية: <b>" +
      (current ? "مفعّلة" : "متوقفة") + "</b>\nالحالة بعد التأكيد: <b>" +
      (next === "1" ? "مفعّلة" : "متوقفة") + "</b>\n" +
      (next === "1" ? "سيتم إتاحة استقبال طلبات شحن النقاط وفق الإعدادات الحالية." :
        "سيتوقف استقبال طلبات الشحن الجديدة، ولن تُحذف الطلبات السابقة.") +
      "\n\nلن يتغير الإعداد قبل التأكيد النهائي.",
      { inline_keyboard: [[{ text: "✅ تأكيد التغيير", callback_data: "adm_pts_service_confirm_" + token }],
        [{ text: "❌ إلغاء", callback_data: "adm_pts_service_cancel_" + token }]] });
    return;
  }
  if (data === "adm_points_topups" || data === "adm_ptu_list") {
    if (!admin) return;
    await clearState(env,id);
    const view=await pointsTopupsAdminView(env);
    if(c.message?.photo){
      await tg(env,"editMessageReplyMarkup",{chat_id:chat,message_id:messageId,reply_markup:{inline_keyboard:[]}}).catch(()=>{});
      await send(env,chat,view.text,view.keyboard);
    } else {
      await edit(env,chat,messageId,view.text,view.keyboard);
    }
    return;
  }
  const topupView=data.match(/^adm_ptu_view_(\d+)$/);
  if(topupView){
    if(!admin)return;
    const view=await pointsTopupReviewView(env,Number(topupView[1]));
    if(!view.ok){await clearState(env,id);const list=await pointsTopupsAdminView(env);await edit(env,chat,messageId,"⚠️ "+esc(view.error)+"\n\n"+list.text,list.keyboard);return;}
    await setState(env,id,"admin_points_topup_review",{request_id:Number(topupView[1]),step:"detail"});
    if(c.message?.photo){
      await tg(env,"editMessageReplyMarkup",{chat_id:chat,message_id:messageId,reply_markup:{inline_keyboard:[]}}).catch(()=>{});
      await send(env,chat,view.text+(view.row.proof_file_id?"\n\n📎 ستظهر صورة إثبات الدفع في رسالة منفصلة.":"\n\n⚠️ لا توجد صورة إثبات مرفقة لهذا الطلب."),view.keyboard);
    }else{
      await edit(env,chat,messageId,view.text+(view.row.proof_file_id?"\n\n📎 ستظهر صورة إثبات الدفع في رسالة منفصلة.":"\n\n⚠️ لا توجد صورة إثبات مرفقة لهذا الطلب."),view.keyboard);
    }
    if(view.row.proof_file_id){
      await tg(env,"sendPhoto",{chat_id:chat,photo:view.row.proof_file_id,caption:"📎 إثبات الدفع لطلب #"+view.row.id,parse_mode:"HTML"}).catch(()=>{});
    }
    return;
  }
  const topupDecision=data.match(/^adm_ptu_decide_(ok|no)_(\d+)$/);
  if(topupDecision){
    if(!admin)return;
    const st=await getState(env,id),requestId=Number(topupDecision[2]);
    if(!st||st.state!=="admin_points_topup_review"||st.data?.step!=="detail"||Number(st.data?.request_id)!==requestId){
      const list=await pointsTopupsAdminView(env);await clearState(env,id);await edit(env,chat,messageId,"⚠️ انتهت صلاحية خطوة المراجعة. افتح الطلب مجدداً من القائمة.\n\n"+list.text,list.keyboard);return;
    }
    const view=await pointsTopupReviewView(env,requestId);
    if(!view.ok){await clearState(env,id);const list=await pointsTopupsAdminView(env);await edit(env,chat,messageId,"⚠️ "+esc(view.error)+"\n\n"+list.text,list.keyboard);return;}
    const decision=topupDecision[1]==="ok"?"approve":"reject";
    await setState(env,id,"admin_points_topup_review",{request_id:requestId,step:"confirm",decision});
    const action=decision==="approve"?"اعتماد الشحن وإضافة "+fmt(view.row.points_amount)+" نقطة إلى محفظة المستخدم":"رفض طلب الشحن دون إضافة نقاط";
    const keyboard={inline_keyboard:[
      [{text:decision==="approve"?"✅ تأكيد الاعتماد":"❌ تأكيد الرفض",callback_data:"adm_ptu_confirm"}],
      [{text:"⬅️ رجوع لتغيير القرار",callback_data:"adm_ptu_back_"+requestId}],
      [{text:"إلغاء المراجعة",callback_data:"adm_ptu_cancel"}]
    ]};
    const summary="⚠️ <b>تأكيد القرار — طلب #"+requestId+"</b>\n━━━━━━━━━━━━━━━━━━\n"+esc(action)+"\nالمستخدم: <code>"+esc(view.row.telegram_id)+"</code>\nالمبلغ: <b>"+fmt(view.row.payment_amount)+" ل.س</b>\nالنقاط: <b>"+fmt(view.row.points_amount)+"</b>\nرقم العملية: <code>"+esc(view.row.transaction_reference)+"</code>\n\nلن يُنفذ القرار إلا بعد الضغط على زر التأكيد.";
    if(c.message?.photo){await send(env,chat,summary,keyboard);}else{await edit(env,chat,messageId,summary,keyboard);}
    return;
  }
  const topupBack=data.match(/^adm_ptu_back_(\d+)$/);
  if(topupBack){
    if(!admin)return;
    const st=await getState(env,id),requestId=Number(topupBack[1]);
    if(!st||st.state!=="admin_points_topup_review"||Number(st.data?.request_id)!==requestId||st.data?.step!=="confirm"){
      await clearState(env,id);const list=await pointsTopupsAdminView(env);await edit(env,chat,messageId,"⚠️ انتهت صلاحية المراجعة.\n\n"+list.text,list.keyboard);return;
    }
    await setState(env,id,"admin_points_topup_review",{request_id:requestId,step:"detail"});
    const view=await pointsTopupReviewView(env,requestId);
    if(!view.ok){await clearState(env,id);const list=await pointsTopupsAdminView(env);await edit(env,chat,messageId,"⚠️ "+esc(view.error)+"\n\n"+list.text,list.keyboard);return;}
    await edit(env,chat,messageId,view.text,view.keyboard);return;
  }
  if(data==="adm_ptu_cancel"){
    if(!admin)return;
    const st=await getState(env,id);
    if(st?.state==="admin_points_topup_review")await clearState(env,id);
    const list=await pointsTopupsAdminView(env);await edit(env,chat,messageId,"تم إلغاء المراجعة دون تغيير الطلب.\n\n"+list.text,list.keyboard);return;
  }
  if(data==="adm_ptu_confirm"){
    if(!admin)return;
    const st=await getState(env,id);
    if(!st||st.state!=="admin_points_topup_review"||st.data?.step!=="confirm"||!["approve","reject"].includes(st.data?.decision)){
      await clearState(env,id);const list=await pointsTopupsAdminView(env);await edit(env,chat,messageId,"⚠️ لا توجد مراجعة صالحة للتأكيد.\n\n"+list.text,list.keyboard);return;
    }
    const requestId=Number(st.data.request_id),decision=st.data.decision;
    const fresh=await pointsTopupReviewView(env,requestId);
    if(!fresh.ok){await clearState(env,id);const list=await pointsTopupsAdminView(env);await edit(env,chat,messageId,"⚠️ "+esc(fresh.error)+"\n\n"+list.text,list.keyboard);return;}
    const res=await reviewPointsTopup(env,id,requestId,decision);
    await clearState(env,id);
    const list=await pointsTopupsAdminView(env);
    const resultText=(res.ok?(res.status==="approved"?"✅ تم اعتماد الشحن وإضافة النقاط.":"❌ تم رفض طلب الشحن."):"⚠️ "+esc(res.error))+"\n\n"+list.text;
    await edit(env,chat,messageId,resultText,list.keyboard);return;
  }
  if(data==="adm_points_promo"){
    if(!admin)return;await clearState(env,id);const view=await pointsPromoAdminView(env);await edit(env,chat,messageId,view.text,view.keyboard);return;
  }
    const adminToggleConfigs = {
    adm_points_promo_toggle: { key: "points_promo_enabled", fallback: "0", label: "خدمة الأكواد الترويجية", log: "points_promo_feature_toggle", promo: true },
    adm_fluct_toggle: { key: "fluct_alert_enabled", fallback: "1", label: "النشر التلقائي لتقلبات أسعار الصرف", log: "fluct_toggle" },
    adm_fsub_toggle: { key: "force_sub_enabled", fallback: "0", label: "الاشتراك الإجباري", log: "force_sub_toggle" },
    adm_maint_toggle: { key: "maintenance_mode", fallback: "0", label: "وضع الصيانة", log: "maintenance_toggle" },
    adm_ad_toggle: { key: "ad_enabled", fallback: "0", label: "الإعلانات الممولة", log: "ad_toggle" },
    adm_menu_toggle: { key: "show_menu", fallback: "1", label: "قائمة المستخدم الرئيسية", log: "menu_toggle" }
  };

  if (Object.prototype.hasOwnProperty.call(adminToggleConfigs, data)) {
    if (!admin) return;
    const cfg = adminToggleConfigs[data];
    const current = (await setting(env, cfg.key, cfg.fallback)) === "1";
    const next = current ? "0" : "1";
    const token = crypto.randomUUID().replace(/-/g, "");
    await setState(env, id, "admin_general_toggle_review",
      { token, callback: data, key: cfg.key, current, next });
    await edit(env, chat, messageId,
      "⚠️ <b>مراجعة تغيير إعداد إداري</b>\n━━━━━━━━━━━━━━━━━━\nالإعداد: <b>" + esc(cfg.label) +
      "</b>\nالحالة الحالية: <b>" + (current ? "مفعّل" : "متوقف") +
      "</b>\nالحالة بعد التأكيد: <b>" + (next === "1" ? "مفعّل" : "متوقف") +
      "</b>\n\nلن يتغير الإعداد قبل التأكيد النهائي.",
      { inline_keyboard: [[{ text: "✅ تأكيد التغيير", callback_data: "adm_general_toggle_confirm_" + token }],
        [{ text: "❌ إلغاء", callback_data: "adm_general_toggle_cancel_" + token }]] });
    return;
  }

  if (data.startsWith("adm_general_toggle_cancel_")) {
    if (!admin) return;
    const token = data.slice("adm_general_toggle_cancel_".length);
    const st = await getState(env, id);
    if (!st || st.state !== "admin_general_toggle_review" || st.data?.token !== token) return;
    const cfg = adminToggleConfigs[st.data.callback];
    await clearState(env, id);
    if (cfg?.promo) {
      const view = await pointsPromoAdminView(env);
      await edit(env, chat, messageId, "تم إلغاء التغيير؛ لم تتغير حالة الخدمة.\n\n" + view.text, view.keyboard);
    } else {
      await edit(env, chat, messageId, "تم إلغاء التغيير؛ لم يتغير الإعداد.", await adminKeyboard(env));
    }
    return;
  }

  if (data.startsWith("adm_general_toggle_confirm_")) {
    if (!admin) return;
    const token = data.slice("adm_general_toggle_confirm_".length);
    const st = await getState(env, id);
    const cfg = st?.data?.callback ? adminToggleConfigs[st.data.callback] : null;
    if (!st || st.state !== "admin_general_toggle_review" || st.data?.token !== token ||
        !cfg || st.data?.key !== cfg.key) {
      await edit(env, chat, messageId, "⚠️ انتهت صلاحية التأكيد أو أن الزر قديم. افتح لوحة الإدارة وابدأ من جديد.",
        { inline_keyboard: [[{ text: "⬅️ لوحة الإدارة", callback_data: "adm_panel" }]] });
      return;
    }
    const current = (await setting(env, cfg.key, cfg.fallback)) === "1";
    const next = String(st.data?.next);
    if (current !== Boolean(st.data?.current) || !["0", "1"].includes(next) ||
        next === (current ? "1" : "0")) {
      await clearState(env, id);
      await edit(env, chat, messageId, "⚠️ تغير الإعداد منذ بدء المراجعة. لم يتم تطبيق التغيير؛ ابدأ من جديد.",
        { inline_keyboard: [[{ text: "⬅️ لوحة الإدارة", callback_data: "adm_panel" }]] });
      return;
    }
    await putSetting(env, cfg.key, next);
    await clearState(env, id);
    await log(env, cfg.log, "enabled=" + next + ";admin=" + id);
    if (cfg.promo) {
      const view = await pointsPromoAdminView(env);
      await edit(env, chat, messageId, (next === "1" ? "🟢 تم تفعيل " : "🔴 تم إيقاف ") + cfg.label + ".\n\n" + view.text, view.keyboard);
    } else {
      await edit(env, chat, messageId, "✅ تم تحديث " + cfg.label + ".", await adminKeyboard(env));
    }
    return;
  }


  if(data==="adm_points_promo_create"){
    if(!admin)return;
    const draft={step:"code",code:"",reward_points:null,max_uses:null};
    await setState(env,id,"admin_points_promo_wizard",draft);
    const view=pointsPromoWizardView("code",draft);
    await edit(env,chat,messageId,view.text,view.keyboard);
    return;
  }
  if(data==="adm_ppw_cancel"){
    if(!admin)return;
    const st=await getState(env,id);
    if(!st||st.state!=="admin_points_promo_wizard")return;
    await clearState(env,id);
    const view=await pointsPromoAdminView(env);
    await edit(env,chat,messageId,"تم إلغاء إنشاء الكود؛ لم تُحفظ أي تغييرات.\n\n"+view.text,view.keyboard);
    return;
  }
  if(data==="adm_ppw_back"||data==="adm_ppw_edit_code"||data==="adm_ppw_edit_reward"||data==="adm_ppw_edit_limit"){
    if(!admin)return;
    const st=await getState(env,id);
    if(!st||st.state!=="admin_points_promo_wizard")return;
    const d=st.data||{};
    let step=d.step;
    if(data==="adm_ppw_back"){
      step=({reward:"code",max_uses:"reward",review:"max_uses"})[step];
      if(!step)return;
    } else step=({adm_ppw_edit_code:"code",adm_ppw_edit_reward:"reward",adm_ppw_edit_limit:"max_uses"})[data];
    const next={...d,step};
    await setState(env,id,"admin_points_promo_wizard",next);
    const view=pointsPromoWizardView(step,next);
    await edit(env,chat,messageId,view.text,view.keyboard);
    return;
  }
  if(data==="adm_ppw_confirm"){
    if(!admin)return;
    const st=await getState(env,id);
    if(!st||st.state!=="admin_points_promo_wizard"||st.data?.step!=="review"){
      await edit(env,chat,messageId,"⚠️ انتهت جلسة إنشاء الكود أو لم تكتمل الخطوات. ابدأ من جديد.",(await pointsPromoAdminView(env)).keyboard);
      return;
    }
    const d=st.data||{},code=String(d.code||""),reward=Number(d.reward_points),maxUses=Number(d.max_uses);
    if(!/^[A-Za-z0-9_-]{4,24}$/.test(code)||!Number.isSafeInteger(reward)||reward<1||reward>1000000000||!Number.isSafeInteger(maxUses)||maxUses<1||maxUses>1000000000){
      const retry={...d,step:"code"};await setState(env,id,"admin_points_promo_wizard",retry);
      const view=pointsPromoWizardView("code",retry);
      await edit(env,chat,messageId,"⚠️ بيانات المسودة غير مكتملة. أعد إدخال الكود.\n\n"+view.text,view.keyboard);return;
    }
    try {
      await database(env).prepare("INSERT INTO points_promo_codes(code,reward_points,max_uses,created_by) VALUES(?,?,?,?)").bind(code,reward,maxUses,String(id)).run();
    } catch(e) {
      const duplicate=await database(env).prepare("SELECT id FROM points_promo_codes WHERE code=? COLLATE BINARY LIMIT 1").bind(code).first().catch(()=>null);
      if(duplicate){const retry={...d,step:"code"};await setState(env,id,"admin_points_promo_wizard",retry);const view=pointsPromoWizardView("code",retry);await edit(env,chat,messageId,"⚠️ يوجد كود بهذا الاسم مسبقاً. اختر كوداً مختلفاً.\n\n"+view.text,view.keyboard);}
      else {const view=pointsPromoWizardView("review",d);await edit(env,chat,messageId,"⚠️ تعذر إنشاء الكود حالياً. بقيت بياناتك محفوظة؛ حاول التأكيد مجدداً.\n\n"+view.text,view.keyboard);}
      return;
    }
    await log(env,"points_promo_created","code="+code+";reward="+reward+";max_uses="+maxUses+";admin="+id);
    await clearState(env,id);
    const view=await pointsPromoAdminView(env);
    await edit(env,chat,messageId,"✅ تم إنشاء الكود الترويجي <b>"+esc(code)+"</b> بنجاح.\nالمكافأة: <b>"+fmt(reward)+" نقطة</b>\nالحد الأقصى: <b>"+fmt(maxUses)+" استخدام</b>\n\n"+view.text,view.keyboard);
    return;
  }
  const promoToggle=data.match(/^adm_ppc_toggle_(\d+)$/);
  if(promoToggle){
    if(!admin)return;const codeId=Number(promoToggle[1]);await database(env).prepare("UPDATE points_promo_codes SET is_active=CASE WHEN is_active=1 THEN 0 ELSE 1 END WHERE id=?").bind(codeId).run();const row=await database(env).prepare("SELECT code,is_active FROM points_promo_codes WHERE id=?").bind(codeId).first();if(row){await log(env,"points_promo_code_toggle","code_id="+codeId+";code="+row.code+";active="+row.is_active+";admin="+id);}const view=await pointsPromoAdminView(env);await edit(env,chat,messageId,view.text,view.keyboard);return;
  }
  if(data==="adm_referral_config"){
    if(!admin)return;
    await clearState(env,id);
    const enabled=(await setting(env,"feat_referrals","0"))==="1";
    const reward=Number(await setting(env,"points_referral_reward","200"));
    await edit(env,chat,messageId,"👥 <b>إعدادات الإحالات</b>\n━━━━━━━━━━━━━━━━━━\nحالة الخدمة: <b>"+(enabled?"مفعّلة":"متوقفة")+"</b>\nمكافأة الإحالة الحالية: <b>"+fmt(reward)+" نقطة</b>\n\nاختر الإجراء المطلوب. لن يتغير أي إعداد قبل شاشة المراجعة والتأكيد.",{inline_keyboard:[
      [{text:"🎁 تعديل مكافأة الإحالة",callback_data:"adm_ref_reward_start"}],
      [{text:enabled?"🔴 إيقاف خدمة الإحالات":"🟢 تفعيل خدمة الإحالات",callback_data:"adm_ref_toggle_start"}],
      [{text:"⬅️ رجوع إلى إدارة النقاط",callback_data:"adm_points_home"}]
    ]});
    return;
  }
  if(data==="adm_ref_reward_start"){
    if(!admin)return;
    const current=Number(await setting(env,"points_referral_reward","200"));
    await setState(env,id,"admin_referral_reward_input",{current});
    await edit(env,chat,messageId,"🎁 <b>تعديل مكافأة الإحالة</b>\nالقيمة الحالية: <b>"+fmt(current)+" نقطة</b>\nأرسل عدد النقاط الجديد فقط (من 0 إلى 100,000,000).\nاكتب 0 لتسجيل الإحالات دون منح مكافأة.",{inline_keyboard:[[ {text:"⬅️ رجوع",callback_data:"adm_referral_config"} ],[ {text:"❌ إلغاء",callback_data:"adm_ref_reward_cancel"} ]]});
    return;
  }
  if(data==="adm_ref_reward_cancel"){
    if(!admin)return;
    await clearState(env,id);
    const enabled=(await setting(env,"feat_referrals","0"))==="1",reward=Number(await setting(env,"points_referral_reward","200"));
    await edit(env,chat,messageId,"تم إلغاء تعديل مكافأة الإحالة دون حفظ.\n\n👥 <b>إعدادات الإحالات</b>\nالحالة: <b>"+(enabled?"مفعّلة":"متوقفة")+"</b>\nالمكافأة: <b>"+fmt(reward)+" نقطة</b>",{inline_keyboard:[[ {text:"🎁 تعديل المكافأة",callback_data:"adm_ref_reward_start"} ],[ {text:enabled?"🔴 إيقاف الإحالات":"🟢 تفعيل الإحالات",callback_data:"adm_ref_toggle_start"} ],[ {text:"⬅️ رجوع",callback_data:"adm_points_home"} ]]});
    return;
  }
  if(data.startsWith("adm_ref_reward_cancel_")){
    if(!admin)return;
    const token=data.slice("adm_ref_reward_cancel_".length),st=await getState(env,id);
    if(!st||st.state!=="admin_referral_reward_review"||st.data?.token!==token)return;
    await clearState(env,id);
    await edit(env,chat,messageId,"تم إلغاء التعديل. لم تتغير مكافأة الإحالة.",{inline_keyboard:[[ {text:"⬅️ إعدادات الإحالات",callback_data:"adm_referral_config"} ]]});
    return;
  }
  if(data.startsWith("adm_ref_reward_confirm_")){
    if(!admin)return;
    const token=data.slice("adm_ref_reward_confirm_".length),st=await getState(env,id);
    if(!st||st.state!=="admin_referral_reward_review"||st.data?.token!==token){
      await edit(env,chat,messageId,"⚠️ انتهت صلاحية خطوة التأكيد أو أن الزر قديم. ابدأ من جديد.",{inline_keyboard:[[ {text:"⬅️ إعدادات الإحالات",callback_data:"adm_referral_config"} ]]});
      return;
    }
    const reward=Number(st.data?.reward),current=Number(await setting(env,"points_referral_reward","200"));
    if(!Number.isSafeInteger(reward)||reward<0||reward>100000000){
      await clearState(env,id);
      await edit(env,chat,messageId,"⚠️ قيمة المكافأة غير صالحة. لم يتم حفظ أي تغيير.",{inline_keyboard:[[ {text:"⬅️ إعدادات الإحالات",callback_data:"adm_referral_config"} ]]});
      return;
    }
    if(current!==Number(st.data?.current)){
      await clearState(env,id);
      await edit(env,chat,messageId,"⚠️ تغيرت قيمة المكافأة منذ بدء العملية. لم يتم حفظ القيمة؛ افتح الإعدادات مجدداً.",{inline_keyboard:[[ {text:"⬅️ إعدادات الإحالات",callback_data:"adm_referral_config"} ]]});
      return;
    }
    await putSetting(env,"points_referral_reward",String(reward));
    await clearState(env,id);
    await log(env,"referral_reward_config","reward_points="+reward+";admin="+id);
    await edit(env,chat,messageId,"✅ تم حفظ مكافأة الإحالة: <b>"+fmt(reward)+" نقطة</b>.",{inline_keyboard:[[ {text:"⬅️ إعدادات الإحالات",callback_data:"adm_referral_config"} ]]});
    return;
  }
  if(data==="adm_ref_toggle_start"){
    if(!admin)return;
    const current=(await setting(env,"feat_referrals","0"))==="1",next=current?"0":"1";
    const token=crypto.randomUUID().replace(/-/g,"");
    await setState(env,id,"admin_referral_toggle_review",{token,current,next});
    await edit(env,chat,messageId,"⚠️ <b>مراجعة تغيير حالة الإحالات</b>\nالحالة الحالية: <b>"+(current?"مفعّلة":"متوقفة")+"</b>\nالحالة بعد التأكيد: <b>"+(next==="1"?"مفعّلة":"متوقفة")+"</b>\n"+(next==="1"?"سيتم إتاحة روابط دعوة الأصدقاء واحتساب الإحالات الجديدة وفق المكافأة الحالية.":"سيتوقف قبول الإحالات الجديدة. لن تُحذف سجلات الإحالات السابقة.")+"\n\nهل تؤكد التغيير؟",{inline_keyboard:[
      [{text:"✅ تأكيد تغيير الحالة",callback_data:"adm_ref_toggle_confirm_"+token}],
      [{text:"❌ إلغاء",callback_data:"adm_ref_toggle_cancel_"+token}]
    ]});
    return;
  }
  if(data.startsWith("adm_ref_toggle_cancel_")){
    if(!admin)return;
    const token=data.slice("adm_ref_toggle_cancel_".length),st=await getState(env,id);
    if(!st||st.state!=="admin_referral_toggle_review"||st.data?.token!==token)return;
    await clearState(env,id);
    await edit(env,chat,messageId,"تم إلغاء تغيير حالة الإحالات. لم يتغير الإعداد.",{inline_keyboard:[[ {text:"⬅️ إعدادات الإحالات",callback_data:"adm_referral_config"} ]]});
    return;
  }
  if(data.startsWith("adm_ref_toggle_confirm_")){
    if(!admin)return;
    const token=data.slice("adm_ref_toggle_confirm_".length),st=await getState(env,id);
    if(!st||st.state!=="admin_referral_toggle_review"||st.data?.token!==token){
      await edit(env,chat,messageId,"⚠️ انتهت صلاحية التأكيد أو أن الزر قديم. ابدأ من جديد.",{inline_keyboard:[[ {text:"⬅️ إعدادات الإحالات",callback_data:"adm_referral_config"} ]]});
      return;
    }
    const current=(await setting(env,"feat_referrals","0"))==="1";
    const expectedCurrent=st.data?.current===true||String(st.data?.current)==="1";
    if(current!==expectedCurrent){
      await clearState(env,id);
      await edit(env,chat,messageId,"⚠️ تغيرت حالة الإحالات منذ بدء العملية. لم يتم تطبيق التغيير؛ افتح الإعدادات مجدداً.",{inline_keyboard:[[ {text:"⬅️ إعدادات الإحالات",callback_data:"adm_referral_config"} ]]});
      return;
    }
    const next=String(st.data?.next);
    if(!["0","1"].includes(next)||next===(current?"1":"0")){
      await clearState(env,id);
      await edit(env,chat,messageId,"⚠️ بيانات التغيير غير صالحة. لم يتم حفظ أي تغيير.",{inline_keyboard:[[ {text:"⬅️ إعدادات الإحالات",callback_data:"adm_referral_config"} ]]});
      return;
    }
    await putSetting(env,"feat_referrals",next);
    await clearState(env,id);
    await log(env,"referrals_toggle","enabled="+next+";admin="+id);
    await edit(env,chat,messageId,(next==="1"?"🟢 تم تفعيل خدمة الإحالات.":"🔴 تم إيقاف خدمة الإحالات. لن تُحذف السجلات السابقة."),{inline_keyboard:[[ {text:"⬅️ إعدادات الإحالات",callback_data:"adm_referral_config"} ]]});
    return;
  }

  if (data === "adm_points_home") {
    if (!admin) return;
    await clearState(env,id);
    const view = await adminPointsView(env);
    await edit(env, chat, messageId, view.text, view.keyboard);
    return;
  }
  if (data === "adm_points_adjust") {
    if (!admin) return;
    await setState(env,id,"admin_points_adjust_target",{});
    await edit(env,chat,messageId,"⭐ <b>تعديل رصيد النقاط</b>\nالخطوة 1 من 3: أرسل معرف المستخدم فقط (Telegram ID).\nلن يتم تعديل أي رصيد قبل المراجعة والتأكيد النهائي.",{inline_keyboard:[[ {text:"❌ إلغاء",callback_data:"adm_points_cancel"} ]]});
    return;
  }
  if (data === "adm_points_adj_back_target") {
    if (!admin) return;
    const st=await getState(env,id), targetId=String(st?.data?.target_id||""), amount=Number(st?.data?.amount);
    await setState(env,id,"admin_points_adjust_target",{target_id:targetId,amount});
    await edit(env,chat,messageId,"الخطوة 1 من 3: أرسل معرف المستخدم فقط."+(targetId?"\nالمعرف المحفوظ: <code>"+esc(targetId)+"</code>":""),{inline_keyboard:[
      ...(targetId?[[{text:"➡️ الاحتفاظ بالمستخدم الحالي",callback_data:"adm_points_adj_keep_target"}]]:[]),
      [{text:"❌ إلغاء",callback_data:"adm_points_cancel"}]
    ]});
    return;
  }
  if (data === "adm_points_adj_keep_target") {
    if (!admin) return;
    const st=await getState(env,id);
    if(!st||st.state!=="admin_points_adjust_target"||!/^\d{1,20}$/.test(String(st.data?.target_id||"")))return;
    const targetId=String(st.data.target_id);
    const amount=Number(st.data?.amount);
    await setState(env,id,"admin_points_adjust_amount",{target_id:targetId,amount});
    await edit(env,chat,messageId,"تم الاحتفاظ بالمستخدم <code>"+esc(targetId)+"</code>.\nالخطوة 2 من 3: أرسل مقدار التعديل فقط."+
      (Number.isSafeInteger(amount)&&amount!==0?"\nالمبلغ المحفوظ: <b>"+fmt(amount)+"</b> نقطة":""),
      {inline_keyboard:[
        ...(Number.isSafeInteger(amount)&&amount!==0?[[{text:"➡️ الاحتفاظ بالمبلغ الحالي",callback_data:"adm_points_adj_keep_amount"}]]:[]),
        [{text:"⬅️ تغيير المستخدم",callback_data:"adm_points_adj_back_target"}],
        [{text:"❌ إلغاء",callback_data:"adm_points_cancel"}]
      ]});
    return;
  }
  if (data === "adm_points_adj_back_amount") {
    if (!admin) return;
    const st=await getState(env,id), d=st?.data||{};
    const amount=Number(d.amount);
    await setState(env,id,"admin_points_adjust_amount",{target_id:String(d.target_id||""),amount});
    await edit(env,chat,messageId,"الخطوة 2 من 3: أرسل مقدار التعديل فقط. استخدم رقماً موجباً للإضافة وسالباً للخصم."+
      (Number.isSafeInteger(amount)&&amount!==0?"\nالمبلغ المحفوظ: <b>"+fmt(amount)+"</b> نقطة":""),
      {inline_keyboard:[
        ...(Number.isSafeInteger(amount)&&amount!==0?[[{text:"➡️ الاحتفاظ بالمبلغ الحالي",callback_data:"adm_points_adj_keep_amount"}]]:[]),
        [{text:"⬅️ تغيير المستخدم",callback_data:"adm_points_adj_back_target"}],
        [{text:"❌ إلغاء",callback_data:"adm_points_cancel"}]
      ]});
    return;
  }
  if (data === "adm_points_adj_keep_amount") {
    if (!admin) return;
    const st=await getState(env,id),d=st?.data||{};
    const amount=Number(d.amount),targetId=String(d.target_id||"");
    if(!st||st.state!=="admin_points_adjust_amount"||!/^\d{1,20}$/.test(targetId)||
       !Number.isSafeInteger(amount)||amount===0||Math.abs(amount)>1000000000)return;
    await setState(env,id,"admin_points_adjust_reason",{target_id:targetId,amount});
    await edit(env,chat,messageId,"تم الاحتفاظ بمقدار التعديل <b>"+fmt(amount)+"</b> نقطة.\nالخطوة 3 من 3: أرسل سبب التعديل فقط (3–300 حرف).",
      {inline_keyboard:[
        [{text:"⬅️ تعديل المبلغ",callback_data:"adm_points_adj_back_amount"}],
        [{text:"❌ إلغاء",callback_data:"adm_points_cancel"}]
      ]});
    return;
  }
  if (data === "adm_points_adj_back_reason") {
    if (!admin) return;
    const st=await getState(env,id), d=st?.data||{};
    await setState(env,id,"admin_points_adjust_reason",{target_id:d.target_id||"",amount:Number(d.amount)});
    await edit(env,chat,messageId,"الخطوة 3 من 3: أرسل سبب التعديل فقط (3–300 حرف).",{inline_keyboard:[[ {text:"⬅️ تعديل المبلغ",callback_data:"adm_points_adj_back_amount"} ],[ {text:"❌ إلغاء",callback_data:"adm_points_cancel"} ]]});
    return;
  }
  if (data === "adm_points_confirm") {
    if (!admin) return;
    const st = await getState(env, id);
    if (!st || st.state !== "admin_points_adjust_confirm") { await edit(env, chat, messageId, "⚠️ انتهت صلاحية طلب التعديل.", await adminKeyboard(env)); return; }
    const d = st.data || {};
    const res = await applyAdminPointsAdjustment(env,id,d.target_id,Number(d.amount),d.reason);
    await clearState(env,id);
    const view = await adminPointsView(env);
    await edit(env,chat,messageId,(res.ok?"✅ تم تحديث رصيد النقاط وتسجيل الحركة.":"⚠️ "+esc(res.error))+"\n\n"+view.text,view.keyboard);
    return;
  }
  if (data === "adm_points_cancel") {
    if (!admin) return;
    await clearState(env,id);
    const view = await adminPointsView(env);
    await edit(env,chat,messageId,view.text,view.keyboard);
    return;
  }
  const manualStart=data.match(/^adm_raffle_manual_start_(\d+)$/);
  if(manualStart){
    if(!admin)return;const rid=Number(manualStart[1]),r=await database(env).prepare("SELECT title,status,mode,ends_at,prevent_repeat_winners FROM raffles WHERE id=?").bind(rid).first();
    if(!r||r.status!=="published"||r.mode!=="admin_selected"||!r.ends_at||Date.parse(r.ends_at)>Date.now()){await edit(env,chat,messageId,"⚠️ المسابقة غير جاهزة للتحديد الإداري.",(await raffleCampaignView(env,rid))?.keyboard||(await raffleAdminView(env)).keyboard);return;}
    const pr=await database(env).prepare("SELECT id,prize_rank,title,winner_count FROM raffle_prizes WHERE raffle_id=? ORDER BY prize_rank").bind(rid).all();
    const slots=[];for(const p of pr.results||[])for(let i=0;i<Number(p.winner_count);i++)slots.push({prizeId:Number(p.id),prizeRank:Number(p.prize_rank),prizeTitle:String(p.title)});
    const count=await database(env).prepare("SELECT COUNT(*) AS n FROM raffle_tickets WHERE raffle_id=? AND is_test=0 AND ticket_type='paid'").bind(rid).first();
    const unique=await database(env).prepare("SELECT COUNT(DISTINCT telegram_id) AS n FROM raffle_tickets WHERE raffle_id=? AND is_test=0 AND ticket_type='paid'").bind(rid).first();
    const preventRepeat=Number(r.prevent_repeat_winners??1)===1;
    const prior=await database(env).prepare("SELECT id FROM raffle_draws WHERE raffle_id=? AND status='finalized' LIMIT 1").bind(rid).first();
    if(prior||!slots.length||Number(count?.n||0)<slots.length||(preventRepeat&&Number(unique?.n||0)<slots.length)){await edit(env,chat,messageId,"⚠️ لا توجد تذاكر/مشتركون فريدون مؤهلون بعدد كافٍ أو أن النتيجة مثبتة مسبقاً. عدد المشتركين الفريدين: "+fmt(unique?.n||0)+"، وعدد الفائزين المطلوب: "+fmt(slots.length)+".",(await raffleCampaignView(env,rid))?.keyboard);return;}
    await setState(env,id,"admin_raffle_manual_draw_ticket",{raffle_id:rid,slots,winners:[],prevent_repeat_winners:preventRepeat?1:0});
    await edit(env,chat,messageId,"🧑‍⚖️ <b>التحديد الإداري للفائزين</b>\nالمسابقة: <b>"+esc(r.title)+"</b>\nعدد التذاكر المؤهلة: <b>"+fmt(count.n)+"</b>\nعدد الاختيارات المطلوبة: <b>"+fmt(slots.length)+"</b>\n\nالجائزة الأولى: <b>"+esc(slots[0].prizeTitle)+"</b>\nأرسل رمز التذكرة الفائزة الأولى. يجب أن تكون التذكرة حقيقية ومدفوعة.",{inline_keyboard:[[{text:"❌ إلغاء",callback_data:"adm_raffle_manual_cancel"}]]});return;
  }
  if(data==="adm_raffle_manual_cancel"){
    if(!admin)return;const st=await getState(env,id);if(!st||!String(st.state||"").startsWith("admin_raffle_manual_draw_"))return;const rid=Number(st.data?.raffle_id);await clearState(env,id);const v=await raffleCampaignView(env,rid);await edit(env,chat,messageId,"تم إلغاء التحديد الإداري دون حفظ أي نتيجة.\n\n"+(v?.text||""),v?.keyboard||(await raffleAdminView(env)).keyboard);return;
  }
  if(data==="adm_raffle_manual_confirm"){
    if(!admin)return;const st=await getState(env,id),d=st?.data||{};
    if(!st||st.state!=="admin_raffle_manual_draw_review"){await clearState(env,id);await edit(env,chat,messageId,"⚠️ انتهت صلاحية مراجعة الفائزين.",await adminKeyboard(env));return;}
    const result=await executeRaffleAdminDraw(env,id,d.raffle_id,d.winners||[]);
    if(!result.ok){await clearState(env,id);const v=await raffleCampaignView(env,Number(d.raffle_id));await edit(env,chat,messageId,"⚠️ "+esc(result.error)+"\n\n"+(v?.text||""),v?.keyboard||(await raffleAdminView(env)).keyboard);return;}
    await clearState(env,id);const notices=await sendRaffleWinnerNotifications(env,Number(d.raffle_id),10),announcement=await refreshRaffleAnnouncement(env,Number(d.raffle_id)),v=await raffleCampaignView(env,Number(d.raffle_id));
    await edit(env,chat,messageId,"🏆 <b>تم تثبيت التحديد الإداري</b>\nرقم العملية: <code>"+result.drawId+"</code>\nالفائزون: <b>"+fmt(result.winners)+"</b>\nإشعارات مرسلة: <b>"+fmt(notices.sent)+"</b> | متبقية: <b>"+fmt(notices.remaining)+"</b>\n\n"+(v?.text||""),v?.keyboard||(await raffleAdminView(env)).keyboard);return;
  }
  const notifyMatch=data.match(/^adm_raffle_notify_(\d+)$/);
  if(notifyMatch){
    if(!admin)return;const rid=Number(notifyMatch[1]),r=await database(env).prepare("SELECT status FROM raffles WHERE id=?").bind(rid).first();
    if(!r||r.status!=="drawn"){await edit(env,chat,messageId,"⚠️ لا توجد نتيجة سحب مثبتة لهذه المسابقة.",await adminKeyboard(env));return;}
    const result=await sendRaffleWinnerNotifications(env,rid,10),v=await raffleCampaignView(env,rid);
    await log(env,"raffle_winner_notifications_batch","raffle_id="+rid+";admin="+id+";sent="+result.sent+";failed="+result.failed+";remaining="+result.remaining);
    await edit(env,chat,messageId,"📨 <b>نتيجة دفعة الإشعارات</b>\nتم الإرسال: <b>"+fmt(result.sent)+"</b>\nفشل: <b>"+fmt(result.failed)+"</b>\nمتبقٍ: <b>"+fmt(result.remaining)+"</b>\n\n"+(v?.text||""),v?.keyboard||(await raffleAdminView(env)).keyboard);return;
  }
  const drawStart=data.match(/^adm_raffle_draw_start_(\d+)$/);
  if(drawStart){
    if(!admin)return;const rid=Number(drawStart[1]),r=await database(env).prepare("SELECT title,status,mode,ends_at,winner_count FROM raffles WHERE id=?").bind(rid).first();
    if(!r||r.status!=="published"||r.mode!=="random"||!r.ends_at||Date.parse(r.ends_at)>Date.now()){await edit(env,chat,messageId,"⚠️ المسابقة غير جاهزة للسحب العشوائي.",(await raffleCampaignView(env,rid))?.keyboard||(await raffleAdminView(env)).keyboard);return;}
    const eligible=await database(env).prepare("SELECT COUNT(*) AS n FROM raffle_tickets WHERE raffle_id=? AND is_test=0 AND ticket_type='paid'").bind(rid).first();
    const prior=await database(env).prepare("SELECT id FROM raffle_draws WHERE raffle_id=? AND status='finalized' LIMIT 1").bind(rid).first();
    if(prior){await edit(env,chat,messageId,"⚠️ تم تنفيذ السحب مسبقاً ولا يمكن استبدال النتيجة.",(await raffleCampaignView(env,rid)).keyboard);return;}
    await edit(env,chat,messageId,"🎲 <b>مراجعة تنفيذ السحب</b>\n━━━━━━━━━━━━━━━━━━\nالمسابقة: <b>"+esc(r.title)+"</b>\nالتذاكر الحقيقية المؤهلة: <b>"+fmt(eligible?.n||0)+"</b>\nعدد الفائزين: <b>"+fmt(r.winner_count)+"</b>\nطريقة الاختيار: <b>عشوائي آمن، موزون بعدد التذاكر، دون إعادة التذكرة</b>\n\nبعد التأكيد تُحفظ النتيجة نهائياً ولا يمكن استبدالها.",{inline_keyboard:[[{text:"✅ تأكيد السحب النهائي",callback_data:"adm_raffle_draw_confirm_"+rid,style:"success"}],[{text:"❌ إلغاء",callback_data:"adm_raffle_view_"+rid}]]});return;
  }
  const drawConfirm=data.match(/^adm_raffle_draw_confirm_(\d+)$/);
  if(drawConfirm){
    if(!admin)return;const rid=Number(drawConfirm[1]),result=await executeRaffleRandomDraw(env,id,rid);
    if(!result.ok){const v=await raffleCampaignView(env,rid);await edit(env,chat,messageId,"⚠️ "+esc(result.error)+"\n\n"+(v?.text||""),v?.keyboard||(await raffleAdminView(env)).keyboard);return;}
    const notices=await sendRaffleWinnerNotifications(env,rid,10),announcement=await refreshRaffleAnnouncement(env,rid);const v=await raffleCampaignView(env,rid);await edit(env,chat,messageId,"🏆 <b>تم تثبيت نتيجة السحب بنجاح</b>\nرقم السحب: <code>"+result.drawId+"</code>\nالتذاكر المؤهلة: <b>"+fmt(result.eligible)+"</b>\nالفائزون: <b>"+fmt(result.winners.length)+"</b>\nإشعارات مرسلة: <b>"+fmt(notices.sent)+"</b> | متبقية: <b>"+fmt(notices.remaining)+"</b>\n\n"+(v?.text||""),v?.keyboard||(await raffleAdminView(env)).keyboard);return;
  }
  const raffleToggle=data.match(/^adm_raffle_toggle_(enabled|sales)$/);
  if(raffleToggle){
    if(!admin)return;
    const key=raffleToggle[1]==="enabled"?"raffles_enabled":"raffle_ticket_sales_enabled";
    const current=(await setting(env,key,"0"))==="1",next=current?"0":"1";
    const token=crypto.randomUUID();
    await setState(env,id,"admin_raffle_toggle_review",{key,current:current?"1":"0",next,token});
    await edit(env,chat,messageId,"⚠️ <b>مراجعة إعداد المسابقات</b>\n━━━━━━━━━━━━━━━━━━\nالإعداد: <b>"+(key==="raffles_enabled"?"نظام المسابقات":"شراء التذاكر")+"</b>\nالحالة الحالية: <b>"+(current?"مفعّل":"متوقف")+"</b>\nالحالة الجديدة: <b>"+(next==="1"?"مفعّل":"متوقف")+"</b>\n\nيتطلب التغيير تأكيداً منفصلاً.",{inline_keyboard:[[{text:"✅ تأكيد التغيير",callback_data:"adm_raffle_toggle_confirm"},{text:"❌ إلغاء",callback_data:"adm_raffle_toggle_cancel"}]]});return;
  }
  if(data==="adm_raffle_toggle_cancel"){
    if(!admin)return;const st=await getState(env,id);if(st?.state!=="admin_raffle_toggle_review")return;await clearState(env,id);const v=await raffleAdminView(env);await edit(env,chat,messageId,"تم إلغاء التغيير دون تعديل الإعدادات.\n\n"+v.text,v.keyboard);return;
  }
  if(data==="adm_raffle_toggle_confirm"){
    if(!admin)return;const st=await getState(env,id),d=st?.data||{};
    if(!st||st.state!=="admin_raffle_toggle_review"||!["raffles_enabled","raffle_ticket_sales_enabled"].includes(d.key)||!["0","1"].includes(d.current)||!["0","1"].includes(d.next)||!d.token){await clearState(env,id);await edit(env,chat,messageId,"⚠️ انتهت صلاحية مراجعة الإعداد. افتح إدارة المسابقات مجدداً.",await adminKeyboard(env));return;}
    const current=(await setting(env,d.key,"0"))==="1"?"1":"0";
    if(current!==d.current){await clearState(env,id);const v=await raffleAdminView(env);await edit(env,chat,messageId,"⚠️ تغير الإعداد منذ بدء المراجعة. لم يتم تطبيق التغيير.\n\n"+v.text,v.keyboard);return;}
    await putSetting(env,d.key,d.next);await clearState(env,id);
    await log(env,"raffle_setting_changed","setting="+d.key+";from="+d.current+";to="+d.next+";admin="+id);
    const v=await raffleAdminView(env);await edit(env,chat,messageId,"✅ تم تحديث الإعداد بنجاح.\n\n"+v.text,v.keyboard);return;
  }
  
if(data==="adm_raffle_filters"){
 if(!admin)return;const st=await getState(env,id),d=st?.state==="admin_raffle_filters"?(st.data||{}):{mode:"active",search:"",filters:{}};await setState(env,id,"admin_raffle_filters",d);const v=raffleAdminFilterMenu(d);await edit(env,chat,messageId,v.text,v.keyboard);return;
}
if(["adm_rf_menu","adm_rf_date","adm_rf_draw","adm_rf_delivery","adm_rf_type"].includes(data)){
 if(!admin)return;const st=await getState(env,id),d=st?.data||{mode:"active",search:"",filters:{}};
 if(data==="adm_rf_menu"){const v=raffleAdminFilterMenu(d);await edit(env,chat,messageId,v.text,v.keyboard);return;}
 const kind=data.slice("adm_rf_".length),v=raffleAdminFilterOptions(kind);await edit(env,chat,messageId,v.text,v.keyboard);return;
}
const rfSet=data.match(/^adm_rf_set_(date|draw|delivery|type)_([a-z0-9_]+)$/);
if(rfSet){
 if(!admin)return;const st=await getState(env,id),d=st?.data||{mode:"active",search:"",filters:{}},f={...(d.filters||{})},kind=rfSet[1],value=rfSet[2];
 const allowed={date:["all","today","7d","30d"],draw:["all","drawn","not_drawn"],delivery:["all","pending_claim","claim_submitted","processing","ready","delivered","rejected","cancelled"],type:["all","digital","physical","points","cash"]};
 if(!(allowed[kind]||[]).includes(value))return;f[kind]=value;if(kind==="date"){delete f.date_from;delete f.date_to;}d.filters=f;await setState(env,id,"admin_raffle_filters",d);const v=raffleAdminFilterMenu(d);await edit(env,chat,messageId,v.text,v.keyboard);return;
}
if(data==="adm_rf_date_custom"){
 if(!admin)return;const st=await getState(env,id),d=st?.data||{mode:"active",search:"",filters:{}};await setState(env,id,"admin_raffle_filter_date",d);await edit(env,chat,messageId,"📅 أدخل تاريخاً واحداً أو فترة بصيغة YYYY-MM-DD أو YYYY-MM-DD إلى YYYY-MM-DD.",{inline_keyboard:[[{text:"❌ إلغاء",callback_data:"adm_rf_menu"}]]});return;
}
if(data==="adm_rf_reset"){
 if(!admin)return;const st=await getState(env,id),d=st?.data||{mode:"active",search:""};d.filters={};await setState(env,id,"admin_raffle_filters",d);const v=raffleAdminFilterMenu(d);await edit(env,chat,messageId,"🧹 تم مسح الفلاتر.\n\n"+v.text,v.keyboard);return;
}
if(data==="adm_rf_apply"){
 if(!admin)return;const st=await getState(env,id),d=st?.data||{mode:"active",search:"",filters:{}};await setState(env,id,"admin_raffle_filters",d);const v=await raffleAdminView(env,d.mode||"active",d.search||"",d.filters||{});await edit(env,chat,messageId,v.text,v.keyboard);return;
}
if(data==="adm_raffles"||/^adm_raffles_filter_(active|archived|all)$/.test(data)){
     if(!admin)return;const previous=await getState(env,id),filters=data==="adm_raffles"?{}:(previous?.state==="admin_raffle_filters"?(previous.data?.filters||{}):{});await clearState(env,id);const filter=data==="adm_raffles"?"active":data.slice("adm_raffles_filter_".length),d={mode:filter,search:"",filters};if(data!=="adm_raffles")await setState(env,id,"admin_raffle_filters",d);const v=await raffleAdminView(env,filter,"",filters);await edit(env,chat,messageId,v.text,v.keyboard);return;
   }
   if(data==="adm_raffles_search"){if(!admin)return;const fs=await getState(env,id),fd=fs?.state==="admin_raffle_filters"?(fs.data||{}):{};await setState(env,id,"admin_raffle_search",{filters:fd.filters||{}});await edit(env,chat,messageId,"🔎 أرسل اسم المسابقة أو رقمها للبحث.",{inline_keyboard:[[{text:"❌ إلغاء",callback_data:"adm_raffles"}]]});return;}
   const archiveMatch=data.match(/^adm_raffle_archive_(\d+)$/);
   if(archiveMatch){if(!admin)return;const rid=Number(archiveMatch[1]),pending=await database(env).prepare("SELECT COUNT(*) AS n FROM raffle_winners w LEFT JOIN winner_prize_entitlements e ON e.winner_id=w.id WHERE w.raffle_id=? AND (e.id IS NULL OR e.status<>'delivered')").bind(rid).first();if(!(await raffleHasFinalDraw(env,rid))||Number(pending?.n||0)>0){await edit(env,chat,messageId,"⚠️ لا يمكن الأرشفة قبل تثبيت السحب وحسم جميع الجوائز.",(await raffleCampaignView(env,rid))?.keyboard);return;}const changed=await database(env).prepare("UPDATE raffles SET status='archived',archived_at=?,archived_by=? WHERE id=? AND status='drawn'").bind(now(),String(id),rid).run();if(Number(changed.meta?.changes||0)!==1){await edit(env,chat,messageId,"⚠️ تغيرت حالة المسابقة.");return;}await database(env).prepare("INSERT INTO raffle_audit(raffle_id,admin_id,action,private_details) VALUES(?,?,?,?)").bind(rid,String(id),"raffle_archived","manual").run();const v=await raffleCampaignView(env,rid);await edit(env,chat,messageId,"✅ تمت أرشفة المسابقة مع الاحتفاظ بسجلاتها.\n\n"+v.text,v.keyboard);return;}
   const restoreMatch=data.match(/^adm_raffle_restore_(\d+)$/);
   if(restoreMatch){if(!admin)return;const rid=Number(restoreMatch[1]),changed=await database(env).prepare("UPDATE raffles SET status='drawn',archived_at=NULL,archived_by='' WHERE id=? AND status='archived'").bind(rid).run();if(Number(changed.meta?.changes||0)!==1){await edit(env,chat,messageId,"⚠️ لم يمكن استعادة المسابقة.");return;}await database(env).prepare("INSERT INTO raffle_audit(raffle_id,admin_id,action,private_details) VALUES(?,?,?,?)").bind(rid,String(id),"raffle_restored","manual").run();const v=await raffleCampaignView(env,rid);await edit(env,chat,messageId,"↩️ تمت استعادة المسابقة.\n\n"+v.text,v.keyboard);return;}
   if (data === "adm_raffles") {
    if (!admin) return;
    await clearState(env,id);
    const view=await raffleAdminView(env);
    await edit(env,chat,messageId,view.text,view.keyboard);
    return;
  }
  if (data === "adm_raffle_create") {
    if (!admin) return;
    const d={prizes:[]};await setState(env,id,"admin_raffle_wizard_title",d);
    const v=raffleWizardView("title",d);await edit(env,chat,messageId,v.text,v.keyboard);return;
  }
  const rv=data.match(/^adm_raffle_view_(\d+)$/);
  if(rv){if(!admin)return;await clearState(env,id);const v=await raffleCampaignView(env,Number(rv[1]));await edit(env,chat,messageId,v?v.text:"⚠️ المسابقة غير موجودة.",v?.keyboard||(await raffleAdminView(env)).keyboard);return;}
  if(data==="adm_rwf_manual_time"){
      if(!admin)return;const st=await getState(env,id);if(!st||!["admin_raffle_wizard_starts","admin_raffle_wizard_ends"].includes(st.state))return;
      const d=st.data||{};d._manual_time=true;d._manual_stage="date";delete d._manual_date;await setState(env,id,st.state,d);
      await edit(env,chat,messageId,"📅 <b>الخطوة الأولى: أدخل التاريخ فقط</b>\\n━━━━━━━━━━━━━━━━━━\\nأرسل اليوم والشهر والسنة بهذا الشكل:\\n<code>25-11-2026</code>\\n\\nالتاريخ بتوقيت سوريا.",{inline_keyboard:[[{text:"⬅️ العودة إلى التقويم",callback_data:"adm_rwf_picker_date"},{text:"❌ إلغاء الإنشاء",callback_data:"adm_rwf_cancel"}]]});return;
    }
    if(data==="adm_rwf_manual_cancel"){
      if(!admin)return;const st=await getState(env,id);if(!st||!st.state.startsWith("admin_raffle_wizard_"))return;const d=st.data||{};delete d._manual_time;delete d._manual_stage;delete d._manual_date;await setState(env,id,st.state,d);const step=st.state.endsWith("starts")?"starts":"ends",v=raffleWizardView(step,d);await edit(env,chat,messageId,v.text,v.keyboard);return;
    }
    if(data==="adm_rwf_picker_noop")return;
  if(data==="adm_rwf_month_today"||data==="adm_rwf_month_prev"||data==="adm_rwf_month_next"){
    if(!admin)return;const st=await getState(env,id);if(!st||!["admin_raffle_wizard_starts","admin_raffle_wizard_ends"].includes(st.state))return;const d=st.data||{},raw=d._picker_month||new Intl.DateTimeFormat("en-CA",{timeZone:SYRIA_TZ,year:"numeric",month:"2-digit"}).format(new Date()).slice(0,7),[yy,mm]=raw.split("-").map(Number),delta=data.endsWith("prev")?-1:data.endsWith("next")?1:0,dt=new Date(Date.UTC(yy,mm-1+delta,1));d._picker_month=dt.getUTCFullYear()+"-"+String(dt.getUTCMonth()+1).padStart(2,"0");const step=st.state.endsWith("starts")?"starts":"ends",v=raffleWizardView(step,d);await setState(env,id,st.state,d);await edit(env,chat,messageId,v.text,v.keyboard);return;
  }
  if(data==="adm_rwf_picker_date"||data==="adm_rwf_picker_hour"){if(!admin)return;const st=await getState(env,id);if(!st||!["admin_raffle_wizard_starts","admin_raffle_wizard_ends"].includes(st.state))return;const d=st.data||{};delete d._manual_time;delete d._manual_stage;delete d._manual_date;d._picker_stage=data.endsWith("date")?"date":"hour";const step=st.state.endsWith("starts")?"starts":"ends",v=raffleWizardView(step,d);await setState(env,id,st.state,d);await edit(env,chat,messageId,v.text,v.keyboard);return;}
  const datePick=data.match(/^adm_rwf_date_(\d{4}-\d{2}-\d{2})$/);
  if(datePick){if(!admin)return;const st=await getState(env,id);if(!st||!["admin_raffle_wizard_starts","admin_raffle_wizard_ends"].includes(st.state))return;const d=st.data||{},[y,m,day]=datePick[1].split("-").map(Number),dt=new Date(Date.UTC(y,m-1,day));if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==m-1||dt.getUTCDate()!==day)return;d._picker_date=datePick[1];d._picker_stage="hour";await setState(env,id,st.state,d);const step=st.state.endsWith("starts")?"starts":"ends",v=raffleWizardView(step,d);await edit(env,chat,messageId,v.text,v.keyboard);return;}
  const hourPick=data.match(/^adm_rwf_hour_(\d{2})$/);
  if(hourPick){if(!admin)return;const st=await getState(env,id);if(!st||!["admin_raffle_wizard_starts","admin_raffle_wizard_ends"].includes(st.state))return;const h=Number(hourPick[1]);if(h>23)return;const d=st.data||{};d._picker_hour=String(h).padStart(2,"0");d._picker_stage="minute";await setState(env,id,st.state,d);const step=st.state.endsWith("starts")?"starts":"ends",v=raffleWizardView(step,d);await edit(env,chat,messageId,v.text,v.keyboard);return;}
  const minutePick=data.match(/^adm_rwf_minute_(\d{2})$/);
  if(minutePick){if(!admin)return;const st=await getState(env,id);if(!st||!["admin_raffle_wizard_starts","admin_raffle_wizard_ends"].includes(st.state))return;const minute=Number(minutePick[1]);if(![0,15,30,45].includes(minute))return;const d=st.data||{},target=st.state.endsWith("starts")?"starts":"ends",iso=rafflePickerLocalIso(d._picker_date,d._picker_hour,minute);
    if(target==="ends"&&Date.parse(iso)<=Date.parse(d.starts_at||"")){d._picker_stage="date";await setState(env,id,st.state,d);await edit(env,chat,messageId,"⚠️ يجب أن يكون موعد نهاية البيع بعد بداية البيع. اختر موعداً لاحقاً.",rafflePickerKeyboard(d,"date"));return;}
    d[target+"_at"]=iso;
    if(d._return_to_review){delete d._picker_stage;delete d._picker_date;delete d._picker_hour;delete d._return_to_review;await setState(env,id,"admin_raffle_wizard_review",d);const v=raffleWizardView("review",d);await edit(env,chat,messageId,"✅ تم تحديث الموعد: <b>"+esc(rafflePickerLabel(iso))+"</b>\n\n"+v.text,v.keyboard);return;}
    d._picker_stage="date";
    if(target==="starts"){d._picker_month=d._picker_date.slice(0,7);d._picker_date="";d._picker_hour="";await setState(env,id,"admin_raffle_wizard_ends",d);const v=raffleWizardView("ends",d);await edit(env,chat,messageId,"✅ بداية البيع: <b>"+esc(rafflePickerLabel(iso))+"</b>\n\n"+v.text,v.keyboard);return;}
    delete d._picker_stage;delete d._picker_date;delete d._picker_hour;await setState(env,id,"admin_raffle_wizard_channel",d);const v=raffleWizardView("channel",d);await edit(env,chat,messageId,"✅ بداية البيع: <b>"+esc(rafflePickerLabel(d.starts_at))+"</b>\n✅ نهاية البيع: <b>"+esc(rafflePickerLabel(iso))+"</b>\n\n"+v.text,v.keyboard);return;
  }
  if(data==="adm_rwf_return_review"){
    if(!admin)return;const st=await getState(env,id);if(!st||!st.state.startsWith("admin_raffle_wizard_")||!st.data?._return_to_review)return;
    const d={...(st.data||{})};await setState(env,id,"admin_raffle_wizard_review",d);const v=raffleWizardView("review",d);await edit(env,chat,messageId,v.text,v.keyboard);return;
  }
  if(data==="adm_rwf_back_existing"){
    if(!admin)return;const st=await getState(env,id);if(!st||st.state!=="admin_raffle_wizard_prize_rank"||!st.data?.raffle_id)return;
    const rid=Number(st.data.raffle_id);await clearState(env,id);const v=await raffleCampaignView(env,rid);await edit(env,chat,messageId,v?v.text:"⚠️ المسابقة غير موجودة.",v?.keyboard||(await raffleAdminView(env)).keyboard);return;
  }
  if(data==="adm_rwf_cancel"){
    if(!admin)return;const st=await getState(env,id);if(!st||!st.state.startsWith("admin_raffle_wizard_"))return;await clearState(env,id);const view=await raffleAdminView(env);await edit(env,chat,messageId,"تم إلغاء إنشاء المسابقة دون حفظ.\n\n"+view.text,view.keyboard);return;
  }
  const rwfBack=data.match(/^adm_rwf_back_(title|description|price|total|per_user|starts|ends|channel|mode|prizes|prize_rank|prize_title|prize_type|prize_description)$/);
  if(rwfBack){
    if(!admin)return;const st=await getState(env,id);if(!st||!st.state.startsWith("admin_raffle_wizard_"))return;
    const current=st.state.slice("admin_raffle_wizard_".length),target=rwfBack[1],allowed={description:["title"],price:["description"],total:["price"],per_user:["total"],starts:["per_user"],ends:["starts"],channel:["ends"],mode:["channel"],prize_rank:["prizes"],prize_title:["prize_rank"],prize_type:["prize_title"],prize_description:["prize_type"],prize_count:["prize_description"],prizes:["mode"],review:["prizes"]};
    if(!(allowed[current]||[]).includes(target))return;const d=st.data||{};await setState(env,id,"admin_raffle_wizard_"+target,d);const v=raffleWizardView(target,d);await edit(env,chat,messageId,v.text,v.keyboard);return;
  }
  const rwfEdit=data.match(/^adm_rwf_edit_(title|description|price|total|per_user|starts|ends|channel|mode|prizes)$/);
  if(rwfEdit){
    if(!admin)return;const st=await getState(env,id);if(!st||st.state!=="admin_raffle_wizard_review")return;const target=rwfEdit[1],d={...(st.data||{}),_return_to_review:true};await setState(env,id,"admin_raffle_wizard_"+target,d);const v=raffleWizardView(target,d);await edit(env,chat,messageId,v.text,v.keyboard);return;
  }
  const rwfKeep=data.match(/^adm_rwf_keep_(title|description|price|total|per_user|starts|ends|channel|prize_rank|prize_title|prize_type|prize_description|prize_count)$/);
  if(rwfKeep){
    if(!admin)return;const st=await getState(env,id);const step=rwfKeep[1];if(!st||st.state!=="admin_raffle_wizard_"+step)return;const d=st.data||{};
    const next={title:"description",description:"price",price:"total",total:"per_user",per_user:"starts",starts:"ends",ends:"channel",channel:"mode",prize_rank:"prize_title",prize_title:"prize_type",prize_type:"prize_description",prize_description:"prize_count"}[step];
    if(step==="prize_count")return;if(!next)return;await setState(env,id,"admin_raffle_wizard_"+next,d);const v=raffleWizardView(next,d);await edit(env,chat,messageId,v.text,v.keyboard);return;
  }
  if(data==="adm_rwf_skip_description"||data==="adm_rwf_skip_prize_description"){
    if(!admin)return;const st=await getState(env,id),step=data==="adm_rwf_skip_description"?"description":"prize_description";if(!st||st.state!=="admin_raffle_wizard_"+step)return;const d=st.data||{};
    if(step==="description"){d.description="";await setState(env,id,"admin_raffle_wizard_price",d);const v=raffleWizardView("price",d);await edit(env,chat,messageId,v.text,v.keyboard);return;}
    d.current_prize={...(d.current_prize||{}),description:""};await setState(env,id,"admin_raffle_wizard_prize_count",d);const v=raffleWizardView("prize_count",d);await edit(env,chat,messageId,v.text,v.keyboard);return;
  }
  if(data==="adm_rwf_type_digital"||data==="adm_rwf_type_physical") { if(!admin)return;const st=await getState(env,id);if(!st||st.state!=="admin_raffle_wizard_prize_type")return;const d=st.data||{};d.current_prize={...(d.current_prize||{}),prize_type:data.endsWith("digital")?"digital":"physical"};await setState(env,id,"admin_raffle_wizard_prize_description",d);const v=raffleWizardView("prize_description",d);await edit(env,chat,messageId,v.text,v.keyboard);return; }
  if(data==="adm_rwf_mode_random"||data==="adm_rwf_mode_admin"){
    if(!admin)return;const st=await getState(env,id);if(!st||st.state!=="admin_raffle_wizard_mode")return;const d=st.data||{};d.mode=data.endsWith("_admin")?"admin_selected":"random";await setState(env,id,"admin_raffle_wizard_prizes",d);const v=raffleWizardView("prizes",d);await edit(env,chat,messageId,v.text,v.keyboard);return;
  }
  if(data==="adm_rwf_add_prize"){
    if(!admin)return;const st=await getState(env,id);if(!st||st.state!=="admin_raffle_wizard_prizes")return;const d=st.data||{};d.current_prize={};await setState(env,id,"admin_raffle_wizard_prize_rank",d);const v=raffleWizardView("prize_rank",d);await edit(env,chat,messageId,v.text,v.keyboard);return;
  }
  if(data==="adm_rwf_review"){
    if(!admin)return;const st=await getState(env,id);if(!st||st.state!=="admin_raffle_wizard_prizes")return;const d=st.data||{},prizes=d.prizes||[],sum=prizes.reduce((s,p)=>s+Number(p.winner_count||0),0);
    if(!prizes.length||sum<1||sum>Number(d.total)){await edit(env,chat,messageId,"⚠️ يجب إضافة جائزة واحدة على الأقل، ويجب ألا يتجاوز مجموع الفائزين الحد الإجمالي للتذاكر.",raffleWizardView("prizes",d).keyboard);return;}
    await setState(env,id,"admin_raffle_wizard_review",d);const v=raffleWizardView("review",d);await edit(env,chat,messageId,v.text,v.keyboard);return;
  }
  if(data==="adm_rwf_confirm"){
    if(!admin)return;const st=await getState(env,id);if(!st||st.state!=="admin_raffle_wizard_review"){await edit(env,chat,messageId,"⚠️ انتهت صلاحية مسودة إنشاء المسابقة. ابدأ من جديد.",(await raffleAdminView(env)).keyboard);return;}
    const d=st.data||{},prizes=Array.isArray(d.prizes)?d.prizes:[],winnerCount=prizes.reduce((s,p)=>s+Number(p.winner_count||0),0);
    const valid=String(d.title||"").length>0&&String(d.title).length<=120&&String(d.description||"").length<=800&&Number.isSafeInteger(Number(d.price))&&Number(d.price)>0&&Number.isSafeInteger(Number(d.total))&&Number(d.total)>0&&Number.isSafeInteger(Number(d.per_user))&&Number(d.per_user)>0&&Number(d.per_user)<=Number(d.total)&&Number.isFinite(Date.parse(d.starts_at||""))&&Number.isFinite(Date.parse(d.ends_at||""))&&Date.parse(d.ends_at)>Date.parse(d.starts_at)&&String(d.channel||"").length>0&&["random","admin_selected"].includes(d.mode)&&prizes.length>0&&winnerCount>0&&winnerCount<=Number(d.total);
    if(!valid){await edit(env,chat,messageId,"⚠️ لم تجتز بيانات المسودة التحقق النهائي. راجع الحقول وأعد المحاولة.",raffleWizardView("review",d).keyboard);return;}
    let rid=0;
    try{
      const ins=await database(env).prepare("INSERT INTO raffles(title,description,ticket_price_points,max_tickets_per_user,max_tickets_total,winner_count,mode,status,starts_at,ends_at,created_by,announcement_template,channel_id) VALUES(?,?,?,?,?,?,?,'draft',?,?,?,'',?)").bind(d.title,d.description||"",Number(d.price),Number(d.per_user),Number(d.total),winnerCount,d.mode,d.starts_at,d.ends_at,String(id),d.channel).run();
      rid=Number(ins.meta?.last_row_id||0);if(!rid)throw new Error("raffle id missing");
      await database(env).batch(prizes.map(p=>database(env).prepare("INSERT INTO raffle_prizes(raffle_id,prize_rank,title,description,winner_count,prize_type) VALUES(?,?,?,?,?,?)").bind(rid,Number(p.rank),p.title,p.description||"",Number(p.winner_count),p.prize_type||"physical")));
    }catch(e){
      if(rid){await database(env).prepare("DELETE FROM raffle_prizes WHERE raffle_id=?").bind(rid).run().catch(()=>{});await database(env).prepare("DELETE FROM raffles WHERE id=? AND status='draft' AND channel_message_id IS NULL").bind(rid).run().catch(()=>{});}
      await log(env,"raffle_draft_create_failed","admin="+id+";error="+String(e?.message||e).slice(0,180)).catch(()=>{});
      await edit(env,chat,messageId,"⚠️ تعذر حفظ المسابقة. بقيت بيانات المعالج محفوظة؛ يمكنك إعادة التأكيد أو إلغاء العملية.",raffleWizardView("review",d).keyboard);return;
    }
    await setState(env,id,"raffle_media_upload",{raffle_id:rid,stage:"start",wizard_flow:true});await log(env,"raffle_draft_created","raffle_id="+rid+";admin="+id+";mode="+d.mode+";prizes="+prizes.length);
    await database(env).prepare("INSERT INTO raffle_audit(raffle_id,admin_id,action,private_details) VALUES(?,?,?,?)").bind(rid,String(id),"draft_created","prizes="+prizes.length+";mode="+d.mode).run().catch(()=>{});
    await edit(env,chat,messageId,"✅ أُنشئت المسابقة كمسودة #"+rid+". لم يُنشر إعلان ولم تُفتح المبيعات.\n\n🖼️ <b>الآن أضف صور مراحل المسابقة (اختياري)</b>\nأرسل صورة البداية، أو اضغط تخطي للانتقال إلى صورة الانتهاء ثم صورة الفائزين.",{inline_keyboard:[[{text:"⏭️ تخطي صورة البداية",callback_data:"adm_raffle_media_skip_start_"+rid}],[{text:"❌ إنهاء إعداد الصور",callback_data:"adm_raffle_media_skip_winners_"+rid}]]});return;
  }
  const dateEdit=data.match(/^adm_raffle_edit_(starts|ends)_(\d+)$/);
  if(dateEdit){
    if(!admin)return;const field=dateEdit[1],rid=Number(dateEdit[2]),r=await database(env).prepare("SELECT status FROM raffles WHERE id=?").bind(rid).first();
    if(!r||!["draft","published"].includes(r.status)||(field==="starts"&&r.status!=="draft")||await raffleHasFinalDraw(env,rid))return;
    await setState(env,id,"admin_raffle_edit_datetime",{raffle_id:rid,field,stage:"date"});
    await edit(env,chat,messageId,"📅 <b>الخطوة الأولى: أدخل التاريخ فقط</b>\nأرسل التاريخ بصيغة <code>25-11-2026</code>.\nبعدها سنطلب الوقت منفصلاً مع دعم AM/PM بتوقيت سوريا.",{inline_keyboard:[[{text:"❌ إلغاء",callback_data:"adm_raffle_edit_cancel_"+rid}]]});return;
  }
  const prizeMenu=data.match(/^adm_raffle_prize_edit_menu_(\d+)$/);
  if(prizeMenu){
    if(!admin)return;const pid=Number(prizeMenu[1]),p=await database(env).prepare("SELECT p.*,r.status FROM raffle_prizes p JOIN raffles r ON r.id=p.raffle_id WHERE p.id=?").bind(pid).first();
    if(!p||!["draft","published"].includes(p.status)||await raffleHasFinalDraw(env,p.raffle_id))return;
    const rows=[
      [{text:"✏️ اسم الجائزة",callback_data:"adm_raffle_prize_edit_title_"+pid},{text:"✏️ الوصف",callback_data:"adm_raffle_prize_edit_description_"+pid}],
      [{text:"✏️ ترتيب الجائزة",callback_data:"adm_raffle_prize_edit_rank_"+pid},{text:"✏️ عدد الفائزين",callback_data:"adm_raffle_prize_edit_count_"+pid}],
      [{text:"⬅️ رجوع",callback_data:"adm_raffle_view_"+p.raffle_id}]
    ];
    await edit(env,chat,messageId,"🎁 <b>تعديل الجائزة #"+pid+"</b>\nالاسم: "+esc(p.title)+"\nالترتيب: "+fmt(p.prize_rank)+"\nعدد الفائزين: "+fmt(p.winner_count)+"\nاختر ما تريد تعديله:",{inline_keyboard:rows});return;
  }
  const prizeField=data.match(/^adm_raffle_prize_edit_(title|description|rank|count)_(\d+)$/);
  if(prizeField){
    if(!admin)return;const pid=Number(prizeField[2]),field=prizeField[1],p=await database(env).prepare("SELECT raffle_id FROM raffle_prizes WHERE id=?").bind(pid).first();if(!p)return;
    await setState(env,id,"admin_raffle_prize_edit_field",{raffle_id:Number(p.raffle_id),prize_id:pid,field});
    const labels={title:"اسم الجائزة",description:"وصف الجائزة",rank:"ترتيب الجائزة من 1 إلى 100",count:"عدد الفائزين من 1 إلى 100"};
    await edit(env,chat,messageId,"✏️ <b>"+labels[field]+"</b>\nأرسل القيمة الجديدة فقط.",{inline_keyboard:[[{text:"❌ إلغاء",callback_data:"adm_raffle_edit_cancel_"+p.raffle_id}]]});return;
  }
  const editMenu=data.match(/^adm_raffle_edit_menu_(\d+)$/);
  if(editMenu){
    if(!admin)return;const rid=Number(editMenu[1]),r=await database(env).prepare("SELECT status,prevent_repeat_winners FROM raffles WHERE id=?").bind(rid).first();
    if(!r||!["draft","published"].includes(r.status)||await raffleHasFinalDraw(env,rid)){await edit(env,chat,messageId,"⚠️ التعديل متاح قبل تثبيت السحب فقط.",(await raffleCampaignView(env,rid))?.keyboard);return;}
    const rows=[
      [{text:"✏️ العنوان",callback_data:"adm_raffle_edit_title_"+rid},{text:"✏️ الوصف",callback_data:"adm_raffle_edit_description_"+rid}],
      [{text:"✏️ سعر التذكرة",callback_data:"adm_raffle_edit_price_"+rid},{text:"✏️ الحد الإجمالي",callback_data:"adm_raffle_edit_total_"+rid}],
      [{text:"✏️ حد اللاعب",callback_data:"adm_raffle_edit_per_user_"+rid},...(r.status==="draft"?[{text:"✏️ قناة الإعلان",callback_data:"adm_raffle_edit_channel_"+rid}]:[])],
      [{text:(Number(r.prevent_repeat_winners??1)===1?"🟢 منع تكرار الفائز: مفعّل":"🔴 منع تكرار الفائز: متوقف"),callback_data:"adm_raffle_unique_winners_"+rid}],
      [{text:"⬅️ رجوع",callback_data:"adm_raffle_view_"+rid}]
    ];
    await edit(env,chat,messageId,"🛠 <b>تعديل بيانات المسابقة #"+rid+"</b>\nاختر حقلاً واحداً في كل مرة. التذاكر والمشتريات السابقة محفوظة، والسعر الجديد يطبق على المشتريات القادمة.",{inline_keyboard:rows});return;
  }
  const uniqueWinnersToggle=data.match(/^adm_raffle_unique_winners_(\d+)$/);
  if(uniqueWinnersToggle){
    if(!admin)return;const rid=Number(uniqueWinnersToggle[1]),row=await database(env).prepare("SELECT status,prevent_repeat_winners FROM raffles WHERE id=?").bind(rid).first();
    if(!row||!["draft","published"].includes(row.status)||await raffleHasFinalDraw(env,rid)){await edit(env,chat,messageId,"⚠️ لا يمكن تغيير إعداد الفائزين بعد تثبيت السحب.",(await raffleCampaignView(env,rid))?.keyboard);return;}
    const next=Number(row.prevent_repeat_winners??1)===1?0:1;
    await database(env).prepare("UPDATE raffles SET prevent_repeat_winners=? WHERE id=? AND status IN ('draft','published') AND NOT EXISTS(SELECT 1 FROM raffle_draws WHERE raffle_id=? AND status='finalized')").bind(next,rid,rid).run();
    await database(env).prepare("INSERT INTO raffle_audit(raffle_id,admin_id,action,private_details) VALUES(?,?,?,?)").bind(rid,String(id),"unique_winner_setting_updated",JSON.stringify({enabled:next})).run();
    const v=await raffleCampaignView(env,rid);await edit(env,chat,messageId,"✅ تم "+(next?"تفعيل منع تكرار الفائزين. لن يفوز المشترك بأكثر من جائزة واحدة.":"إيقاف منع تكرار الفائزين. يمكن للمشترك الفوز بأكثر من جائزة.")+"\n\n"+v.text,v.keyboard);return;
  }
  const editField=data.match(/^adm_raffle_edit_(title|description|price|total|per_user|channel)_(\d+)$/);
  if(editField){
    if(!admin)return;const field=editField[1],rid=Number(editField[2]),r=await database(env).prepare("SELECT status FROM raffles WHERE id=?").bind(rid).first();
    if(!r||!["draft","published"].includes(r.status)||await raffleHasFinalDraw(env,rid))return;
    const labels={title:"العنوان",description:"الوصف",price:"سعر التذكرة بالنقاط",total:"الحد الإجمالي للتذاكر",per_user:"حد التذاكر لكل لاعب",channel:"معرف القناة مثل @MyChannel"};
    await setState(env,id,"admin_raffle_edit_field",{raffle_id:rid,field});
    await edit(env,chat,messageId,"✏️ <b>تعديل "+labels[field]+"</b>\nأرسل القيمة الجديدة فقط. لن تتغير سجلات التذاكر والمشتريات السابقة.",{inline_keyboard:[[{text:"❌ إلغاء",callback_data:"adm_raffle_edit_cancel_"+rid}]]});return;
  }
  const editCancel=data.match(/^adm_raffle_edit_cancel_(\d+)$/);
  if(editCancel){if(!admin)return;await clearState(env,id);const v=await raffleCampaignView(env,Number(editCancel[1]));await edit(env,chat,messageId,"تم إلغاء التعديل دون تغيير.\n\n"+(v?.text||""),v?.keyboard);return;}
  const visMenu=data.match(/^adm_raffle_visibility_menu_(\d+)$/);
  if(visMenu){
    if(!admin)return;const rid=Number(visMenu[1]),r=await database(env).prepare("SELECT status FROM raffles WHERE id=?").bind(rid).first();
    if(!r||!["draft","published"].includes(r.status)||await raffleHasFinalDraw(env,rid))return;
    const v=await raffleCampaignView(env,rid),x=v.raffle;
    const cfg=raffleAnnouncementConfig(v.raffle),rows=[];
    for(const key of RAFFLE_VIS_KEYS)rows.push([{text:(cfg.visibility[key]?"🟢 ":"🔴 ")+RAFFLE_VIS_LABELS[key],callback_data:"adm_raffle_visibility_"+key+"_"+rid}]);
    rows.push([{text:"🟢 تفعيل الكل",callback_data:"adm_raffle_visibility_all_on_"+rid},{text:"🔴 تعطيل الكل",callback_data:"adm_raffle_visibility_all_off_"+rid}]);
    rows.push([{text:"♻️ استعادة الافتراضي",callback_data:"adm_raffle_visibility_defaults_"+rid}]);
    rows.push([{text:"👁 معاينة التغييرات",callback_data:"adm_raffle_visibility_preview_"+rid}]);
    rows.push([{text:"📝 تعديل قالب الإعلان",callback_data:"adm_raffle_template_"+rid},{text:"✏️ تعديل النص الإضافي",callback_data:"adm_raffle_footer_"+rid}]);
    rows.push([{text:"⬅️ رجوع",callback_data:"adm_raffle_view_"+rid}]);
    await edit(env,chat,messageId,"🎛 <b>التحكم بعناصر إعلان المسابقة</b>\nكل عنصر مستقل ويمكن تشغيله أو إخفاؤه.",{inline_keyboard:rows});return;
  }
    const rp=data.match(/^adm_raffle_prize_(\d+)$/);
  if(rp){if(!admin)return;const rid=Number(rp[1]);const r=await database(env).prepare("SELECT status FROM raffles WHERE id=?").bind(rid).first();if(!r||r.status!=="draft")return;const d={raffle_id:rid,prizes:[],current_prize:{}};await setState(env,id,"admin_raffle_wizard_prize_rank",d);const v=raffleWizardView("prize_rank",d);await edit(env,chat,messageId,v.text,v.keyboard);return;}
  const rvis=data.match(/^adm_raffle_visibility_([a-z_]+)_(\d+)$/);
  if(rvis){
    if(!admin)return;
    const rid=Number(rvis[2]),action=rvis[1],row=await database(env).prepare("SELECT * FROM raffles WHERE id=?").bind(rid).first();
    if(!row||!["draft","published"].includes(row.status)||await raffleHasFinalDraw(env,rid)){await edit(env,chat,messageId,"⚠️ لا يمكن تعديل الإعلان بعد تثبيت السحب.",(await raffleCampaignView(env,rid))?.keyboard);return;}
    const cfg=raffleAnnouncementConfig(row);
    if(action==="all_on"||action==="all_off")for(const k of RAFFLE_VIS_KEYS)cfg.visibility[k]=action==="all_on"?1:0;
    else if(action==="defaults"){cfg.visibility={title:1,description:1,prizes:1,ticket_price:1,total_limit:1,per_user_limit:1,participants:1,tickets_sold:1,multi:0,selection:1,starts:1,ends:1,cta:1,footer:1};cfg.template="";cfg.footer="";}
    else if(action==="preview"){const v=await raffleCampaignView(env,rid);await edit(env,chat,messageId,"👁 <b>معاينة إعلان المسابقة</b>\nلن يُحدّث المنشور قبل التأكيد.\n━━━━━━━━━━━━━━━━━━\n"+raffleAnnouncementText(v.raffle,v.prizes),{inline_keyboard:[[{text:"✅ تأكيد تطبيق الإعلان",callback_data:"adm_raffle_visibility_confirm_"+rid}],[{text:"⬅️ العودة للتحكم",callback_data:"adm_raffle_visibility_menu_"+rid}]]});return;}
    else if(action==="confirm"){const v=await raffleCampaignView(env,rid);if(v.raffle.status==="published"){const pub=await refreshRaffleAnnouncement(env,rid);if(!pub.ok){await edit(env,chat,messageId,"⚠️ تعذر تعديل المنشور الأصلي. لم أنشئ منشوراً بديلاً لتجنب التكرار.",{inline_keyboard:[[{text:"⬅️ رجوع",callback_data:"adm_raffle_visibility_menu_"+rid}]]});return;}}await database(env).prepare("INSERT INTO raffle_audit(raffle_id,admin_id,action,private_details) VALUES(?,?,?,?)").bind(rid,String(id),"announcement_visibility_confirmed",JSON.stringify(cfg.visibility)).run();await edit(env,chat,messageId,"✅ تم تطبيق إعدادات الإعلان."+(v.raffle.status==="published"?" وتم تحديث المنشور الأصلي.":"")+"\n\n"+v.text,v.keyboard);return;}
    else if(RAFFLE_VIS_KEYS.includes(action))cfg.visibility[action]=cfg.visibility[action]?0:1;
    else return;
    await database(env).prepare("UPDATE raffles SET announcement_template=? WHERE id=? AND status IN ('draft','published') AND NOT EXISTS(SELECT 1 FROM raffle_draws WHERE raffle_id=? AND status='finalized')").bind(packRaffleAnnouncementConfig(cfg),rid,rid).run();
    await database(env).prepare("INSERT INTO raffle_audit(raffle_id,admin_id,action,private_details) VALUES(?,?,?,?)").bind(rid,String(id),"announcement_visibility_staged",action+";"+JSON.stringify(cfg.visibility)).run();
    const v=await raffleCampaignView(env,rid),c=raffleAnnouncementConfig(v.raffle),rows=[];
    for(const k of RAFFLE_VIS_KEYS)rows.push([{text:(c.visibility[k]?"🟢 ":"🔴 ")+RAFFLE_VIS_LABELS[k],callback_data:"adm_raffle_visibility_"+k+"_"+rid}]);
    rows.push([{text:"🟢 تفعيل الكل",callback_data:"adm_raffle_visibility_all_on_"+rid},{text:"🔴 تعطيل الكل",callback_data:"adm_raffle_visibility_all_off_"+rid}]);
    rows.push([{text:"♻️ استعادة الافتراضي",callback_data:"adm_raffle_visibility_defaults_"+rid}]);
    rows.push([{text:"👁 معاينة التغييرات",callback_data:"adm_raffle_visibility_preview_"+rid}]);
    rows.push([{text:"⬅️ رجوع",callback_data:"adm_raffle_view_"+rid}]);
    await edit(env,chat,messageId,"🎛 <b>التحكم الكامل بعناصر الإعلان</b>\n🟢 ظاهر — 🔴 مخفي\nلا تُنشر التغييرات حتى المعاينة والتأكيد.",{inline_keyboard:rows});return;
  }
  const rfooter=data.match(/^adm_raffle_footer_(\d+)$/);
  if(rfooter){if(!admin)return;const rid=Number(rfooter[1]),r=await database(env).prepare("SELECT * FROM raffles WHERE id=?").bind(rid).first();if(!r||!["draft","published"].includes(r.status)||await raffleHasFinalDraw(env,rid))return;await setState(env,id,"admin_raffle_footer",{raffle_id:rid});await edit(env,chat,messageId,"✏️ <b>النص الإضافي للإعلان</b>\nأرسل النص الذي تريد ظهوره أسفل الإعلان. أرسل - لإزالة النص.\nالحد الأقصى 500 حرف.",{inline_keyboard:[[{text:"❌ إلغاء",callback_data:"adm_raffle_edit_cancel_"+rid}]]});return;}
  const rtemplate=data.match(/^adm_raffle_template_(\d+)$/);
  if(rtemplate){
    if(!admin)return;
    const rid=Number(rtemplate[1]),row=await database(env).prepare("SELECT status,announcement_template FROM raffles WHERE id=?").bind(rid).first();
    if(!row||!["draft","published"].includes(row.status)||await raffleHasFinalDraw(env,rid))return;
    await setState(env,id,"admin_raffle_template",{raffle_id:rid});
    await edit(env,chat,messageId,"📝 <b>تعديل نص الإعلان</b>\nأرسل النص كاملاً. يمكنك استخدام المتغيرات:\n<code>{title} {description} {prizes} {ticket_price} {participants} {tickets_sold} {multi_ticket_buyers} {selection_method} {starts_at} {ends_at}</code>\nسيتم عرض النص ككتابة آمنة دون تفسير وسوم HTML. الحد الأقصى 3,500 حرف.",{inline_keyboard:[[{text:"⬅️ رجوع",callback_data:"adm_raffle_view_"+rid}]]});return;
  }
  const mediaMenu=data.match(/^adm_raffle_media_(\d+)$/);
  if(mediaMenu){if(!admin)return;const rid=Number(mediaMenu[1]),r=await database(env).prepare("SELECT status FROM raffles WHERE id=?").bind(rid).first();if(!r||r.status!=="draft")return;const m=await database(env).prepare("SELECT start_file_id,end_file_id,winners_file_id FROM raffle_stage_media WHERE raffle_id=?").bind(rid).first()||{};await edit(env,chat,messageId,"🖼️ <b>صور المسابقة — #"+rid+"</b>\nارفع الصور اختيارياً من هاتفك. تُحفظ كمعرّفات تيليغرام ولا تحتاج إلى GitHub.\n\nالبداية: <b>"+(m.start_file_id?"مرفوعة ✅":"غير مرفوعة")+"</b>\nالانتهاء: <b>"+(m.end_file_id?"مرفوعة ✅":"غير مرفوعة")+"</b>\nالفائزون: <b>"+(m.winners_file_id?"مرفوعة ✅":"غير مرفوعة")+"</b>",{inline_keyboard:[[{text:"🟦 رفع/استبدال البداية",callback_data:"adm_raffle_media_set_start_"+rid},{text:"👁 معاينة",callback_data:"adm_raffle_media_preview_start_"+rid},{text:"🗑 حذف",callback_data:"adm_raffle_media_remove_start_"+rid}],[{text:"🟨 رفع/استبدال الانتهاء",callback_data:"adm_raffle_media_set_end_"+rid},{text:"👁 معاينة",callback_data:"adm_raffle_media_preview_end_"+rid},{text:"🗑 حذف",callback_data:"adm_raffle_media_remove_end_"+rid}],[{text:"🏆 رفع/استبدال الفائزين",callback_data:"adm_raffle_media_set_winners_"+rid},{text:"👁 معاينة",callback_data:"adm_raffle_media_preview_winners_"+rid},{text:"🗑 حذف",callback_data:"adm_raffle_media_remove_winners_"+rid}],[{text:"🗑 حذف الصور الثلاث",callback_data:"adm_raffle_media_clear_"+rid}],[{text:"⬅️ رجوع للمسابقة",callback_data:"adm_raffle_view_"+rid}]]});return;}
  const mediaPreview=data.match(/^adm_raffle_media_preview_(start|end|winners)_(\d+)$/);
  if(mediaPreview){if(!admin)return;const rid=Number(mediaPreview[2]),stage=mediaPreview[1],column={start:"start_file_id",end:"end_file_id",winners:"winners_file_id"}[stage],row=await database(env).prepare("SELECT "+column+" AS file_id FROM raffle_stage_media WHERE raffle_id=?").bind(rid).first();if(!row?.file_id){await answerCallback(env,c,"لا توجد صورة لهذه المرحلة بعد.");return;}await tg(env,"sendPhoto",{chat_id:chat,photo:row.file_id});return;}
  const mediaRemove=data.match(/^adm_raffle_media_remove_(start|end|winners)_(\d+)$/);
  if(mediaRemove){if(!admin)return;const rid=Number(mediaRemove[2]),stage=mediaRemove[1],column={start:"start_file_id",end:"end_file_id",winners:"winners_file_id"}[stage];await database(env).prepare("UPDATE raffle_stage_media SET "+column+"='',updated_at=? WHERE raffle_id=?").bind(now(),rid).run();await database(env).prepare("INSERT INTO raffle_audit(raffle_id,admin_id,action,private_details) VALUES(?,?,?,?)").bind(rid,String(id),"stage_media_removed",stage).run().catch(()=>{});const mm=await database(env).prepare("SELECT start_file_id,end_file_id,winners_file_id FROM raffle_stage_media WHERE raffle_id=?").bind(rid).first()||{};await edit(env,chat,messageId,"🗑️ حُذفت صورة المرحلة.\\nالبداية: "+(mm.start_file_id?"✅":"—")+" | الانتهاء: "+(mm.end_file_id?"✅":"—")+" | الفائزون: "+(mm.winners_file_id?"✅":"—"),{inline_keyboard:[[{text:"🖼️ العودة إلى صور المسابقة",callback_data:"adm_raffle_media_"+rid}]]});return;}
  const mediaSkip=data.match(/^adm_raffle_media_skip_(start|end|winners)_(\d+)$/);
  if(mediaSkip){if(!admin)return;const rid=Number(mediaSkip[2]),stage=mediaSkip[1],next={start:"end",end:"winners",winners:null}[stage],st=await getState(env,id);if(!st||st.state!=="raffle_media_upload"||Number(st.data?.raffle_id)!==rid||!st.data?.wizard_flow)return;if(next){await setState(env,id,"raffle_media_upload",{raffle_id:rid,stage:next,wizard_flow:true});const names={end:"الانتهاء",winners:"الفائزين"};await edit(env,chat,messageId,"⏭️ تم تخطي الصورة.\\n\\n📤 <b>صورة "+names[next]+"</b>\\nأرسل الصورة أو اضغط تخطي.",{inline_keyboard:[[{text:"⏭️ تخطي هذه الصورة",callback_data:"adm_raffle_media_skip_"+next+"_"+rid}],[{text:"❌ إنهاء إعداد الصور",callback_data:"adm_raffle_media_skip_winners_"+rid}]]});}else{await clearState(env,id);const v=await raffleCampaignView(env,rid);await edit(env,chat,messageId,"✅ اكتمل إنشاء المسابقة وإعداد الصور الاختيارية.\\n\\n"+v.text,v.keyboard);}return;}
  const mediaSet=data.match(/^adm_raffle_media_set_(start|end|winners)_(\d+)$/);
  if(mediaSet){if(!admin)return;const rid=Number(mediaSet[2]),r=await database(env).prepare("SELECT status FROM raffles WHERE id=?").bind(rid).first();if(!r||r.status!=="draft")return;await setState(env,id,"raffle_media_upload",{raffle_id:rid,stage:mediaSet[1]});const names={start:"البداية",end:"الانتهاء",winners:"الفائزين"};await edit(env,chat,messageId,"📤 <b>رفع صورة "+names[mediaSet[1]]+"</b>\nأرسل الصورة الآن كصورة عادية (وليس كملف). يمكن استبدالها لاحقاً.",{inline_keyboard:[[{text:"❌ إلغاء",callback_data:"adm_raffle_media_"+rid}]]});return;}
  const mediaClear=data.match(/^adm_raffle_media_clear_(\d+)$/);
  if(mediaClear){if(!admin)return;const rid=Number(mediaClear[1]);await database(env).prepare("DELETE FROM raffle_stage_media WHERE raffle_id=?").bind(rid).run();await database(env).prepare("INSERT INTO raffle_audit(raffle_id,admin_id,action,private_details) VALUES(?,?,?,?)").bind(rid,String(id),"stage_media_cleared","all stages").run().catch(()=>{});const v=await raffleCampaignView(env,rid);await edit(env,chat,messageId,"🗑️ تم حذف صور مراحل المسابقة.\n\n"+v.text,v.keyboard);return;}
  const rprev=data.match(/^adm_raffle_preview_(\d+)$/);
  if(rprev){if(!admin)return;const rid=Number(rprev[1]),v=await raffleCampaignView(env,Number(rprev[1]));if(!v||v.raffle.status!=="draft")return;if(!v.prizes.length){await edit(env,chat,messageId,"⚠️ أضف جائزة واحدة على الأقل قبل المعاينة.",v.keyboard);return;}const plannedWinners=v.prizes.reduce((sum,p)=>sum+Number(p.winner_count||0),0);if(plannedWinners<1||plannedWinners>Number(v.raffle.max_tickets_total)){await edit(env,chat,messageId,"⚠️ مجموع الفائزين يجب أن يكون أكبر من صفر وألا يتجاوز الحد الأقصى لتذاكر المسابقة.",v.keyboard);return;}await database(env).prepare("UPDATE raffles SET announcement_previewed_at=?,announcement_status='previewed' WHERE id=? AND status='draft'").bind(now(),rid).run();await edit(env,chat,messageId,"👁 <b>معاينة الإعلان — لم يُنشر بعد</b>\n━━━━━━━━━━━━━━━━━━\n"+raffleAnnouncementText(v.raffle,v.prizes),{inline_keyboard:[[{text:"📢 نشر الإعلان",callback_data:"adm_raffle_publish_"+rid,style:"success"}],[{text:"⬅️ رجوع",callback_data:"adm_raffle_view_"+rid}]]});return;}
  const rpub=data.match(/^adm_raffle_publish_(\d+)$/);
  if(rpub){
    if(!admin)return;
    const rid=Number(rpub[1]),v=await raffleCampaignView(env,Number(rpub[1]));
    if(!v||v.raffle.status!=="draft"||v.raffle.announcement_status!=="previewed"||!v.raffle.announcement_previewed_at||!v.prizes.length){await edit(env,chat,messageId,"⚠️ لا يمكن النشر قبل إضافة الجوائز وحفظ المعاينة.",v?.keyboard||(await raffleAdminView(env)).keyboard);return;}
    if(!Number.isFinite(Date.parse(v.raffle.starts_at||""))||!Number.isFinite(Date.parse(v.raffle.ends_at||""))||Date.parse(v.raffle.ends_at)<=Date.parse(v.raffle.starts_at)||!v.raffle.channel_id){await edit(env,chat,messageId,"⚠️ مواعيد المسابقة أو معرف القناة غير صالح.",v.keyboard);return;}
    const claimed=await database(env).prepare("UPDATE raffles SET channel_message_id=-1 WHERE id=? AND status='draft' AND announcement_status='previewed' AND channel_message_id IS NULL").bind(rid).run();
    if(!claimed.meta?.changes){await edit(env,chat,messageId,"⚠️ سبق بدء عملية نشر لهذا الإعلان أو أن حالته تغيرت. راجع القناة وسجل المسابقة قبل أي محاولة أخرى.",v.keyboard);return;}
    try{
      const media=await database(env).prepare("SELECT * FROM raffle_stage_media WHERE raffle_id=?").bind(rid).first();
      let mid=0,mediaMid=null,detailsMid=null;
      if(media && (media.start_file_id||media.end_file_id||media.winners_file_id)){
        const intro=await tg(env,"sendMessage",{chat_id:v.raffle.channel_id,text:"🎟 <b>"+esc(v.raffle.title)+"</b>\n━━━━━━━━━━━━━━━━━━\n🚀 <b>بدأت المسابقة!</b>\nشارك الآن واربح جوائز رائعة من Syria Cash.",parse_mode:"HTML",disable_web_page_preview:true});
        mid=Number(intro?.message_id||0);
        if(media.start_file_id){const imagePost=await tg(env,"sendPhoto",{chat_id:v.raffle.channel_id,photo:media.start_file_id});mediaMid=Number(imagePost?.message_id||0);}
        const details=await tg(env,"sendMessage",{chat_id:v.raffle.channel_id,text:safeHtmlSlice(raffleAnnouncementText(v.raffle,v.prizes),3900),parse_mode:"HTML",disable_web_page_preview:true,reply_markup:await raffleAnnouncementKeyboard(env,v.raffle)});detailsMid=Number(details?.message_id||0);
      }else{const post=await tg(env,"sendMessage",{chat_id:v.raffle.channel_id,text:safeHtmlSlice(raffleAnnouncementText(v.raffle,v.prizes),3900),parse_mode:"HTML",disable_web_page_preview:true,reply_markup:await raffleAnnouncementKeyboard(env,v.raffle)});mid=Number(post?.message_id||0);detailsMid=mid;}
      const saved=await database(env).prepare("UPDATE raffles SET status='published',published_at=?,channel_message_id=?,announcement_status='published' WHERE id=? AND status='draft' AND announcement_status='previewed' AND channel_message_id=-1").bind(now(),mid||null,rid).run();
      if(media && (media.start_file_id||media.end_file_id||media.winners_file_id))await database(env).prepare("UPDATE raffle_stage_media SET text_message_id=?,media_message_id=?,details_message_id=?,updated_at=? WHERE raffle_id=?").bind(mid||null,mediaMid,detailsMid,now(),rid).run();
      if(!saved.meta?.changes){await log(env,"raffle_publish_needs_review","raffle_id="+rid+";admin="+id+";message_id="+mid).catch(()=>{});await edit(env,chat,messageId,"⚠️ أُرسل الإعلان لكن تعذّر تأكيد حفظه في قاعدة البيانات. لا تعاود النشر قبل مراجعة القناة.",v.keyboard);return;}
      await log(env,"raffle_announcement_published","raffle_id="+rid+";admin="+id+";message_id="+mid);
      const updated=await raffleCampaignView(env,rid);
      await edit(env,chat,messageId,"✅ تم نشر الإعلان. المبيعات ما زالت مغلقة حتى اكتمال نظام الشراء وتفعيله لاحقاً.\n\n"+updated.text,updated.keyboard);
    }catch(e){await database(env).prepare("UPDATE raffles SET announcement_status='failed' WHERE id=? AND status='draft'").bind(rid).run().catch(()=>{});await log(env,"raffle_announcement_failed","raffle_id="+rid+";admin="+id+";error="+String(e?.message||e).slice(0,200)).catch(()=>{});await edit(env,chat,messageId,"⚠️ تعذّر تأكيد النشر. راجع القناة قبل إعادة المحاولة لتجنب التكرار.\n"+esc(String(e?.message||e).slice(0,200)),v.keyboard);}
    return;
  }

  if (data === "adm_panel") {
    await clearState(env, id);
    await edit(env, chat, messageId, "🛠 <b>لوحة إدارة Syria Cash</b>\nاختر الإجراء:", await adminKeyboard(env));
    return;
  }

  if(data==="adm_user_ui"){if(!admin)return;const v=await adminUserUiView(env);await edit(env,chat,messageId,v.text,v.keyboard);return;}
  const uiToggle=data.match(/^adm_user_ui_toggle_(ui_my_prizes_visible|ui_points_wallet_visible|ui_raffles_visible)$/);
  if(uiToggle){if(!admin)return;const key=uiToggle[1],current=(await setting(env,key,"1"))==="1",next=current?"0":"1";await putSetting(env,key,next);await log(env,"admin_user_ui_visibility_changed","setting="+key+";visible="+next+";admin="+id);const v=await adminUserUiView(env);await edit(env,chat,messageId,v.text,v.keyboard);return;}

  const adminSections = {
    adm_section_reports: ["reports", "📊 الإحصائيات والسجلات"],
    adm_section_users: ["users", "👥 إدارة المستخدمين"],
    adm_section_sham: ["sham", "💱 الصرافة وشام كاش"],
    adm_section_rates: ["rates", "💹 الأسعار والعملات والذهب"],
    adm_section_ads: ["ads", "📢 الإعلانات الممولة"],
    adm_section_bots: ["bots", "🤖 إدارة البوتات"],
    adm_section_support: ["support", "🔔 التنبيهات ورسائل الدعم"],
    adm_section_settings: ["settings", "⚙️ إعدادات البوت"],
    adm_section_data: ["data", "🗑️ تصفير بيانات البوت"],
    adm_section_points: ["points", "⭐ إدارة النقاط"],
    adm_section_raffles: ["raffles", "🎟 إدارة المسابقات"]
  };
  if (adminSections[data]) {
    await clearState(env, id);
    const [section, title] = adminSections[data];
    await edit(env, chat, messageId, `🛠 <b>${title}</b>\nاختر الإجراء المطلوب:`, await adminSectionKeyboard(env, section));
    return;
  }

  if (data === "adm_users") {
    await clearState(env, id);
    const view = await adminUsersView(env);
    await edit(env, chat, messageId, view.text, view.keyboard);
    return;
  }

  if (data === "adm_ban_prompt") {
    await setState(env, id, "admin_ban_user");
    await edit(env, chat, messageId, "🚫 <b>حظر مستخدم</b>\nأرسل معرف المستخدم (والسبب اختيارياً):\n<code>معرف_المستخدم | السبب</code>\nمثال: <code>123456789 | مخالفة</code>", {
      inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_users" }]]
    });
    return;
  }

  if (data === "adm_unban_prompt") {
    await setState(env, id, "admin_unban_user");
    await edit(env, chat, messageId, "♻️ <b>رفع الحظر عن مستخدم</b>\nأرسل معرف المستخدم (Telegram ID):", {
      inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_users" }]]
    });
    return;
  }

  if (data === "adm_rm_user_prompt") {
    await setState(env, id, "admin_remove_user");
    await edit(env, chat, messageId, "🗑 <b>إزالة مستخدم نهائياً</b>\nأرسل معرف المستخدم (Telegram ID) لإزالته وحذف حالته وتنبيهاته:", {
      inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_users" }]]
    });
    return;
  }

  if (data.startsWith("adm_ban_confirm_")) {
    const targetId = data.slice("adm_ban_confirm_".length);
    if (!/^\d+$/.test(targetId)) return;
    await edit(
      env,
      chat,
      messageId,
      `⚠️ <b>تأكيد حظر المستخدم</b>\nهل أنت متأكد من حظر المستخدم <code>${esc(targetId)}</code>؟\nيمكنك أيضاً إرسال <code>${esc(targetId)} | السبب</code> لتحديد سبب مخصص.`,
      {
        inline_keyboard: [
          [
            { text: "🚫 تأكيد الحظر الآن", callback_data: `adm_ban_${targetId}` },
            { text: "⬅️ إلغاء", callback_data: "adm_users" }
          ]
        ]
      }
    );
    return;
  }

  if (data.startsWith("adm_ban_")) {
    const targetId = data.slice("adm_ban_".length);
    const res = await banUser(env, targetId, "محظور من قبل الإدارة");
    const view = await adminUsersView(env);
    const prefix = res.ok ? `🚫 تم حظر المستخدم <code>${esc(targetId)}</code>.\n\n` : `⚠️ ${esc(res.error)}\n\n`;
    await edit(env, chat, messageId, prefix + view.text, view.keyboard);
    return;
  }

  if (data.startsWith("adm_unban_")) {
    const targetId = data.slice("adm_unban_".length);
    const res = await unbanUser(env, targetId);
    const view = await adminUsersView(env);
    const prefix = res.ok ? `♻️ تم رفع الحظر عن <code>${esc(targetId)}</code>.\n\n` : `⚠️ ${esc(res.error)}\n\n`;
    await edit(env, chat, messageId, prefix + view.text, view.keyboard);
    return;
  }

  if (data.startsWith("adm_rm_user_")) {
    const targetId = data.slice("adm_rm_user_".length);
    const res = await removeUser(env, targetId);
    const view = await adminUsersView(env);
    const prefix = res.ok ? `🗑 تمت إزالة المستخدم <code>${esc(targetId)}</code>.\n\n` : `⚠️ ${esc(res.error)}\n\n`;
    await edit(env, chat, messageId, prefix + view.text, view.keyboard);
    return;
  }

  if (data === "adm_features") {
    const view = await adminFeaturesView(env);
    await edit(env, chat, messageId, view.text, view.keyboard);
    return;
  }

  if (data.startsWith("adm_feat_tog_")) {
    const key = data.slice("adm_feat_tog_".length);
    if (!FEATURES[key]) return;
    if (key === "referrals") {
      const current = (await setting(env, "feat_referrals", "0")) === "1";
      const next = current ? "0" : "1";
      const token = crypto.randomUUID().replace(/-/g, "");
      await setState(env, id, "admin_referral_toggle_review", { token, current, next });
      await edit(env, chat, messageId,
        "⚠️ <b>مراجعة تغيير حالة الإحالات</b>\nالحالة الحالية: <b>" + (current ? "مفعّلة" : "متوقفة") +
        "</b>\nالحالة بعد التأكيد: <b>" + (next === "1" ? "مفعّلة" : "متوقفة") +
        "</b>\n\nلن يتغير الإعداد قبل التأكيد النهائي.",
        { inline_keyboard: [[{ text: "✅ تأكيد", callback_data: "adm_ref_toggle_confirm_" + token }],
          [{ text: "❌ إلغاء", callback_data: "adm_ref_toggle_cancel_" + token }]] });
      return;
    }
    const current = await isFeatureEnabled(env, key);
    const next = current ? "0" : "1";
    const token = crypto.randomUUID().replace(/-/g, "");
    await setState(env, id, "admin_feature_toggle_review", { token, key, current, next });
    await edit(env, chat, messageId,
      "⚠️ <b>مراجعة تغيير الميزة</b>\n━━━━━━━━━━━━━━━━━━\nالميزة: <b>" + esc(FEATURES[key][0]) +
      "</b>\nالحالة الحالية: <b>" + (current ? "مفعّلة" : "متوقفة") +
      "</b>\nالحالة بعد التأكيد: <b>" + (next === "1" ? "مفعّلة" : "متوقفة") +
      "</b>\n\nلن يتغير أي إعداد قبل التأكيد النهائي.",
      { inline_keyboard: [[{ text: "✅ تأكيد التغيير", callback_data: "adm_feat_confirm_" + token }],
        [{ text: "❌ إلغاء", callback_data: "adm_feat_cancel_" + token }]] });
    return;
  }

  if (data.startsWith("adm_feat_cancel_")) {
    if (!admin) return;
    const token = data.slice("adm_feat_cancel_".length);
    const st = await getState(env, id);
    if (!st || st.state !== "admin_feature_toggle_review" || st.data?.token !== token) return;
    await clearState(env, id);
    const view = await adminFeaturesView(env);
    await edit(env, chat, messageId, "تم إلغاء التغيير. لم تتغير حالة الميزة.\n\n" + view.text, view.keyboard);
    return;
  }

  if (data.startsWith("adm_feat_confirm_")) {
    if (!admin) return;
    const token = data.slice("adm_feat_confirm_".length);
    const st = await getState(env, id);
    const key = st?.data?.key;
    if (!st || st.state !== "admin_feature_toggle_review" || st.data?.token !== token ||
        !key || !FEATURES[key] || key === "referrals") {
      await edit(env, chat, messageId, "⚠️ انتهت صلاحية التأكيد أو أن الزر قديم. افتح لوحة الميزات وابدأ من جديد.",
        { inline_keyboard: [[{ text: "⬅️ لوحة الميزات", callback_data: "adm_features" }]] });
      return;
    }
    const current = await isFeatureEnabled(env, key);
    const next = String(st.data?.next);
    if (current !== Boolean(st.data?.current) || !["0", "1"].includes(next) ||
        next === (current ? "1" : "0")) {
      await clearState(env, id);
      await edit(env, chat, messageId, "⚠️ تغيرت حالة الميزة أو بيانات التأكيد غير صالحة. لم يتم تطبيق أي تغيير.",
        { inline_keyboard: [[{ text: "⬅️ لوحة الميزات", callback_data: "adm_features" }]] });
      return;
    }
    await putSetting(env, FEATURES[key][2], next);
    await clearState(env, id);
    await log(env, "feature_toggle", key + "=" + next + ";admin=" + id);
    const view = await adminFeaturesView(env);
    await edit(env, chat, messageId, "✅ تم تحديث حالة الميزة.\n\n" + view.text, view.keyboard);
    return;
  }

  if (data === "adm_feat_all_1" || data === "adm_feat_all_0") {
    if (!admin) return;
    const next = data.endsWith("_1") ? "1" : "0";
    const keys = Object.keys(FEATURES).filter(k => k !== "referrals");
    const snapshot = {};
    for (const key of keys) snapshot[key] = await isFeatureEnabled(env, key);
    const enabledCount = Object.values(snapshot).filter(Boolean).length;
    const disabledCount = keys.length - enabledCount;
    const token = crypto.randomUUID().replace(/-/g, "");
    await setState(env, id, "admin_feature_bulk_review", { token, next, snapshot });
    await edit(env, chat, messageId,
      "⚠️ <b>مراجعة التغيير الجماعي للميزات</b>\n━━━━━━━━━━━━━━━━━━\nعدد الميزات: <b>" + keys.length +
      "</b>\nالمفعّلة حالياً: <b>" + enabledCount + "</b>\nالمتوقفة حالياً: <b>" + disabledCount +
      "</b>\nالحالة بعد التأكيد: <b>" + (next === "1" ? "تفعيل جميع الميزات المشمولة" : "تعطيل جميع الميزات المشمولة") +
      "</b>\n\nالإحالات مستثناة وتبقى تحت إعداداتها المستقلة. لن يتغير شيء قبل التأكيد النهائي.",
      { inline_keyboard: [[{ text: "✅ تأكيد التغيير الجماعي", callback_data: "adm_feat_all_confirm_" + token }],
        [{ text: "❌ إلغاء", callback_data: "adm_feat_all_cancel_" + token }]] });
    return;
  }

  if (data.startsWith("adm_feat_all_cancel_")) {
    if (!admin) return;
    const token = data.slice("adm_feat_all_cancel_".length);
    const st = await getState(env, id);
    if (!st || st.state !== "admin_feature_bulk_review" || st.data?.token !== token) return;
    await clearState(env, id);
    const view = await adminFeaturesView(env);
    await edit(env, chat, messageId, "تم إلغاء التغيير الجماعي. لم تتغير أي ميزة.\n\n" + view.text, view.keyboard);
    return;
  }

  if (data.startsWith("adm_feat_all_confirm_")) {
    if (!admin) return;
    const token = data.slice("adm_feat_all_confirm_".length);
    const st = await getState(env, id);
    if (!st || st.state !== "admin_feature_bulk_review" || st.data?.token !== token) {
      await edit(env, chat, messageId, "⚠️ انتهت صلاحية التأكيد أو أن الزر قديم. لم يتم تغيير أي ميزة.",
        { inline_keyboard: [[{ text: "⬅️ لوحة الميزات", callback_data: "adm_features" }]] });
      return;
    }
    const next = String(st.data?.next);
    const snapshot = st.data?.snapshot;
    const keys = Object.keys(FEATURES).filter(k => k !== "referrals");
    if (!["0", "1"].includes(next) || !snapshot || keys.some(k => typeof snapshot[k] !== "boolean")) {
      await clearState(env, id);
      await edit(env, chat, messageId, "⚠️ بيانات المراجعة غير صالحة. لم يتم تغيير أي ميزة.",
        { inline_keyboard: [[{ text: "⬅️ لوحة الميزات", callback_data: "adm_features" }]] });
      return;
    }
    for (const key of keys) {
      if ((await isFeatureEnabled(env, key)) !== snapshot[key]) {
        await clearState(env, id);
        await edit(env, chat, messageId, "⚠️ تغيرت حالة إحدى الميزات منذ بدء المراجعة. لم يتم تطبيق التغيير الجماعي؛ ابدأ من جديد.",
          { inline_keyboard: [[{ text: "⬅️ لوحة الميزات", callback_data: "adm_features" }]] });
        return;
      }
    }
    await database(env).batch(keys.map(key =>
      database(env).prepare(
        "INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at"
      ).bind(FEATURES[key][2], next, now())
    ));
    SETTINGS_CACHE.clear();
    await clearState(env, id);
    await log(env, "feature_toggle_all", "all=" + next + ";count=" + keys.length + ";admin=" + id);
    const view = await adminFeaturesView(env);
    await edit(env, chat, messageId, "✅ تم تطبيق التغيير الجماعي على الميزات المشمولة.\n\n" + view.text, view.keyboard);
    return;
  }

  if (data === "adm_stats") {
    await edit(env, chat, messageId, "📊 <b>الإحصائيات</b>\n━━━━━━━━━━━━━━━━━━\nاختر الفترة الزمنية لعرض الإحصائيات.", adminPeriodKeyboard("stats"));
    return;
  }
  if (/^adm_stats_period_(today|week|month|year|all)$/.test(data)) {
    const period=data.slice("adm_stats_period_".length);
    await edit(env, chat, messageId, await adminStats(env, false, period), adminPeriodKeyboard("stats"));
    return;
  }

  if (data === "adm_ad_stats") {
    const view = await adminAdStatsView(env);
    await edit(env, chat, messageId, view.text, view.keyboard);
    return;
  }

  if (data === "adm_ad_delete_menu") {
    const view = await adminAdDeleteMenuView(env);
    await edit(env, chat, messageId, view.text, view.keyboard);
    return;
  }

  if (data.startsWith("adm_del_ad_")) {
    const adId = Number(data.slice("adm_del_ad_".length));
    if (!Number.isInteger(adId) || adId <= 0) return;
    const ok = await deleteAdRequestCompletely(env, adId);
    const view = await adminAdDeleteMenuView(env);
    const msg = ok ? `✅ تم حذف الإعلان/الطلب #${adId} نهائياً.\n\n` : `⚠️ الإعلان #${adId} غير موجود.\n\n`;
    await edit(env, chat, messageId, msg + view.text, view.keyboard);
    return;
  }

  const resetCategories = {
    logs: { title: "سجلات الإدارة ونشاط المستخدمين", tables: ["admin_logs", "user_activity"] },
    sham: { title: "طلبات وعمليات تصريف شام كاش", tables: ["sham_exchanges"] },
    ads: { title: "طلبات الإعلانات والإعلانات المنشورة وسجلاتها", tables: ["ad_requests", "broadcast_jobs"] },
    users: { title: "بيانات المستخدمين وحالاتهم ومفضلاتهم", tables: ["users", "user_states", "user_favorite_services"], keepAdmins: true },
    alerts: { title: "تنبيهات الأسعار", tables: ["price_alerts"] },
    support: { title: "رسائل الدعم", tables: ["support_messages"] },
    broadcast: { title: "مهام الإذاعة وسجلات الإرسال", tables: ["broadcast_jobs", "broadcast_deliveries"] },
    market: { title: "أسعار العملات والذهب المخزنة", tables: ["exchange_rates", "gold_prices", "gold_ounce"] },
    receipts: { title: "رموز الإيصالات وملفاتها المؤقتة وروابط المشاركة", tables: ["receipt_tokens", "receipt_downloads", "whatsapp_share_links"] },
    raffles: { title: "بيانات المسابقات والتذاكر والفائزين وسجلاتها", tables: ["raffle_audit", "raffle_winners", "raffle_draws", "raffle_participants", "raffle_tickets", "raffle_purchases", "raffle_prizes", "raffles"] }
  };
  if (data.startsWith("adm_data_confirm_")) {
    if (!admin) return;
    const key = data.slice("adm_data_confirm_".length);
    const item = resetCategories[key];
    if (!item) return;
    if (key === "raffles") {
      const pending = await database(env).prepare("SELECT id FROM raffle_purchases WHERE status='pending' LIMIT 1").first();
      if (pending) {
        await edit(env, chat, messageId, "⛔ لا يمكن تصفير المسابقات الآن. يوجد طلب شراء تذكرة معلّق رقم #" + fmt(pending.id) + ". عالج الطلب أولاً ثم أعد المحاولة.", await adminSectionKeyboard(env, "data"));
        return;
      }
      const active = await database(env).prepare("SELECT id,title FROM raffles WHERE status='published' AND (ends_at IS NULL OR ends_at > ?) ORDER BY id LIMIT 1").bind(now()).first();
      if (active) {
        await edit(env, chat, messageId, "⛔ لا يمكن تصفير المسابقات الآن. توجد حملة ما زالت مبيعاتها مفتوحة أو لم يحدد موعد إغلاقها: <b>" + esc(active.title) + "</b> (#" + fmt(active.id) + "). انتظر إغلاق المبيعات ثم أعد المحاولة.", await adminSectionKeyboard(env, "data"));
        return;
      }
      const token = crypto.randomUUID().replace(/-/g, "");
      await setState(env, id, "admin_raffle_reset_confirm", { token });
      await edit(env, chat, messageId,
        "⚠️ <b>تأكيد تصفير جميع بيانات المسابقات</b>\n━━━━━━━━━━━━━━━━━━\nسيتم حذف المسابقات والجوائز والتذاكر والمشاركين والفائزين وعمليات الشراء وسجلات تدقيق المسابقات نهائياً.\n\nلن تتغير أرصدة النقاط أو سجل النقاط المالي (points_ledger)، ولن تُحذف إعدادات البوت أو بيانات الأقسام الأخرى.\n\nلا يمكن التراجع عن هذا الإجراء. هل تؤكد؟",
        { inline_keyboard: [
          [{ text: "🗑️ تأكيد تصفير المسابقات", callback_data: "adm_data_execute_raffles_" + token }],
          [{ text: "❌ إلغاء", callback_data: "adm_data_cancel_raffles_" + token, style: "danger" }]
        ] });
      return;
    }
    await edit(
      env,
      chat,
      messageId,
      "⚠️ <b>تأكيد تصفير البيانات</b>\n━━━━━━━━━━━━━━━━━━\nسيتم حذف بيانات: <b>" + esc(item.title) + "</b>.\nلن تتأثر بقية أقسام البوت أو إعداداته.\nهذا الإجراء نهائي ولا يمكن التراجع عنه.\n\nهل أنت متأكد من المتابعة؟",
      {
        inline_keyboard: [
          [{ text: "🗑️ تأكيد التصفير", callback_data: "adm_data_execute_" + key }],
          [{ text: "❌ إلغاء والعودة", callback_data: "adm_section_data", style: "danger" }]
        ]
      }
    );
    return;
  }
  if (data.startsWith("adm_data_cancel_raffles_")) {
    if (!admin) return;
    const token = data.slice("adm_data_cancel_raffles_".length);
    const st = await getState(env, id);
    if (!st || st.state !== "admin_raffle_reset_confirm" || st.data?.token !== token) return;
    await clearState(env, id);
    await edit(env, chat, messageId, "تم إلغاء تصفير المسابقات. لم يتم حذف أي بيانات.", await adminSectionKeyboard(env, "data"));
    return;
  }

  if (data.startsWith("adm_data_execute_raffles_")) {
    if (!admin) return;
    const token = data.slice("adm_data_execute_raffles_".length);
    const st = await getState(env, id);
    if (!st || st.state !== "admin_raffle_reset_confirm" || st.data?.token !== token) {
      await edit(env, chat, messageId, "⚠️ انتهت صلاحية تأكيد التصفير أو أن الزر قديم. ابدأ العملية من جديد.", await adminSectionKeyboard(env, "data"));
      return;
    }
    const pending = await database(env).prepare("SELECT id FROM raffle_purchases WHERE status='pending' LIMIT 1").first();
    if (pending) {
      await clearState(env, id);
      await edit(env, chat, messageId, "⛔ أُلغي التصفير لوجود طلب شراء معلّق رقم #" + fmt(pending.id) + ". عالج الطلب ثم ابدأ من جديد.", await adminSectionKeyboard(env, "data"));
      return;
    }
    const active = await database(env).prepare("SELECT id,title FROM raffles WHERE status='published' AND (ends_at IS NULL OR ends_at > ?) ORDER BY id LIMIT 1").bind(now()).first();
    if (active) {
      await clearState(env, id);
      await edit(env, chat, messageId, "⛔ أُلغي التصفير لأن مبيعات الحملة ما زالت مفتوحة أو لا يوجد موعد إغلاق: <b>" + esc(active.title) + "</b> (#" + fmt(active.id) + "). انتظر إغلاق المبيعات ثم ابدأ من جديد.", await adminSectionKeyboard(env, "data"));
      return;
    }
    try {
      await database(env).batch([
        database(env).prepare("DELETE FROM raffle_audit"),
        database(env).prepare("DELETE FROM raffle_winners"),
        database(env).prepare("DELETE FROM raffle_draws"),
        database(env).prepare("DELETE FROM raffle_participants"),
        database(env).prepare("DELETE FROM raffle_tickets"),
        database(env).prepare("DELETE FROM raffle_purchases"),
        database(env).prepare("DELETE FROM raffle_prizes"),
        database(env).prepare("DELETE FROM raffles")
      ]);
    } catch (e) {
      console.error("raffle data reset failed", e);
      await clearState(env, id);
      await edit(env, chat, messageId, "❌ فشل تصفير بيانات المسابقات. لم يتم حذف البيانات بشكل مؤكد؛ تحقق من قاعدة البيانات ثم أعد المحاولة.", await adminSectionKeyboard(env, "data"));
      return;
    }
    await clearState(env, id);
    await log(env, "data_reset", "section=raffles;admin=" + id);
    await edit(env, chat, messageId, "✅ تم تصفير بيانات المسابقات المنتهية بنجاح. بقيت أرصدة النقاط وسجلاتها المالية وإعدادات البوت دون تغيير.", await adminSectionKeyboard(env, "data"));
    return;
  }

  if (data.startsWith("adm_data_execute_")) {
    if (!admin) return;
    const key = data.slice("adm_data_execute_".length);
    if (key === "raffles") return;
    const item = resetCategories[key];
    if (!item) return;
    if (key === "ads") {
      const ads = await database(env).prepare("SELECT id FROM ad_requests ORDER BY id DESC").all();
      for (const ad of ads.results || []) await deleteAdRequestCompletely(env, Number(ad.id));
    } else if (item.keepAdmins) {
      const ids = getAdminIds(env).map(String);
      if (ids.length) {
        await database(env).prepare("DELETE FROM users WHERE telegram_id NOT IN (" + ids.map(() => "?").join(",") + ")").bind(...ids).run();
      } else { await database(env).prepare("DELETE FROM users").run(); }
      for (const t of item.tables.filter(t => t !== "users")) await database(env).prepare("DELETE FROM " + t).run();
    } else {
      await database(env).batch(item.tables.map(t => database(env).prepare("DELETE FROM " + t)));
    }
    await log(env, "data_reset", "section=" + key);
    await edit(env, chat, messageId, "✅ <b>تم تصفير " + esc(item.title) + " بنجاح.</b>\nبقية بيانات البوت وإعداداته لم تتأثر.", await adminSectionKeyboard(env, "data"));
    return;
  }
  if (data === "adm_reset_db_confirm") {
    await edit(
      env,
      chat,
      messageId,
      "⚠️ <b>تأكيد التصفير الشامل</b>\n━━━━━━━━━━━━━━━━━━\nسيتم حذف البيانات التشغيلية، بما فيها:\n• حسابات المستخدمين ونشاطهم\n• أسعار العملات والذهب المخزنة\n• طلبات الإعلانات وسجلاتها\n• التنبيهات ورسائل الدعم\n• السجلات التشغيلية\n\nستبقى إعدادات البوت والباقات والأسئلة الشائعة وبوتاتي وحسابات الإدارة محفوظة.\n\nهذا الإجراء نهائي ولا يمكن التراجع عنه. هل تريد المتابعة؟",
      {
        inline_keyboard: [
          [{ text: "🔴 تأكيد التصفير الشامل", callback_data: "adm_reset_db_execute" }],
          [{ text: "❌ إلغاء والعودة", callback_data: "adm_panel", style: "danger" }]
        ]
      }
    );
    return;
  }

  if (data === "adm_reset_db_execute") {
    await resetOperationalDatabase(env);
    await edit(
      env,
      chat,
      messageId,
      "✅ <b>تم تصفير البيانات التشغيلية لقواعد البيانات بنجاح.</b>",
      await adminKeyboard(env)
    );
    return;
  }

  if (data === "adm_logs") {
    await edit(env, chat, messageId, "🧾 <b>السجلات</b>\n━━━━━━━━━━━━━━━━━━\nاختر الفترة الزمنية لعرض السجلات.", adminPeriodKeyboard("logs"));
    return;
  }
  if (/^adm_logs_period_(today|week|month|year|all)$/.test(data)) {
    const period=data.slice("adm_logs_period_".length);
    await edit(env, chat, messageId, await adminLogs(env, period), adminPeriodKeyboard("logs"));
    return;
  }

  

  if (data === "adm_fluct_cfg") {
    await setState(env, id, "admin_fluct_cfg");
    const curPct = await setting(env, "fluct_min_pct", "1.0");
    const curCd = await setting(env, "fluct_cooldown_min", "30");
    await edit(
      env,
      chat,
      messageId,
      `⚡ <b>إعدادات نشر تقلب أسعار الصرف</b>\nالنسبة الحالية: <b>${esc(curPct)}%</b> | الفاصل الزمني: <b>${esc(curCd)} دقيقة</b>\n\nأرسل القيم الجديدة بهذا الشكل:\n<code>نسبة_التقلب | دقائق_الانتظار</code>\nمثال: <code>1.5 | 30</code>`,
      { inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_panel" }]] }
    );
    return;
  }

  if (data === "adm_broadcast") {
    await setState(env, id, "admin_broadcast");
    await edit(env, chat, messageId, "📣 أرسل نص الإعلان الآن:", {
      inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_panel" }]]
    });
    return;
  }

  if (data === "adm_sync") {
    const r = await syncSafe(env, true);
    await edit(env, chat, messageId, r.ok ? `✅ تم التحديث: ${r.currencies} عملة و${r.gold} عيار ذهب.` : `❌ ${esc(r.error)}`, await adminKeyboard(env));
    return;
  }

  if (data === "adm_auto" || data === "adm_manual") {
    const mode = data === "adm_auto" ? "auto" : "manual";
    await putSetting(env, "price_mode", mode);
    await log(env, "mode", mode);
    await checkAlerts(env);
    await edit(env, chat, messageId, `تم ضبط الوضع إلى <b>${mode}</b>.`, await adminKeyboard(env));
    return;
  }

  if (data === "adm_setrate") {
    await setState(env, id, "admin_rate");
    await edit(env, chat, messageId, "أرسل بيانات السعر بهذا الشكل:\n\n<code>USD 12000 12500</code>\n\nالترتيب: رمز العملة، سعر الشراء، سعر المبيع.", {
      inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_panel" }]]
    });
    return;
  }

  if (data === "adm_setgold") {
    await setState(env, id, "admin_gold");
    await edit(env, chat, messageId, "أرسل بيانات الذهب بهذا الشكل:\n\n<code>21 1500000</code>\n\nالترتيب: العيار، سعر الغرام بالليرة السورية.", {
      inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_panel" }]]
    });
    return;
  }

  

  if (data === "adm_fsub_edit") {
    await setState(env, id, "admin_fsub_channel");
    const curCh = await setting(env, "force_sub_channel", "@DCo_Sy");
    const curUrl = await setting(env, "force_sub_url", CHANNEL_DEFAULT);
    await edit(
      env,
      chat,
      messageId,
      `📢 <b>تعديل قناة الاشتراك الإجباري</b>\nالحالية: <code>${esc(curCh)}</code>\nالرابط: ${esc(curUrl)}\n\nأرسل المعرف والرابط بهذا الشكل (يجب أن يكون البوت مشرفاً في القناة):\n<code>@ChannelUsername | https://t.me/ChannelUsername</code>`,
      { inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_panel" }]] }
    );
    return;
  }

  if (data === "adm_my_bots") {
    await setState(env, id, "admin_add_bot");
    const view = await adminMyBotsView(env);
    await edit(env, chat, messageId, view.text, view.keyboard);
    return;
  }

  if (data.startsWith("adm_del_bot_")) {
    const botId = Number(data.slice("adm_del_bot_".length));
    if (!Number.isInteger(botId) || botId <= 0) return;
    await database(env).prepare("UPDATE my_bots SET active=0 WHERE id=?").bind(botId).run();
    await log(env, "my_bot_del", `id=${botId}`);
    const view = await adminMyBotsView(env);
    await edit(env, chat, messageId, `✅ تم حذف البوت #${botId}.\n\n` + view.text, view.keyboard);
    return;
  }

  if (data === "adm_bot_dev") {
    await setState(env, id, "admin_bot_dev");
    const cur = await setting(env, "bot_dev_contact", "");
    await edit(
      env,
      chat,
      messageId,
      `🤖 <b>تعديل نص ورابط زر «اطلب صناعة بوت»</b>\nالحالي:\n<i>${esc(cur)}</i>\n\nأرسل النص الجديد مع معرفك أو رابط التواصل:`,
      { inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_panel" }]] }
    );
    return;
  }

  if (data === "adm_sham_link") {
    await setState(env, id, "admin_sham_link");
    const cur = await setting(env, "sham_cash_link", "");
    await edit(
      env,
      chat,
      messageId,
      `🔗 <b>تعديل رابط/حساب شام كاش</b>\nالحالي:\n<code>${esc(cur)}</code>\n\nأرسل رابط شام كاش أو رقم الحساب الجديد:`,
      { inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_panel" }]] }
    );
    return;
  }

  if (data === "adm_sham_config") {
    const fee = await setting(env, "sham_fee_per_100_usd", "1");
    const buy = await setting(env, "sham_buy_margin_pct", "0");
    const sell = await setting(env, "sham_sell_margin_pct", "0");
    await setState(env, id, "admin_sham_config");
    await edit(env, chat, messageId,
      `⚙️ <b>إعدادات الصرافة عبر شام كاش</b>\nالأجور الحالية: ${esc(fee)}$ لكل 100$\nهامش الشراء: ${esc(buy)}%\nهامش المبيع: ${esc(sell)}%\n\nأرسل القيم الجديدة بهذا الترتيب:\n<code>الأجور لكل 100$ | هامش الشراء % | هامش المبيع %</code>\nمثال: <code>1 | 0.5 | 0.5</code>`,
      { inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_panel" }]] });
    return;
  }

  if (data === "adm_sham_reqs" || data.startsWith("adm_sham_list_") || data.startsWith("adm_sham_period_") || data.startsWith("adm_sham_status_")) {
    const validStatuses=["pending","completed","rejected","refund_pending"];
    let status="pending", period="status";
    if(data.startsWith("adm_sham_list_")) {
      const match=data.match(/^adm_sham_list_(pending|completed|rejected|refund_pending)_(today|week|month|year|all)$/);
      if(match){status=match[1];period=match[2];}
    } else if(data.startsWith("adm_sham_period_")) {
      const match=data.match(/^adm_sham_period_(pending|completed|rejected|refund_pending)_(today|week|month|year|all)$/);
      if(match){status=match[1];period=match[2];}
    } else if(data.startsWith("adm_sham_status_")) {
      const requested=data.slice("adm_sham_status_".length);
      status=validStatuses.includes(requested)?requested:"pending";
      period="choose";
    }
    const view=await adminShamRequestsView(env,status,period);
    await edit(env,chat,messageId,view.text,view.keyboard);
    return;
  }

  if (data.startsWith("adm_sham_view_")) {
    if (!admin) return;
    const parts=data.slice("adm_sham_view_".length).split("_");
    const exId=Number(parts[0]), statusToken=parts[1]==="refundpending"?"refund_pending":parts[1], listStatus=["pending","completed","rejected","refund_pending"].includes(statusToken)?statusToken:"pending", listPeriod=["today","week","month","year","all"].includes(parts[2])?parts[2]:"all";
    if (!Number.isInteger(exId) || exId <= 0) return;
    const view = await userOperationDetailView(env, id, "sham", exId, "ar", publicOrigin, true);
    const row = await database(env).prepare("SELECT status,refund_status FROM sham_exchanges WHERE id=?").bind(exId).first();
    const rows = [];
    if (row?.status === "pending") rows.push([
      { text: "اعتماد وإرسال", callback_data: `adm_sham_ok_${exId}`, style: "success" },
      { text: "رفض", callback_data: `adm_sham_no_${exId}`, style: "danger" }
    ]);
    if (row?.status === "rejected" && String(row.refund_status || "").toLowerCase() === "pending") {
      rows.push([
        { text: "إكمال", callback_data: `adm_sham_refund_${exId}`, style: "success" },
        { text: "إلغاء", callback_data: `adm_sham_refund_cancel_${exId}`, style: "danger" }
      ]);
      rows.push([{ text: "العودة إلى سجل طلبات التصريف", callback_data: "adm_sham_status_refund_pending", style: "primary" }]);
    } else {
      if (row?.status === "rejected" && String(row.refund_status || "").toLowerCase() !== "refunded")
        rows.push([{ text: `بدء إعادة المبلغ`, callback_data: `adm_sham_refund_${exId}`, style: "success" }]);
      rows.push([{ text: "العودة إلى سجل طلبات التصريف", callback_data: `adm_sham_list_${listStatus}_${listPeriod}`, style: "primary" }]);
    }
    await edit(env, chat, messageId, view.text, { inline_keyboard: rows });
    return;
  }

  if (data.startsWith("adm_sham_ok_")) {
    const exId=Number(data.slice("adm_sham_ok_".length));
    if(!Number.isInteger(exId)||exId<=0)return;
    await clearState(env,id);
    const row=await database(env).prepare("SELECT * FROM sham_exchanges WHERE id=? AND status='pending'").bind(exId).first();
    if(!row){await edit(env,chat,messageId,"⚠️ الطلب غير موجود أو تمت معالجته مسبقاً.",await adminKeyboard(env));return;}
    const amount=Number(row.expected_receive);
    const amountText=Number.isFinite(amount)&&amount>0?fmt(amount,shamCurrencyDecimals(row.to_currency))+" "+esc(row.to_currency):"غير محدد";
    await edit(env,chat,messageId,
      `💸 <b>الخطوة الأولى: بيانات التحويل</b>\n━━━━━━━━━━━━━━━━━━\n👤 <b>حساب صاحب العملية</b>\n<code>${esc(row.recipient_info||"—")}</code>\n\n💰 <b>المبلغ المطلوب إرساله للزبون</b>\n<b>${amountText}</b>\n\nراجع الحساب والمبلغ جيداً قبل المتابعة.`,
      {inline_keyboard:[
        [{text:"إكمال",callback_data:`adm_sham_step2_${exId}`,style:"success"}],
        [{text:"إلغاء",callback_data:`adm_sham_cancel_${exId}`,style:"danger"}],
        [{text:"رجوع",callback_data:`adm_sham_list_pending_all`}]
      ]});
    return;
  }

  if (data.startsWith("adm_sham_step2_")) {
    const exId=Number(data.slice("adm_sham_step2_".length));
    if(!Number.isInteger(exId)||exId<=0)return;
    const row=await database(env).prepare("SELECT * FROM sham_exchanges WHERE id=? AND status='pending'").bind(exId).first();
    if(!row){await edit(env,chat,messageId,"⚠️ الطلب غير موجود أو تمت معالجته مسبقاً.",await adminKeyboard(env));return;}
    const amount=Number(row.expected_receive);
    if(!Number.isFinite(amount)||amount<=0){await edit(env,chat,messageId,"⚠️ لا يمكن إكمال الطلب لأن مبلغ التحويل المتوقع غير صالح. راجع بيانات العملية.",{inline_keyboard:[[{text:"رجوع",callback_data:`adm_sham_ok_${exId}`}]]});return;}
    await edit(env,chat,messageId,
      `💸 <b>الخطوة الثانية: تأكيد التحويل</b>\n━━━━━━━━━━━━━━━━━━\n👤 الحساب: <code>${esc(row.recipient_info||"—")}</code>\n💰 المبلغ: <b>${fmt(amount,shamCurrencyDecimals(row.to_currency))} ${esc(row.to_currency)}</b>\n\nهل أتممت تحويل هذا المبلغ إلى حساب الزبون فعلياً؟`,
      {inline_keyboard:[
        [{text:"تم التحويل",callback_data:`adm_sham_done_${exId}`,style:"success"}],
        [{text:"إلغاء",callback_data:`adm_sham_cancel_${exId}`,style:"danger"}],
        [{text:"رجوع",callback_data:`adm_sham_ok_${exId}`}]
      ]});
    return;
  }

  if (data.startsWith("adm_sham_cancel_")) {
    const exId=Number(data.slice("adm_sham_cancel_".length));
    if(!Number.isInteger(exId)||exId<=0)return;
    const row=await database(env).prepare("SELECT status FROM sham_exchanges WHERE id=?").bind(exId).first();
    if(!row||row.status!=="pending"){await edit(env,chat,messageId,"⚠️ لم يعد الطلب قيد المراجعة.",await adminKeyboard(env));return;}
    const view=await userOperationDetailView(env,id,"sham",exId,"ar",publicOrigin,true);
    await edit(env,chat,messageId,view.text,{inline_keyboard:[
      [{text:"اعتماد",callback_data:`adm_sham_ok_${exId}`,style:"success"},{text:"رفض",callback_data:`adm_sham_no_${exId}`,style:"danger"}],
      [{text:"العودة إلى سجل طلبات التصريف",callback_data:"adm_sham_list_pending_all"}]
    ]});
    return;
  }

  if (data.startsWith("adm_sham_done_")) {
    const exId=Number(data.slice("adm_sham_done_".length));
    if(!Number.isInteger(exId)||exId<=0)return;
    const row=await database(env).prepare("SELECT expected_receive,to_currency FROM sham_exchanges WHERE id=? AND status='pending'").bind(exId).first();
    if(!row){await edit(env,chat,messageId,"⚠️ الطلب غير موجود أو تمت معالجته مسبقاً.",await adminKeyboard(env));return;}
    const amount=Number(row.expected_receive);
    if(!Number.isFinite(amount)||amount<=0){await edit(env,chat,messageId,"⚠️ مبلغ التحويل غير صالح. لم يتم اعتماد الطلب.",await adminKeyboard(env));return;}
    const res=await processShamDecision(env,exId,"complete",fmt(amount,shamCurrencyDecimals(row.to_currency))+" "+row.to_currency,"",String(id));
    if(!res.ok){await edit(env,chat,messageId,"⚠️ "+esc(res.error),await adminKeyboard(env));return;}
    const view=await adminShamRequestsView(env,"completed","all");
    await edit(env,chat,messageId,"✅ تم تسجيل التحويل واعتماد العملية بنجاح.\n\n"+view.text,view.keyboard);
    return;
  }

  if (data.startsWith("adm_sham_refund_done_")) {
    const exId=Number(data.slice("adm_sham_refund_done_".length));
    if(!Number.isInteger(exId)||exId<=0)return;
    const row=await database(env).prepare("SELECT * FROM sham_exchanges WHERE id=? AND status='rejected' AND refund_status='pending'").bind(exId).first();
    if(!row){await edit(env,chat,messageId,"⚠️ العملية غير موجودة أو تمت معالجة إعادة مبلغها مسبقاً.",await adminKeyboard(env));return;}
    const refundedAt=now();
    const upd=await database(env).prepare("UPDATE sham_exchanges SET refund_status='refunded',refund_completed_at=?,refund_processed_by=? WHERE id=? AND status='rejected' AND refund_status='pending'").bind(refundedAt,String(id),exId).run();
    if(!upd.meta?.changes){await edit(env,chat,messageId,"⚠️ تم تأكيد الاسترداد مسبقاً أو تغيرت حالة العملية.",await adminKeyboard(env));return;}
    await log(env,"sham_exchange_refund",`id=${exId};amount=${row.total_to_send??row.sent_amount};currency=${row.from_currency||row.currency_code}`);
    await send(env,row.telegram_id,`💚 <b>تمت إعادة كامل المبلغ إليك</b>\n━━━━━━━━━━━━━━━━━━\n🧾 رقم العملية: <b>#${exId}</b>\n💰 المبلغ المُعاد بالكامل: <b>${fmt(row.total_to_send??row.sent_amount,shamCurrencyDecimals(row.from_currency||row.currency_code))} ${esc(row.from_currency||row.currency_code)}</b>\n✅ تم إرجاع المبلغ شاملاً أجور التصريف، دون أي اقتطاع.\n🙏 نعتذر عن تعذّر تنفيذ العملية ونشكرك على ثقتك بـ <b>Syria Cash</b>.`).catch(()=>{});
    const v=await adminShamRequestsView(env,"refund_pending","all");
    await edit(env,chat,messageId,`✅ تم تسجيل إعادة كامل المبلغ للعميل في العملية #${exId}.\n\n`+v.text,v.keyboard);
    return;
  }

  if (data.startsWith("adm_sham_refund_step2_")) {
    const exId=Number(data.slice("adm_sham_refund_step2_".length));
    if(!Number.isInteger(exId)||exId<=0)return;
    const row=await database(env).prepare("SELECT * FROM sham_exchanges WHERE id=? AND status='rejected' AND refund_status='pending'").bind(exId).first();
    if(!row){await edit(env,chat,messageId,"⚠️ العملية غير موجودة أو تمت معالجة إعادة مبلغها مسبقاً.",await adminKeyboard(env));return;}
    const amount=Number(row.total_to_send??row.sent_amount), currency=row.from_currency||row.currency_code;
    if(!Number.isFinite(amount)||amount<=0){await edit(env,chat,messageId,"⚠️ مبلغ الإعادة غير صالح. لم يتم تأكيد أي شيء.",await adminKeyboard(env));return;}
    await edit(env,chat,messageId,
      `💸 <b>الخطوة الثانية: تأكيد التحويل</b>\n━━━━━━━━━━━━━━━━━━\n👤 الحساب: <code>${esc(row.recipient_info||"غير مسجل")}</code>\n💰 المبلغ: <b>${fmt(amount,shamCurrencyDecimals(currency))} ${esc(currency)}</b>\n\nهل أتممت تحويل هذا المبلغ إلى الزبون فعلياً؟`,
      {inline_keyboard:[
        [
          {text:"تم التحويل",callback_data:`adm_sham_refund_done_${exId}`,style:"success"},
          {text:"إلغاء",callback_data:`adm_sham_refund_cancel_${exId}`,style:"danger"}
        ],
        [{text:"العودة إلى بيانات التحويل",callback_data:`adm_sham_refund_${exId}`,style:"primary"}]
      ]});
    return;
  }

  if (data.startsWith("adm_sham_refund_cancel_")) {
    const exId=Number(data.slice("adm_sham_refund_cancel_".length));
    if(!Number.isInteger(exId)||exId<=0)return;
    const row=await database(env).prepare("SELECT status,refund_status FROM sham_exchanges WHERE id=?").bind(exId).first();
    if(!row||row.status!=="rejected"||row.refund_status!=="pending"){await edit(env,chat,messageId,"⚠️ لم تعد العملية بانتظار إعادة المبلغ.",await adminKeyboard(env));return;}
    const view=await adminShamRequestsView(env,"refund_pending","choose");
    await edit(env,chat,messageId,view.text,view.keyboard);
    return;
  }

  if (data.startsWith("adm_sham_refund_")) {
    const exId=Number(data.slice("adm_sham_refund_".length));
    if(!Number.isInteger(exId)||exId<=0)return;
    const row=await database(env).prepare("SELECT * FROM sham_exchanges WHERE id=? AND status='rejected' AND refund_status='pending'").bind(exId).first();
    if(!row){await edit(env,chat,messageId,"⚠️ العملية غير موجودة أو تمت معالجة إعادة مبلغها مسبقاً.",await adminKeyboard(env));return;}
    const amount=Number(row.total_to_send??row.sent_amount), currency=row.from_currency||row.currency_code;
    if(!Number.isFinite(amount)||amount<=0){await edit(env,chat,messageId,"⚠️ مبلغ الإعادة غير صالح. لا يمكن بدء التحويل.",await adminKeyboard(env));return;}
    const username=String(row.username||"").trim();
    const customer=username?"@"+esc(username.replace(/^@/,"")):"غير متوفر اسم مستخدم";
    const account=String(row.recipient_info||"").trim();
    await edit(env,chat,messageId,
      `💸 <b>الخطوة الأولى: بيانات التحويل</b>\n━━━━━━━━━━━━━━━━━━\n👤 <b>حساب صاحب العملية</b>\n<code>${esc(account||"غير مسجل في بيانات العملية")}</code>\n🔗 الزبون: <b>${customer}</b>\n\n💰 <b>المبلغ المطلوب إرساله</b>\n<b>${fmt(amount,shamCurrencyDecimals(currency))} ${esc(currency)}</b>\n\nراجع الحساب والمبلغ قبل المتابعة.`,
      {inline_keyboard:[
        [
          {text:"إكمال",callback_data:`adm_sham_refund_step2_${exId}`,style:"success"},
          {text:"إلغاء",callback_data:`adm_sham_refund_cancel_${exId}`,style:"danger"}
        ],
        [{text:"العودة إلى سجل طلبات التصريف",callback_data:"adm_sham_status_refund_pending",style:"primary"}]
      ]});
    return;
  }

  if (data.startsWith("adm_sham_no_")) {
    const exId = Number(data.slice("adm_sham_no_".length));
    if (!Number.isInteger(exId) || exId <= 0) return;
    const res = await processShamDecision(env, exId, "reject", "", "", String(id));
    const view = await adminShamRequestsView(env, res.ok ? "refund_pending" : "pending", "choose");
    const prefix = res.ok ? `❌ تم رفض الطلب #${exId}.\n\n` : `⚠️ ${esc(res.error)}\n\n`;
    await edit(env, chat, messageId, prefix + view.text, view.keyboard);
    return;
  }

  

  if (data === "adm_maint_msg") {
    await setState(env, id, "admin_maint_msg");
    const cur = await setting(env, "maintenance_msg", "البوت قيد الصيانة حالياً، يرجى المحاولة لاحقاً.");
    await edit(
      env,
      chat,
      messageId,
      `✏️ <b>تعديل رسالة الصيانة</b>\nالرسالة الحالية:\n<i>${esc(cur)}</i>\n\nأرسل الرسالة الجديدة الآن:`,
      { inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_panel" }]] }
    );
    return;
  }

  

  if (data === "adm_ad_edit") {
    await setState(env, id, "admin_ad_text");
    const curPromo = await setting(env, "ad_promo_text", "");
    await edit(
      env,
      chat,
      messageId,
      `📝 <b>تعديل النص التحفيزي الثابت للمعلنين</b>\nالنص الحالي:\n<i>${esc(curPromo)}</i>\n\nأرسل النص التحفيزي الجديد الآن:`,
      { inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_panel" }]] }
    );
    return;
  }

  if (data === "adm_ad_plans") {
    await setState(env, id, "admin_ad_plan");
    const view = await adminAdPlansView(env);
    await edit(env, chat, messageId, view.text, view.keyboard);
    return;
  }

  if (data.startsWith("adm_edit_plan_")) {
    const planId = Number(data.slice("adm_edit_plan_".length));
    if (!Number.isInteger(planId) || planId <= 0) return;
    const plan = await database(env).prepare("SELECT * FROM ad_plans WHERE id=? AND active=1").bind(planId).first();
    if (!plan) {
      const view = await adminAdPlansView(env);
      await edit(env, chat, messageId, "⚠️ الباقة غير موجودة أو تم حذفها.\n\n" + view.text, view.keyboard);
      return;
    }
    await setState(env, id, "admin_edit_ad_plan", { plan_id: planId });
    await edit(
      env,
      chat,
      messageId,
      `✏️ <b>تعديل باقة الإعلان #${planId}</b>\n━━━━━━━━━━━━━━━━━━\nالبيانات الحالية:\n• التسمية: <b>${esc(plan.label)}</b>\n• المدة: <b>${plan.duration_hours}</b> ساعة\n• السعر: <b>${esc(plan.price_text)}</b>\n\nأرسل البيانات الجديدة بهذا الشكل:\n<code>التسمية | عدد_الساعات | السعر</code>\nمثال: <code>${esc(plan.label)} | ${plan.duration_hours} | ${esc(plan.price_text)}</code>`,
      { inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_ad_plans" }]] }
    );
    return;
  }

  if (data.startsWith("adm_del_plan_")) {
    const planId = Number(data.slice("adm_del_plan_".length));
    if (!Number.isInteger(planId) || planId <= 0) return;
    await database(env).prepare("UPDATE ad_plans SET active=0 WHERE id=?").bind(planId).run();
    await log(env, "ad_plan_del", `id=${planId}`);
    const view = await adminAdPlansView(env);
    await edit(env, chat, messageId, `✅ تم حذف الباقة #${planId}.\n\n` + view.text, view.keyboard);
    return;
  }

  if (data === "adm_ad_reqs") {
    const view = await adminAdRequestsView(env);
    await edit(env, chat, messageId, view.text, view.keyboard);
    return;
  }

  if (data.startsWith("adm_ad_payok_")) {
    const reqId = Number(data.slice("adm_ad_payok_".length));
    if (!Number.isInteger(reqId) || reqId <= 0) return;
    const row = await database(env).prepare("SELECT * FROM ad_requests WHERE id=? AND status='payment_review'").bind(reqId).first();
    if (!row) { await edit(env, chat, messageId, "⚠️ الطلب غير موجود أو تمت معالجة الدفع مسبقاً.", await adminKeyboard(env)); return; }
    const upd = await database(env).prepare("UPDATE ad_requests SET status='pending' WHERE id=? AND status='payment_review'").bind(reqId).run();
    if (!upd.meta?.changes) { await edit(env, chat, messageId, "⚠️ تمت معالجة الطلب مسبقاً.", await adminKeyboard(env)); return; }
    await log(env, "ad_payment_confirmed", `id=${reqId};tx=${row.payment_tx_id}`);
    await send(env, row.telegram_id, `✅ <b>تم تأكيد دفع إعلانك #${reqId}</b>\nأصبح إعلانك الآن قيد مراجعة المحتوى من الإدارة.`).catch(() => {});
    await edit(env, chat, messageId, `✅ تم تأكيد دفع الإعلان #${reqId}. أصبح الآن ضمن طلبات مراجعة المحتوى.`, await adminKeyboard(env));
    return;
  }

  if (data.startsWith("adm_ad_payno_")) {
    const reqId = Number(data.slice("adm_ad_payno_".length));
    if (!Number.isInteger(reqId) || reqId <= 0) return;
    const row = await database(env).prepare("SELECT * FROM ad_requests WHERE id=? AND status='payment_review'").bind(reqId).first();
    if (!row) { await edit(env, chat, messageId, "⚠️ الطلب غير موجود أو تمت معالجة الدفع مسبقاً.", await adminKeyboard(env)); return; }
    const upd = await database(env).prepare("UPDATE ad_requests SET status='payment_rejected' WHERE id=? AND status='payment_review'").bind(reqId).run();
    if (!upd.meta?.changes) { await edit(env, chat, messageId, "⚠️ تمت معالجة الطلب مسبقاً.", await adminKeyboard(env)); return; }
    await log(env, "ad_payment_rejected", `id=${reqId};tx=${row.payment_tx_id}`);
    await send(env, row.telegram_id, `❌ تعذر تأكيد دفع إعلانك #${reqId}. يرجى مراجعة رقم العملية والتواصل مع الإدارة.`).catch(() => {});
    await edit(env, chat, messageId, `❌ تم رفض إثبات الدفع للطلب #${reqId}.`, await adminKeyboard(env));
    return;
  }

  if (data.startsWith("adm_ad_approve_")) {
    const reqId = Number(data.slice("adm_ad_approve_".length));
    if (!Number.isInteger(reqId) || reqId <= 0) return;
    const res = await processAdDecision(env, reqId, "approve");
    const view = await adminAdRequestsView(env);
    const chNote = res.channelPublished
      ? " في القناة"
      : ` (⚠️ لم يُنشر في القناة: ${esc(res.channelError || "تحقق من القناة وصلاحيات البوت")})`;
    const prefix = res.ok
      ? `✅ تم اعتماد الإعلان #${reqId}${chNote} وجدولة الإذاعة لـ (${res.queuedTargets}) مشترك (مهمة #${res.jobId}).\n\n`
      : `⚠️ ${esc(res.error)}\n\n`;
    await edit(env, chat, messageId, prefix + view.text, view.keyboard);
    return;
  }

  if (data.startsWith("adm_ad_reject_")) {
    const reqId = Number(data.slice("adm_ad_reject_".length));
    if (!Number.isInteger(reqId) || reqId <= 0) return;
    const res = await processAdDecision(env, reqId, "reject");
    const view = await adminAdRequestsView(env);
    const prefix = res.ok ? `❌ تم رفض الطلب #${reqId}.\n\n` : `⚠️ ${esc(res.error)}\n\n`;
    await edit(env, chat, messageId, prefix + view.text, view.keyboard);
    return;
  }

  

  if (data === "adm_contact") {
    await edit(env, chat, messageId, "اختر ما تريد تعديله:", {
      inline_keyboard: [
        [{ text: "📞 معلومات التواصل العامة", callback_data: "adm_contact_main" }],
        [{ text: "💝 نص زر دعم البوت", callback_data: "adm_support_bot_edit" }],
        [{ text: "⬅️ رجوع", callback_data: "adm_panel" }]
      ]
    });
    return;
  }

  if (data === "adm_contact_main") {
    await setState(env, id, "admin_contact");
    await edit(env, chat, messageId, "أرسل معلومات التواصل الجديدة:", {
      inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_panel" }]]
    });
    return;
  }

  if (data === "adm_support_bot_edit") {
    await setState(env, id, "admin_support_bot");
    await edit(env, chat, messageId, "أرسل النص الجديد لزر «دعم البوت»:", {
      inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_panel" }]]
    });
    return;
  }

  if (data === "adm_faq") {
    await setState(env, id, "admin_faq");
    await edit(env, chat, messageId, "أرسل السؤال والجواب بهذا الشكل:\n\n<code>السؤال | الجواب</code>\n\nستتم إضافة سؤال جديد إلى القائمة.", {
      inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_panel" }]]
    });
    return;
  }

  if (data === "adm_support") {
    await edit(env, chat, messageId, await adminSupport(env), await adminKeyboard(env));
    return;
  }

  if (data === "adm_alerts") {
    const view = await adminAlertsView(env, false);
    await edit(env, chat, messageId, view.text, view.keyboard);
    return;
  }

  if (data === "adm_alerts_manage") {
    const view = await adminAlertsView(env, true);
    await edit(env, chat, messageId, view.text, view.keyboard);
    return;
  }

  if (data.startsWith("adm_del_alert_")) {
    const alertId = Number(data.slice("adm_del_alert_".length));
    if (!Number.isInteger(alertId) || alertId <= 0) return;
    await database(env).prepare("DELETE FROM price_alerts WHERE id=?").bind(alertId).run();
    await log(env, "delete_alert", `id=${alertId}`);
    const view = await adminAlertsView(env, true);
    await edit(env, chat, messageId, `✅ تم حذف التنبيه #${alertId}.\n\n` + view.text, view.keyboard);
    return;
  }

  if (data.startsWith("adm_reply_")) {
    const parts=data.slice("adm_reply_".length).split("_");
    const target=parts[0], supportId=Number(parts[1]||0);
    if (!/^\d+$/.test(target)) return;
    await setState(env, id, "admin_reply", { target, support_id:supportId });
    await edit(env, chat, messageId, "اكتب الرد الذي تريد إرساله إلى المستخدم.", {
      inline_keyboard: [[{ text: "⬅️ رجوع", callback_data: "adm_panel" }]]
    });
    return;
  }
}

async function handleUpdate(env, request, ctx) {
  const secret = String(env.WEBHOOK_SECRET || "");
  const headerToken = String(request.headers.get("X-Telegram-Bot-Api-Secret-Token") || "");

  if (!secret || !timingSafeEqualStr(headerToken, secret)) {
    return json({ ok: false, error: "Unauthorized" }, 401);
  }

  const parsedUpdate = await readJsonBodyLimited(request, MAX_WEBHOOK_BODY_BYTES);
  if (!parsedUpdate.ok) {
    return json({ ok: false, error: parsedUpdate.error }, parsedUpdate.status);
  }
  const update = parsedUpdate.value;
  if (!update || typeof update !== "object" || Array.isArray(update)) {
    return json({ ok: false, error: "Bad request" }, 400);
  }

  const task = (async () => {
    try {
      if (update.callback_query) await handleCallback(env, update.callback_query, new URL(request.url).origin);
      else await handleTelegram(env, update);
    } catch (e) {
      console.error("Telegram update failed", e);
    }
  })();

  if (ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil(task);
  } else {
    await task;
  }

  return json({ ok: true });
}

function receiptPage(token){
  const safeToken=JSON.stringify(token);
  return `<!doctype html><html lang="ar" dir="rtl"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#102f43"><title>Syria Cash | Receipt</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;padding:10px 10px 18px;background:#07131d;color:#f4f8fb;font-family:Arial,Tahoma,sans-serif}
.wrap{width:100%;max-width:440px;margin:2px auto}.receipt{background:#102f43;border:1px solid #294b60;border-radius:16px;padding:11px 12px 10px;box-shadow:0 8px 22px #0004}
.top{display:flex;justify-content:space-between;align-items:flex-start;gap:9px;padding-bottom:10px;border-bottom:1px solid #496477}
.brand{font-size:21px;font-weight:800;letter-spacing:.2px;color:#fff}.brand .brand-cash{color:#f0c36f}.subtitle{font-size:12px;color:#c0d0dc;margin-top:2px;line-height:1.35}
.tag{white-space:nowrap;background:#075b4c;color:#7be0ae;padding:6px 9px;border-radius:24px;font-size:12px;font-weight:700}.tag.success{background:#075b3e;color:#80edb5}.tag.failed{background:#632b35;color:#ff9ba5}.tag.pending{background:#59451d;color:#f5d38a}
.status{display:inline-block;margin-top:6px;padding:4px 9px;border-radius:18px;font-size:12px;font-weight:800}
.status.success{background:#075b3e;color:#80edb5}.status.failed{background:#632b35;color:#ff9ba5}.status.pending{background:#59451d;color:#f5d38a}
.meta{padding:8px 0 7px;border-bottom:1px solid #496477}.label{font-size:11px;color:#b8cbd8;margin-bottom:3px}
.opno{font-size:22px;font-weight:800;color:#fff;overflow-wrap:anywhere}.date{font-size:11px;color:#c0d0dc;margin-top:4px}
.amounts{display:grid;grid-template-columns:1fr 1fr;gap:7px;padding:8px 0;border-bottom:1px solid #496477}
.amount{min-width:0;text-align:center;padding:3px 2px}.amount .value{font-size:21px;font-weight:800;line-height:1.2;margin-top:4px;overflow-wrap:anywhere}
.amount .currency{font-size:10px;color:#c0d0dc;margin-top:3px;line-height:1.3}.amount.pay .value{color:#f2c879}.amount.receive .value{color:#78e0b1}.amount.receive.failed .value{color:#ff8994}
.section-title{display:flex;justify-content:space-between;gap:8px;padding:7px 2px 4px;font-size:12px;font-weight:800;color:#f5f8fb}
.detail{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:7px;padding:4px 2px;border-bottom:1px solid #365569;align-items:start}
.detail .key{font-size:10px;color:#b8cbd8;line-height:1.35}.detail .val{font-size:11px;color:#fff;font-weight:700;text-align:left;overflow-wrap:anywhere;line-height:1.35}
.footer{padding-top:7px;text-align:center;color:#9eb4c3;font-size:10px;line-height:1.4}
.actions{display:grid;gap:6px;margin-top:8px}button{width:100%;border:0;border-radius:10px;padding:10px 9px;font-size:13px;font-weight:800;font-family:inherit;background:#087b59;color:#fff}
button.alt{background:#1d3549;border:1px solid #36536b}button:disabled{opacity:.55}#msg{min-height:20px;text-align:center;color:#c7d5df;font-size:13px;margin:8px 0}
@media(min-width:430px){.receipt{padding:13px 15px 11px}.brand{font-size:23px}.amount .value{font-size:23px}}.help-dialog{max-height:84vh;overflow-y:auto;text-align:right}.help-dialog h2{text-align:center}.help-section{margin:12px 0;padding:12px;border:1px solid #8e6ab1;border-radius:12px;background:linear-gradient(145deg,#24183e,#130f2a)}.help-section h3{margin:0 0 7px;color:#ffe18a;font-size:15px}.help-section p{margin:0;color:#e9def5;font-size:13px;line-height:1.9}.help-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}@media(max-width:360px){.help-grid{grid-template-columns:1fr}}</style></head><body><main class="wrap"><section class="receipt" id="receipt">
<header class="top"><div><div class="brand"><span class="brand-syria">SYRIA</span> <span class="brand-cash">CASH</span></div><div class="subtitle" id="heading">إيصال صرافة</div><div class="status pending" id="statusPill">قيد المراجعة</div></div><div class="tag" id="tag">إيصال صرافة</div></header>
<section class="meta"><div class="label" id="opLabel">رقم العملية</div><div class="opno" id="number">—</div><div class="date" id="date"></div></section>
<section class="amounts" id="amounts">
<div class="amount pay"><div class="label" id="payLabel">يدفع العميل</div><div class="value" id="payValue">—</div><div class="currency" id="payCurrency"></div></div>
<div class="amount receive"><div class="label" id="receiveLabel">يستلم العميل</div><div class="value" id="receiveValue">—</div><div class="currency" id="receiveCurrency"></div></div>
</section><div class="section-title"><span id="detailsTitle">التفاصيل</span><span id="valueTitle">القيمة</span></div><div id="rows"></div>
<footer class="footer" id="footer">Syria Cash • إيصال إلكتروني</footer></section>
<div class="actions"><button id="download">⬇️ تنزيل الإيصال كصورة</button><button id="send" class="alt">📨 إرسال الصورة إلى Telegram</button></div><div id="msg"></div></main>
<script src="https://telegram.org/js/telegram-web-app.js"></script><script>
const tgApp=window.Telegram&&window.Telegram.WebApp;if(tgApp){tgApp.ready();tgApp.expand();}
const token=${safeToken};let receipt=null;const en=()=>receipt&&receipt.language==="en";
const esc=s=>String(s??"—").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const set=(id,v)=>document.getElementById(id).textContent=v;
function field(label){return receipt.details.find(x=>x[0]===label)?.[1]||"—";}
function currencyName(code){
 const c=String(code||"").trim().toUpperCase();
 const names={SYP:"ليرة سورية (SYP)",USD:"دولار أمريكي (USD)",TRY:"ليرة تركية (TRY)",EUR:"يورو (EUR)",SAR:"ريال سعودي (SAR)",AED:"درهم إماراتي (AED)",KWD:"دينار كويتي (KWD)",JOD:"دينار أردني (JOD)",LBP:"ليرة لبنانية (LBP)",EGP:"جنيه مصري (EGP)"};
 return names[c]||c||"عملة غير محددة";
}
function formatNumber(value){
 if(value===null||value===undefined||value==="")return "—";
 const n=Number(value);
 return Number.isFinite(n)?new Intl.NumberFormat("en-US",{maximumFractionDigits:2}).format(n):String(value);
}
function formatMoney(value,code){
 if(value===null||value===undefined||value==="")return "—";
 return formatNumber(value)+" "+currencyName(code);
}
function receiptState(){
 const code=String(receipt.statusCode||"").toLowerCase();
 if(code==="completed"||code==="approved")return "success";
 if(code==="rejected"||code==="payment_rejected")return "failed";
 return "pending";
}
async function load(){
 const r=await fetch("/receipt-data/"+token,{cache:"no-store"});if(!r.ok)throw Error("انتهت صلاحية رابط الإيصال");receipt=await r.json();
 const english=en(),state=receiptState();document.documentElement.lang=english?"en":"ar";document.documentElement.dir=english?"ltr":"rtl";
 set("heading",receipt.title||(english?"Currency exchange receipt":"إيصال صرافة"));
 set("tag",receipt.kind==="sham"?(english?"EXCHANGE RECEIPT":"إيصال صرافة"):(english?"E-RECEIPT":"إيصال إلكتروني"));
 const pill=document.getElementById("statusPill");pill.className="status "+state;
 const tag=document.getElementById("tag");tag.className="tag "+state;
 set("statusPill",receipt.status||(english?"Pending":"قيد المراجعة"));
 set("opLabel",english?"Transaction number":"رقم العملية");set("number","EX-"+String(receipt.number).padStart(6,"0"));set("date",receipt.date||"—");
 set("detailsTitle",english?"DETAILS":"التفاصيل");set("valueTitle",english?"VALUE":"القيمة");
 set("payLabel",english?"TOTAL AMOUNT":"إجمالي المبلغ");set("receiveLabel",english?"RECEIVED BY CUSTOMER":"المبلغ المستلم");
 const exchange=receipt.kind==="sham"||receipt.sentAmount!==undefined;
 if(exchange){
  const rejected=state==="failed";
  const refunded=rejected&&String(receipt.refundStatus||"").toLowerCase()==="refunded";
  set("payValue",formatNumber(receipt.totalAmount??receipt.sentAmount));
  set("payCurrency",currencyName(receipt.fromCurrency));
  const received=rejected?null:(receipt.deliveredAmount!==null&&receipt.deliveredAmount!==undefined&&receipt.deliveredAmount!==""?receipt.deliveredAmount:receipt.expectedAmount);
  set("receiveLabel",refunded?(english?"REFUNDED TO CUSTOMER":"المبلغ المُعاد للعميل"):english?"RECEIVED BY CUSTOMER":"المبلغ المستلم");
  set("receiveValue",refunded?formatNumber(receipt.refundAmount??receipt.totalAmount??receipt.sentAmount):rejected?(english?"NOT TRANSFERRED":"لم يتم التحويل"):formatNumber(received));
  set("receiveCurrency",currencyName(refunded?receipt.fromCurrency:receipt.toCurrency));
  document.querySelector(".amount.receive").classList.toggle("failed",rejected&&!refunded);
  document.querySelector(".amount.receive").classList.toggle("refunded",refunded);
  const omit=[english?"Delivered amount":"المبلغ المستلم فعلياً"];
  document.getElementById("rows").innerHTML=(receipt.details||[]).filter(x=>!omit.includes(x[0])).map(x=>{
   const value=x[0]===(english?"Expected amount":"المبلغ المتوقع")?formatMoney(receipt.expectedAmount,receipt.toCurrency):x[1];
   return '<div class="detail"><div class="key">'+esc(x[0])+'</div><div class="val">'+esc(value)+'</div></div>';
  }).join("");
 }else{
  document.getElementById("amounts").style.display="none";
  document.getElementById("rows").innerHTML=(receipt.details||[]).map(x=>'<div class="detail"><div class="key">'+esc(x[0])+'</div><div class="val">'+esc(x[1])+'</div></div>').join("");
 }
 set("footer",english?"Syria Cash • Electronic receipt":"Syria Cash • إيصال إلكتروني");
}
function makeCanvas(){
 const english=en(),allDetails=receipt.details||[],exchange=receipt.kind==="sham"||receipt.sentAmount!==undefined,state=receiptState();
 const rejected=state==="failed",completed=state==="success";
 const width=1080,pad=128,left=pad,right=width-pad,content=right-left,gap=24,cardW=(content-gap)/2;
 const payX=right-cardW,receiveX=left;
 const canvas=document.createElement("canvas");
 const c=canvas.getContext("2d");if(!c)throw Error("Canvas unavailable");
 const colors={bg:"#091a27",panel:"#123247",panel2:"#173b50",border:"#31566b",line:"#45677a",white:"#f7fafc",muted:"#b8cbd8",soft:"#91aabd",gold:"#f0c36f",green:"#70ddb0",red:"#ff8794",amber:"#f1cf82"};
 const statusColor=completed?colors.green:rejected?colors.red:colors.amber;
 const statusBg=completed?"#104d3d":rejected?"#5b2935":"#51421f";
 const statusText=receipt.status||(completed?(english?"Completed":"مكتملة"):rejected?(english?"Rejected":"مرفوضة"):(english?"Pending":"قيد المراجعة"));
 const title=receipt.title||(english?"Currency exchange":"تصريف شام كاش");
 const num="EX-"+String(receipt.number).padStart(6,"0");
 const refunded=rejected&&String(receipt.refundStatus||"").toLowerCase()==="refunded";
 const receivedValue=refunded?(receipt.refundAmount??receipt.totalAmount??receipt.sentAmount):rejected?null:(receipt.deliveredAmount!==null&&receipt.deliveredAmount!==undefined&&receipt.deliveredAmount!==""?receipt.deliveredAmount:receipt.expectedAmount);
 const receivedLabel=refunded?(english?"REFUNDED TO CUSTOMER":"المبلغ المُعاد للعميل"):completed?(english?"ACTUALLY RECEIVED":"المبلغ المستلم فعلياً"):rejected?(english?"TRANSFER NOT COMPLETED":"لم يتم التحويل"):(english?"EXPECTED AMOUNT":"المبلغ المتوقع — لم يُحوّل بعد");
 const receivedText=rejected&&!refunded?(english?"NOT TRANSFERRED":"لم يتم التحويل"):formatNumber(receivedValue);
 const receivedColor=refunded||completed?colors.green:rejected?colors.red:colors.amber;
 const omit=exchange?[english?"Delivered amount":"المبلغ المستلم فعلياً",english?"Expected amount":"المبلغ المتوقع"]: [];
 const rows=allDetails.filter(pair=>!omit.includes(pair[0]));
 function font(size,bold=false){c.font=(bold?"700 ":"400 ")+size+"px Arial, Tahoma, sans-serif";}
 function measureLines(value,maxWidth,size,bold=false){
  const str=String(value??"—");font(size,bold);
  const words=str.split(/\s+/);const lines=[];let line="";
  for(const word of words){
   const candidate=line?line+" "+word:word;
   if(line&&c.measureText(candidate).width>maxWidth){lines.push(line);line=word;}
   else line=candidate;
  }
  if(line)lines.push(line);
  return lines.length?lines:["—"];
 }
 function drawText(value,x,y,size,color,bold=false,align="right",maxWidth=content){
  c.save();c.direction=english?"ltr":"rtl";c.textAlign=align;c.textBaseline="alphabetic";font(size,bold);
  const lines=measureLines(value,maxWidth,size,bold);c.fillStyle=color;
  lines.forEach((line,i)=>c.fillText(line,x,y+i*(size*1.38),maxWidth));
  c.restore();return lines.length;
 }
 function rounded(x,y,w,h,r,color,stroke){
  c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=color;c.fill();
  if(stroke){c.strokeStyle=stroke;c.lineWidth=2;c.stroke();}
 }
 function rule(y){c.beginPath();c.moveTo(left,y);c.lineTo(right,y);c.strokeStyle=colors.line;c.lineWidth=2;c.stroke();}
 function currency(code){
  const names={SYP:english?"Syrian pound (SYP)":"ليرة سورية (SYP)",USD:english?"US dollar (USD)":"دولار أمريكي (USD)",TRY:english?"Turkish lira (TRY)":"ليرة تركية (TRY)",EUR:english?"Euro (EUR)":"يورو (EUR)",SAR:english?"Saudi riyal (SAR)":"ريال سعودي (SAR)",AED:english?"UAE dirham (AED)":"درهم إماراتي (AED)",KWD:english?"Kuwaiti dinar (KWD)":"دينار كويتي (KWD)",JOD:english?"Jordanian dinar (JOD)":"دينار أردني (JOD)",LBP:english?"Lebanese pound (LBP)":"ليرة لبنانية (LBP)",EGP:english?"Egyptian pound (EGP)":"جنيه مصري (EGP)"};
  const codeText=String(code||"").toUpperCase();return names[codeText]||codeText|| (english?"Currency unspecified":"عملة غير محددة");
 }
 function amountCard(x,y,label,value,unit,color){
  rounded(x,y,cardW,190,18,colors.panel2,colors.border);
  drawText(label,x+cardW/2,y+43,23,colors.muted,true,"center",cardW-32);
  drawText(value,x+cardW/2,y+103,38,color,true,"center",cardW-34);
  drawText(unit,x+cardW/2,y+145,20,colors.soft,false,"center",cardW-32);
 }
 let y=0;
 const headerHeight=206;
 const amountHeight=exchange?228:0;
 const detailStart=headerHeight+(exchange?amountHeight:0)+55;
 const rowLayouts=rows.map(pair=>{
  const keyLines=measureLines(pair[0],content*.42,22,true);
  let val=pair[0]===(english?"Expected amount":"المبلغ المتوقع")?formatMoney(receipt.expectedAmount,receipt.toCurrency):pair[1];
  const valLines=measureLines(val,content*.48,23,true);
  return {key:pair[0],value:val,keyLines,valLines,height:Math.max(70,Math.max(keyLines.length,valLines.length)*33+32)};
 });
 const detailHeight=exchange||rows.length?68+rowLayouts.reduce((sum,row)=>sum+row.height,0):0;
 const height=Math.max(470,detailStart+detailHeight+75);
 canvas.width=Math.round(width*.9);canvas.height=Math.round(height*.9);c.scale(.9,.9);
 c.fillStyle=colors.bg;c.fillRect(0,0,width,height);
 rounded(64,18,width-128,height-36,26,colors.panel,colors.border);
 // Brand and receipt classification
 c.save();c.direction="ltr";c.textAlign="right";font(52,true);const cashWidth=c.measureText("CASH").width;c.fillStyle=colors.gold;c.fillText("CASH",right,91);c.fillStyle=colors.white;c.fillText("SYRIA",right-cashWidth-14,91);c.restore();
 drawText(title,right,132,24,colors.muted,false,"right",520);
 rounded(left,55,220,52,26,statusBg);
 drawText(english?"OFFICIAL RECEIPT":"إيصال صرافة",left+110,88,22,statusColor,true,"center",200);
 rounded(left,121,220,42,21,statusBg);
 drawText(statusText,left+110,149,20,statusColor,true,"center",200);
 rule(178);
 // Transaction identity
 drawText(english?"TRANSACTION NUMBER":"رقم العملية",right,218,20,colors.muted,false,"right",440);
 drawText(num,right,270,46,colors.white,true,"right",480);
 drawText(receipt.date||"—",left,262,19,colors.muted,false,"left",460);
 rule(298);
 y=326;
 if(exchange){
  // In RTL layout the paid amount is on the right, received/expected on the left.
  amountCard(payX,y,english?"TOTAL AMOUNT":"إجمالي المبلغ",formatNumber(receipt.totalAmount??receipt.sentAmount),currency(receipt.fromCurrency),colors.gold);
  amountCard(receiveX,y,receivedLabel,receivedText,currency(refunded?receipt.fromCurrency:receipt.toCurrency),receivedColor);
  y+=216;
 }else y+=8;
 if(rowLayouts.length){
  rule(y);
  y+=48;
  drawText(english?"TRANSACTION DETAILS":"تفاصيل العملية",right,y,23,colors.white,true,"right",content);
  y+=22;
  for(const row of rowLayouts){
   const keyX=right,keyWidth=content*.42,valX=left,valWidth=content*.48;
   const keyCount=drawText(row.key,keyX,y+22,22,colors.muted,true,"right",keyWidth);
   const valCount=drawText(row.value,valX,y+22,23,colors.white,true,"left",valWidth);
   const used=Math.max(keyCount,valCount);
   const rowHeight=Math.max(70,used*33+32);
   rule(y+rowHeight-1);y+=rowHeight;
  }
 }
 const footerY=height-38;
 drawText("Syria Cash  •  "+(english?"Electronic receipt":"إيصال إلكتروني"),width/2,footerY,18,colors.soft,false,"center",content);
 return canvas;
}
document.getElementById("download").onclick=async()=>{
 const b=document.getElementById("download");if(!receipt||b.disabled)return;b.disabled=true;set("msg","جارٍ تجهيز صورة الإيصال...");
 try{
  const blob=await new Promise((resolve,reject)=>makeCanvas().toBlob(x=>x?resolve(x):reject(Error("تعذر إنشاء الصورة")),"image/png"));
  const response=await fetch("/receipt-download/"+token,{method:"POST",headers:{"content-type":"image/png"},body:blob});
  const data=await response.json().catch(()=>({ok:false,error:"استجابة غير صالحة"}));if(!response.ok||!data.ok)throw Error(data.error||"تعذر تجهيز التنزيل");
  if(tgApp&&typeof tgApp.downloadFile==="function"){
   const accepted=await new Promise(resolve=>tgApp.downloadFile({url:data.url,file_name:"syria-cash-receipt.png"},resolve));
   set("msg",accepted?"✅ وافقت على تنزيل الإيصال من Telegram. تحقق من اكتمال حفظه.":"تم إلغاء تنزيل الإيصال.");
  }else{
   const objectUrl=URL.createObjectURL(blob),a=document.createElement("a");
   a.href=objectUrl;a.download="syria-cash-receipt.png";a.rel="noopener";
   document.body.appendChild(a);a.click();a.remove();
   set("msg","تم طلب تنزيل الصورة. إذا لم يبدأ، افتحها من نافذة المتصفح واحفظها.");
   setTimeout(()=>URL.revokeObjectURL(objectUrl),60000);
  }
 }catch(e){if(e.name==="AbortError")set("msg","تم إلغاء التنزيل.");else set("msg","تعذر تنزيل الإيصال: "+e.message);}
 finally{b.disabled=false;}
};
document.getElementById("send").onclick=async()=>{
 const b=document.getElementById("send");if(!receipt||b.disabled)return;b.disabled=true;set("msg","جارٍ إرسال صورة الإيصال إلى محادثتك...");
 try{
  const blob=await new Promise((resolve,reject)=>makeCanvas().toBlob(x=>x?resolve(x):reject(Error("تعذر إنشاء الصورة")),"image/png"));
  const r=await fetch("/receipt/"+token,{method:"POST",headers:{"content-type":"image/png"},body:blob});
  const d=await r.json().catch(()=>({ok:false,error:"استجابة غير صالحة من الخادم"}));if(!r.ok||!d.ok)throw Error(d.error||"تعذر الإرسال");
  set("msg","✅ أُرسل الإيصال إلى محادثتك. يمكنك تنزيل الصورة أيضاً من الزر الأول.");
  b.textContent="✅ تم الإرسال إلى Telegram";b.disabled=true;
 }catch(e){set("msg","⚠️ لم يتم إرسال الصورة: "+e.message+" يمكنك المحاولة مجدداً.");b.disabled=false;}
};
load().catch(e=>{set("msg",e.message);document.getElementById("send").disabled=true;document.getElementById("download").disabled=true;});
</script></body></html>`;
}
function adminPage(adminPath) {
  const safeBase = JSON.stringify(adminPath);
    const safeBaseAttr = String(adminPath).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Syria Cash Admin V6.8.0</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#0b1220;color:#eef3fb;font:16px Arial;line-height:1.8}
header{padding:22px;background:#121e32;border-bottom:1px solid #263650}
main{max-width:1050px;margin:20px auto;padding:12px}
.card{background:#142239;border:1px solid #293d5b;border-radius:18px;padding:18px;margin:14px 0}
h1,h2,h3{margin:0 0 12px}
button,input,textarea{font:inherit;border-radius:10px;padding:12px;border:1px solid #385071}
button{background:#2878ef;color:white;border:0;cursor:pointer;margin:5px;transition:opacity .15s}
button:disabled{opacity:.5;cursor:not-allowed}
button.secondary{background:#33445e}
button.danger{background:#b91c1c}
button.success{background:#15803d}
input,textarea{background:#0b1729;color:white;width:100%;margin:5px 0}
.grid{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}
.grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.stat{background:#0d1a2d;border-radius:12px;padding:12px}
.stat b{display:block;font-size:20px;color:#7cb3ff}
.item{background:#0d1a2d;border:1px solid #243854;border-radius:12px;padding:12px;margin:8px 0}
.muted{color:#9cb0cf;font-size:14px}
.hidden{display:none}
#msg{padding:12px;border-radius:12px;background:#102b47;margin:10px 0;white-space:pre-line}
@media(max-width:720px){.grid,.grid3,.stats{grid-template-columns:1fr}}
</style>
</head>
<body>
<header>
  <h1>Syria Cash — لوحة الإدارة V6.8.0</h1>
  <div class="muted">إدارة الأسعار، الذهب، التقلبات، الاشتراك الإجباري، شام كاش، البوتات، الإعلانات، والأرباح (بتوقيت دمشق)</div>
</header>
<main>
  <div id="msg">أدخل مفتاح الإدارة للمتابعة.</div>
  <div id="login" class="card">
    <h2>تسجيل الدخول</h2>
    <input id="key" type="password" placeholder="مفتاح الإدارة">
    <button onclick="login()">دخول</button>
  </div>
  <div id="panel" class="hidden">
    <div class="card"><h3>🎡 عجلة الحظ</h3><p class="muted">إدارة التفعيل والمحاولة المجانية وتكلفة الدوران والجوائز ونسب الفوز وسجل المحاولات.</p><a href="${safeBaseAttr}/wheel" style="color:#9fcaff">فتح إدارة عجلة الحظ ←</a></div>
    <div class="card"><h3>🌳 Golden Tree</h3><p class="muted">إدارة لعبة البكرات الذهبية، قيم الرهان، شراء العلاوة، أوزان الرموز وإحصائيات اللعب.</p><a href="${safeBaseAttr}/golden-tree" style="color:#9fcaff">فتح إدارة Golden Tree ←</a></div>
    <div class="card">
      <div class="stats" id="stats"></div>
      <div class="grid" style="margin-top:12px">
        <button onclick="syncNow()">تحديث الأسعار الآن</button>
        <button onclick="advanceBroadcastNow()" class="success">متابعة دفعة الإذاعة الآن</button>
        <button onclick="setMode('auto')" class="secondary">الوضع التلقائي</button>
        <button onclick="setMode('manual')" class="secondary">الوضع اليدوي</button>
        <button onclick="toggleMaint()" class="danger">تبديل وضع الصيانة</button>
        <button onclick="toggleMenu()" class="secondary">إظهار / إخفاء قائمة المستخدم</button>
        <button onclick="toggleFluct()" class="secondary">تبديل نشر تقلبات الأسعار</button>
        <button onclick="resetDb()" class="danger">تصفير قواعد البيانات (تشغيلي)</button>
      </div>
    </div>

    <div class="card">
      <h3>إدارة المستخدمين (حظر / رفع حظر / إزالة)</h3>
      <div class="grid">
        <input id="u_target_id" placeholder="معرف المستخدم Telegram ID (مثال: 123456789)">
        <input id="u_ban_reason" placeholder="سبب الحظر (اختياري)">
      </div>
      <div>
        <button onclick="banUserWeb()" class="danger">حظر المستخدم</button>
        <button onclick="unbanUserWeb()" class="success">رفع الحظر</button>
        <button onclick="removeUserWeb()" class="secondary">إزالة المستخدم نهائياً</button>
      </div>
      <div id="users_list" style="margin-top:10px"></div>
    </div>

    <div class="card">
      <h3>إعدادات نشر تقلبات الأسعار واشتراك القناة</h3>
      <div class="grid">
        <input id="fluct_pct" placeholder="نسبة التقلب % (مثال: 1.5)">
        <input id="fluct_cd" placeholder="فاصل الانتظار بالدقائق (مثال: 30)">
        <input id="fsub_ch" placeholder="معرف القناة (مثال: @DCo_Sy)">
        <input id="fsub_url" placeholder="رابط القناة (مثال: https://t.me/DCo_Sy)">
      </div>
      <button onclick="saveFluctAndFsub()">حفظ التقلبات والقناة</button>
      <button onclick="toggleFsub()" class="secondary">تفعيل / إيقاف الاشتراك الإجباري</button>
    </div>

    <div class="card">
      <h3>تعديل سعر عملة</h3>
      <div class="grid3">
        <input id="cc" placeholder="رمز العملة مثل USD">
        <input id="buy" placeholder="سعر الشراء">
        <input id="sell" placeholder="سعر المبيع">
      </div>
      <button onclick="saveRate()">حفظ السعر</button>
    </div>

    <div class="card">
      <h3>تعديل سعر الذهب</h3>
      <div class="grid">
        <input id="karat" placeholder="العيار: 24 أو 22 أو 21 أو 18 أو 14">
        <input id="gprice" placeholder="سعر الغرام بالليرة السورية">
      </div>
      <button onclick="saveGold()">حفظ سعر الذهب</button>
    </div>

    <div class="card">
      <h3>إذاعة رسالة</h3>
      <textarea id="bcast" rows="4" placeholder="نص الإذاعة"></textarea>
      <button onclick="broadcast()">إرسال وبدء الإذاعة</button>
    </div>

    <div class="card">
      <h3>إعدادات شام كاش وصناعة البوتات ودعم البوت</h3>
      <input id="sham_link" placeholder="رابط أو حساب شام كاش المعتمد">
      <button onclick="saveShamLink()">حفظ رابط شام كاش</button>
      <div class="grid3" style="margin-top:10px">
        <input id="sham_fee100" type="number" min="0" step="0.01" placeholder="الأجور لكل 100 دولار">
        <input id="sham_buy_margin" type="number" min="0" max="50" step="0.01" placeholder="هامش الشراء %">
        <input id="sham_sell_margin" type="number" min="0" max="50" step="0.01" placeholder="هامش المبيع %">
      </div>
      <button onclick="saveShamConfig()">حفظ إعدادات الصرافة</button>
      <textarea id="bot_dev" rows="2" placeholder="نص زر اطلب صناعة بوت"></textarea>
      <button onclick="saveBotDev()">حفظ نص صناعة البوتات</button>
      <textarea id="sup_bot" rows="2" placeholder="نص زر دعم البوت"></textarea>
      <button onclick="saveSupportBot()">حفظ نص دعم البوت</button>
    </div>

    <div class="card">
      <h3>إدارة قائمة «بوتاتي»</h3>
      <div class="grid3">
        <input id="mb_name" placeholder="اسم البوت">
        <input id="mb_url" placeholder="@username أو الرابط">
        <input id="mb_desc" placeholder="وصف مختصر">
      </div>
      <button onclick="addMyBot()">إضافة بوت للقائمة</button>
      <div id="my_bots_list"></div>
    </div>

    <div class="card">
      <h3>إدارة الإعلانات الممولة والباقات والأرباح</h3>
      <div id="ad_revenue_box" class="item"></div>
      <button onclick="toggleAd()" class="secondary">تفعيل / إيقاف الإعلان الممول</button>
      <textarea id="ad_promo" rows="3" placeholder="النص التحفيزي الثابت للمعلنين"></textarea>
      <button onclick="saveAdPromo()">حفظ النص التحفيزي</button>
      <div class="grid3" style="margin-top:10px">
        <input id="plan_label" placeholder="المدة (مثال: 48 ساعة)">
        <input id="plan_hours" placeholder="عدد الساعات (مثال: 48)">
        <input id="plan_price" placeholder="السعر (مثال: 18$)">
      </div>
      <button onclick="addPlan()">إضافة باقة إعلان</button>
      <div id="ad_plans_list"></div>
      <h4 style="margin-top:14px">طلبات الإعلان الممول المعلقة</h4>
      <div id="ad_reqs"></div>
      <h4 style="margin-top:14px">سجل كافة الإعلانات (حذف مباشر)</h4>
      <div id="all_ads_list"></div>
    </div>

    <div class="card">
      <h3>طلبات تصريف شام كاش</h3>
      <div id="sham_reqs"></div>
    </div>

    <div class="card">
      <h3>إضافة سؤال شائع وتعديل التواصل</h3>
      <input id="fq" placeholder="السؤال">
      <input id="fa" placeholder="الجواب">
      <button onclick="addFaq()">إضافة سؤال</button>
      <input id="contact" placeholder="معلومات التواصل">
      <button onclick="saveContact()">حفظ التواصل</button>
    </div>

    <div class="card">
      <h3>رسائل الدعم الجديدة</h3>
      <div id="support"></div>
    </div>

    <div class="card">
      <h3>السجلات ومهام الإذاعة</h3>
      <div id="logs"></div>
    </div>
  </div>
</main>
<script>
const BASE = ${safeBase};
let K = "";
let BUSY = false;

const msgEl = document.getElementById("msg");
const show = t => { msgEl.textContent = t; };

async function apiCall(path, body = null) {
  if (!K) throw Error("أدخل مفتاح الإدارة أولاً");
  const opt = {
    method: body ? "POST" : "GET",
    headers: { "x-admin-key": K }
  };
  if (body) {
    opt.headers["content-type"] = "application/json";
    opt.body = JSON.stringify(body);
  }
  const r = await fetch(BASE + path, opt);
  const d = await r.json();
  if (!r.ok || !d.ok) throw Error(d.error || "فشل الطلب");
  return d;
}

function renderList(el, rows, formatter) {
  el.innerHTML = "";
  if (!rows || !rows.length) {
    el.innerHTML = '<div class="muted">لا توجد عناصر</div>';
    return;
  }
  for (const x of rows) {
    const div = document.createElement("div");
    div.className = "item";
    div.innerHTML = formatter(x);
    el.appendChild(div);
  }
}

const escHtml = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// These helpers run in the browser; server-side helpers are not in this scope.
function adminActionLabel(action) {
  const labels = {
    admin_panel_open: 'فتح لوحة الإدارة',
    ad_request_created: 'إنشاء طلب إعلان ممول',
    ad_payment_submitted: 'إرسال إثبات دفع إعلان',
    sham_exchange: 'إنشاء طلب تصريف شام كاش',
    support: 'إرسال طلب دعم',
    message: 'إرسال رسالة للبوت',
    user_ban: 'حظر مستخدم',
    user_unban: 'إلغاء حظر مستخدم',
    user_remove: 'إزالة مستخدم',
    database_reset: 'تصفير بيانات التشغيل',
    set_rate: 'تعديل سعر عملة',
    set_gold: 'تعديل سعر الذهب',
    feature_toggle: 'تغيير حالة خدمة',
    maintenance_toggle: 'تغيير وضع الصيانة',
    ad_toggle: 'تغيير حالة الإعلانات',
    wheel_config: 'تعديل إعدادات عجلة الحظ'
  };
  return labels[action] || String(action || 'إجراء غير محدد').replace(/_/g, ' ');
}

function readableLogDetails(details) {
  const labels = {
    user: 'المستخدم', reason: 'السبب', id: 'رقم الطلب', ad: 'الإعلان',
    job: 'مهمة الإذاعة', kind: 'النوع', targets: 'المستهدفون',
    channel: 'القناة', amount: 'المبلغ', tx: 'رقم العملية',
    enabled: 'التفعيل', status: 'الحالة', err: 'الخطأ', count: 'العدد'
  };
  return String(details || '').split(';').map(part => {
    const p = part.indexOf('=');
    if (p < 1) return part;
    const key = part.slice(0, p);
    const value = part.slice(p + 1);
    return (labels[key] || key.replace(/_/g, ' ')) + ': ' + value;
  }).join(' · ');
}

async function login() {
  K = document.getElementById("key").value.trim();
  if (!K) return show("أدخل مفتاح الإدارة");
  try {
    await load();
    document.getElementById("login").classList.add("hidden");
    document.getElementById("panel").classList.remove("hidden");
    show("تم تسجيل الدخول");
  } catch (e) {
    K = "";
    show("خطأ: " + e.message);
  }
}

async function load() {
  const d = await apiCall("/data");
  const s = d.stats;
  document.getElementById("stats").innerHTML =
    \`<div class="stat"><b>\${s.users}</b>المستخدمون (محظور: \${s.banned_users})</div>\` +
    \`<div class="stat"><b>\${s.active24h}</b>نشطون 24 ساعة</div>\` +
    \`<div class="stat"><b>\${s.alerts}</b>التنبيهات النشطة</div>\` +
    \`<div class="stat"><b>\${s.support}</b>رسائل الدعم الجديدة</div>\` +
    \`<div class="stat"><b>\${s.pending_ads}</b>طلبات إعلان معلقة</div>\` +
    \`<div class="stat"><b>\${s.pending_sham}</b>طلبات شام كاش معلقة</div>\` +
    \`<div class="stat"><b>\${s.active_broadcast_jobs}</b>مهام إذاعة جارية</div>\` +
    \`<div class="stat"><b>\${s.uncertain_deliveries || 0}</b>إرسالات تحتاج مراجعة</div>\` +
    \`<div class="stat"><b>\${s.mode}</b>وضع الأسعار</div>\` +
    \`<div class="stat"><b>\${s.maintenance ? "نعم" : "لا"}</b>وضع الصيانة</div>\`;

  document.getElementById("ad_revenue_box").innerHTML =
    \`<b>إجمالي الإعلانات:</b> \${escHtml(s.total_ads)} | <b>النشطة:</b> \${escHtml(s.active_ads)} | <b>المنتهية:</b> \${escHtml(s.expired_ads)}<br>\` +
    \`<b>المال المكتسب من الإعلانات المقبولة:</b> \${escHtml(d.ad_revenue_summary || "لا توجد إيرادات بعد")}\`;

  document.getElementById("contact").value = d.contact || "";
  document.getElementById("bot_dev").value = d.bot_dev_contact || "";
  document.getElementById("sup_bot").value = d.support_bot_text || "";
  document.getElementById("sham_link").value = d.sham_cash_link || "";
  document.getElementById("sham_fee100").value = d.sham_fee_per_100_usd ?? "1";
  document.getElementById("sham_buy_margin").value = d.sham_buy_margin_pct ?? "0";
  document.getElementById("sham_sell_margin").value = d.sham_sell_margin_pct ?? "0";
  document.getElementById("ad_promo").value = d.ad_promo_text || "";
  document.getElementById("fluct_pct").value = d.fluct_min_pct || "1.0";
  document.getElementById("fluct_cd").value = d.fluct_cooldown_min || "30";
  document.getElementById("fsub_ch").value = d.force_sub_channel || "@DCo_Sy";
  document.getElementById("fsub_url").value = d.force_sub_url || "";

  renderList(document.getElementById("users_list"), d.users || [], x =>
    \`<b>\${escHtml(x.telegram_id)}</b> \${x.username ? "(@" + escHtml(x.username) + ")" : ""} — \${Number(x.is_banned) === 1 ? "🚫 محظور" : "🟢 نشط"} \${x.ban_reason ? "(" + escHtml(x.ban_reason) + ")" : ""}<br>\` +
    (Number(x.is_banned) === 1
      ? \`<button onclick="quickUnban('\${escHtml(x.telegram_id)}')" class="success">رفع الحظر</button>\`
      : \`<button onclick="quickBan('\${escHtml(x.telegram_id)}')" class="danger">حظر</button>\`) +
    \`<button onclick="quickRemoveUser('\${escHtml(x.telegram_id)}')" class="secondary">إزالة</button>\`
  );

  renderList(document.getElementById("my_bots_list"), d.my_bots || [], x =>
    \`<b>#\${escHtml(x.id)} \${escHtml(x.name)}</b> (\${escHtml(x.username_or_url)})<div class="muted">\${escHtml(x.description || "")}</div>\` +
    \`<button onclick="delMyBot(\${Number(x.id)})" class="danger">حذف</button>\`
  );

  renderList(document.getElementById("ad_plans_list"), d.ad_plans || [], x =>
    \`<b>#\${escHtml(x.id)} \${escHtml(x.label)}</b> — \${escHtml(x.duration_hours)} ساعة — <b>\${escHtml(x.price_text)}</b> \` +
    \`<button onclick="delPlan(\${Number(x.id)})" class="danger">حذف</button>\`
  );

  renderList(document.getElementById("ad_reqs"), d.ad_requests || [], x =>
    \`<b>طلب #\${escHtml(x.id)}</b> | مستخدم: <code>\${escHtml(x.telegram_id)}</code> | المدة: <b>\${escHtml(x.duration_label)}</b> | السعر: <b>\${escHtml(x.price_text)}</b><br>\` +
    \`النص: \${escHtml(x.ad_text)}<br>\` +
    (x.ad_url ? \`الرابط: \${escHtml(x.ad_url)}<br>\` : "") +
    (x.phone ? \`الهاتف: \${escHtml(x.phone)}<br>\` : "") +
    \`<button onclick="adDecision(\${Number(x.id)},'approve')">موافقة ونشر</button>\` +
    \`<button onclick="adDecision(\${Number(x.id)},'reject')" class="danger">رفض</button>\`
  );

  renderList(document.getElementById("all_ads_list"), d.all_ads || [], x =>
    \`<b>#\${escHtml(x.id)}</b> [\${escHtml(x.status)}] — \${escHtml(x.duration_label)} (\${escHtml(x.price_text)}) — \${escHtml(String(x.ad_text || "").slice(0, 70))} \` +
    (x.status === "needs_review" ? \`<div class="muted">توقف النشر بعد انقطاع غير محسوم. افحص القناة يدوياً قبل إعادة المحاولة.</div><button onclick="retryReviewedAd(\${Number(x.id)})" class="secondary">تأكيد عدم النشر وإعادة الطلب للانتظار</button>\` : \`\`) +
    \`<button onclick="deleteAdNow(\${Number(x.id)})" class="danger">حذف</button>\`
  );

  renderList(document.getElementById("sham_reqs"), d.sham_exchanges || [], x =>
    \`<b>طلب #\${escHtml(x.id)}</b> | العميل: <code>\${escHtml(x.telegram_id)}</code><br>\` +
    \`الزوج: <b>\${escHtml(x.from_currency || x.currency_code)} → \${escHtml(x.to_currency || "—")}</b> | المرسل: <b>\${escHtml(x.sent_amount)} \${escHtml(x.from_currency || x.currency_code)}</b><br>\` +
    \`المطلوب إرساله: <b>\${escHtml(x.total_to_send ?? x.sent_amount)}</b><br>\` +
    \`الأجور: <b>\${escHtml(x.fee_amount ?? "—")} \${escHtml(x.fee_currency || "")}</b> (\${escHtml(x.fee_mode || "قديم")}) | المتوقع: <b>\${escHtml(x.expected_receive ?? "—")} \${escHtml(x.to_currency || "")}</b><br>\` +
    \`السعر المطبق: \${escHtml(x.applied_rate ?? "—")} | رقم العملية: <code>\${escHtml(x.tx_id)}</code> | الاستلام: \${escHtml(x.recipient_info)}<br>\` +
    \`<button onclick="shamComplete(\${Number(x.id)})">تأكيد وإرسال</button>\` +
    \`<button onclick="shamReject(\${Number(x.id)})" class="danger">رفض</button>\`
  );

  renderList(document.getElementById("support"), d.support || [], x =>
    \`<b>#\${escHtml(x.id)}</b> من <code>\${escHtml(x.telegram_id)}</code>: \${escHtml(x.message)}<br>\` +
    \`<input id="rep_\${Number(x.id)}" placeholder="اكتب الرد">\` +
    \`<button onclick="replySupport('\${escHtml(x.telegram_id)}',\${Number(x.id)})">إرسال الرد</button>\`
  );

  renderList(document.getElementById("logs"), d.logs || [], x =>
    \`<b>\${escHtml(adminActionLabel(x.action))}</b>: \${escHtml(readableLogDetails(x.details) || "لا توجد تفاصيل إضافية")} <span class="muted">(\${escHtml(x.created_at_syria || x.created_at)})</span>\`
  );
}

async function run(fn) {
  if (BUSY) return;
  BUSY = true;
  document.querySelectorAll("button").forEach(b => b.disabled = true);
  try {
    await fn();
  } catch (e) {
    show("خطأ: " + e.message);
  } finally {
    BUSY = false;
    document.querySelectorAll("button").forEach(b => b.disabled = false);
  }
}

const syncNow = () => run(async () => { const d = await apiCall("/sync", {}); await load(); show("تم التحديث: " + d.currencies + " عملة و" + d.gold + " ذهب"); });
const advanceBroadcastNow = () => run(async () => { await apiCall("/broadcast/step", {}); await load(); show("تم تنفيذ دفعة إذاعة إضافية"); });
const setMode = mode => run(async () => { await apiCall("/mode", { mode }); await load(); show("تم تغيير الوضع إلى " + mode); });
const toggleMaint = () => run(async () => { const d = await apiCall("/maintenance/toggle", {}); await load(); show("وضع الصيانة: " + (d.maintenance_mode === "1" ? "مفعل" : "معطل")); });
const toggleMenu = () => run(async () => { const d = await apiCall("/menu/toggle", {}); await load(); show("قائمة المستخدم: " + (d.show_menu === "1" ? "ظاهرة" : "مخفية")); });
const toggleFluct = () => run(async () => { const d = await apiCall("/fluct/toggle", {}); await load(); show("نشر التقلبات: " + (d.fluct_alert_enabled === "1" ? "مفعل" : "معطل")); });
const toggleFsub = () => run(async () => { const d = await apiCall("/fsub/toggle", {}); await load(); show("الاشتراك الإجباري: " + (d.force_sub_enabled === "1" ? "مفعل" : "معطل")); });
const toggleAd = () => run(async () => { const d = await apiCall("/ad/toggle", {}); await load(); show("الإعلان الممول: " + (d.ad_enabled === "1" ? "مفعل" : "معطل")); });
const resetDb = () => run(async () => {
  if (!confirm("تحذير: سيتم حذف المستخدمين والطلبات والتنبيهات والسجلات التشغيلية. هل تريد المتابعة؟")) return;
  const confirmation = prompt("للتأكيد اكتب RESET بالحروف الإنجليزية:");
  if (confirmation !== "RESET") return show("تم إلغاء التصفير؛ لم يتم حذف أي بيانات.");
  await apiCall("/db/reset", {});
  await load();
  show("تم تصفير قواعد البيانات التشغيلية بنجاح");
});

const banUserWeb = () => run(async () => {
  const target_id = document.getElementById("u_target_id").value.trim();
  const reason = document.getElementById("u_ban_reason").value.trim();
  await apiCall("/users/ban", { target_id, reason });
  await load();
  show("تم حظر المستخدم " + target_id);
});
const unbanUserWeb = () => run(async () => {
  const target_id = document.getElementById("u_target_id").value.trim();
  await apiCall("/users/unban", { target_id });
  await load();
  show("تم رفع الحظر عن " + target_id);
});
const removeUserWeb = () => run(async () => {
  const target_id = document.getElementById("u_target_id").value.trim();
  if (!confirm("إزالة المستخدم نهائياً؟")) return;
  await apiCall("/users/remove", { target_id });
  await load();
  show("تمت إزالة المستخدم " + target_id);
});
const quickBan = target_id => run(async () => { await apiCall("/users/ban", { target_id, reason: "محظور من لوحة الإدارة" }); await load(); show("تم حظر " + target_id); });
const quickUnban = target_id => run(async () => { await apiCall("/users/unban", { target_id }); await load(); show("تم رفع الحظر عن " + target_id); });
const quickRemoveUser = target_id => run(async () => { if (!confirm("إزالة المستخدم نهائياً؟")) return; await apiCall("/users/remove", { target_id }); await load(); show("تمت إزالة " + target_id); });

const saveFluctAndFsub = () => run(async () => {
  await apiCall("/fluct/config", {
    min_pct: Number(document.getElementById("fluct_pct").value.trim()),
    cooldown_min: Number(document.getElementById("fluct_cd").value.trim())
  });
  await apiCall("/fsub/config", {
    channel: document.getElementById("fsub_ch").value.trim(),
    url: document.getElementById("fsub_url").value.trim()
  });
  await load();
  show("تم حفظ إعدادات التقلبات والاشتراك الإجباري");
});

const saveRate = () => run(async () => {
  await apiCall("/rate", {
    code: document.getElementById("cc").value.trim().toUpperCase(),
    buy: Number(document.getElementById("buy").value),
    sell: Number(document.getElementById("sell").value)
  });
  await load();
  show("تم حفظ السعر");
});

const saveGold = () => run(async () => {
  await apiCall("/gold", {
    karat: Number(document.getElementById("karat").value),
    price_syp: Number(document.getElementById("gprice").value)
  });
  await load();
  show("تم حفظ سعر الذهب");
});

const broadcast = () => run(async () => {
  const text = document.getElementById("bcast").value.trim();
  if (!text) return show("أدخل نص الإذاعة");
  const d = await apiCall("/broadcast", { text });
  document.getElementById("bcast").value = "";
  await load();
  show(\`تمت جدولة الإذاعة #\${d.jobId} (المُرسَل: \${d.sent} / \${d.totalTargets} - الحالة: \${d.status})\`);
});

const saveShamLink = () => run(async () => { await apiCall("/sham/link", { link: document.getElementById("sham_link").value.trim() }); await load(); show("تم حفظ رابط شام كاش"); });
const saveShamConfig = () => run(async () => {
  await apiCall("/sham/config", {
    fee_per_100_usd: Number(document.getElementById("sham_fee100").value),
    buy_margin_pct: Number(document.getElementById("sham_buy_margin").value),
    sell_margin_pct: Number(document.getElementById("sham_sell_margin").value)
  });
  await load();
  show("تم حفظ إعدادات الصرافة");
});
const saveBotDev = () => run(async () => { await apiCall("/bot-dev", { text: document.getElementById("bot_dev").value.trim() }); await load(); show("تم حفظ نص صناعة البوتات"); });
const saveSupportBot = () => run(async () => { await apiCall("/support-bot", { text: document.getElementById("sup_bot").value.trim() }); await load(); show("تم حفظ نص دعم البوت"); });
const addMyBot = () => run(async () => {
  await apiCall("/my-bots/add", {
    name: document.getElementById("mb_name").value.trim(),
    username_or_url: document.getElementById("mb_url").value.trim(),
    description: document.getElementById("mb_desc").value.trim()
  });
  document.getElementById("mb_name").value = "";
  document.getElementById("mb_url").value = "";
  document.getElementById("mb_desc").value = "";
  await load();
  show("تمت إضافة البوت للقائمة");
});
const delMyBot = id => run(async () => { await apiCall("/my-bots/delete", { id }); await load(); show("تم حذف البوت"); });

const saveAdPromo = () => run(async () => { await apiCall("/ad/promo", { text: document.getElementById("ad_promo").value.trim() }); await load(); show("تم حفظ النص التحفيزي"); });
const addPlan = () => run(async () => {
  await apiCall("/ad/plans/add", {
    label: document.getElementById("plan_label").value.trim(),
    duration_hours: Number(document.getElementById("plan_hours").value),
    price_text: document.getElementById("plan_price").value.trim()
  });
  document.getElementById("plan_label").value = "";
  document.getElementById("plan_hours").value = "";
  document.getElementById("plan_price").value = "";
  await load();
  show("تمت إضافة الباقة");
});
const delPlan = id => run(async () => { await apiCall("/ad/plans/delete", { id }); await load(); show("تم حذف الباقة"); });
const adDecision = (id, decision) => run(async () => { const d = await apiCall("/ad/decision", { id, decision }); await load(); show(decision === "approve" ? \`تم نشر الإعلان وجدولة إذاعة مهمة #\${d.jobId || ""}\` : "تم رفض الطلب"); });
const retryReviewedAd = id => run(async () => {
  if (!confirm("تأكدت بنفسك من عدم نشر الإعلان في القناة؟ إذا كان قد نُشر فلا تعِد المحاولة حتى لا يتكرر.")) return;
  await apiCall("/ads/retry-reviewed", { id });
  await load();
  show("أعيد الطلب إلى قائمة الانتظار بعد تأكيدك.");
});
const deleteAdNow = id => run(async () => { await apiCall("/ad/delete", { id }); await load(); show("تم حذف الإعلان #" + id); });

const shamComplete = id => run(async () => {
  const delivered_amount = document.getElementById("sham_deliv_" + id).value.trim();
  const note = document.getElementById("sham_note_" + id).value.trim();
  await apiCall("/sham/decision", { id, decision: "complete", delivered_amount, note });
  await load();
  show("تم إتمام طلب شام كاش #" + id);
});
const shamReject = id => run(async () => { await apiCall("/sham/decision", { id, decision: "reject" }); await load(); show("تم رفض طلب شام كاش #" + id); });

const addFaq = () => run(async () => { await apiCall("/faq", { question: document.getElementById("fq").value.trim(), answer: document.getElementById("fa").value.trim() }); await load(); show("تمت الإضافة"); });
const saveContact = () => run(async () => { await apiCall("/contact", { contact: document.getElementById("contact").value.trim() }); await load(); show("تم حفظ التواصل"); });
const replySupport = (telegram_id, id) => run(async () => {
  const message = document.getElementById("rep_" + id).value.trim();
  if (!message) return show("اكتب الرد");
  await apiCall("/support/reply", { telegram_id, id, message });
  await load();
  show("تم إرسال الرد");
});

if (K) {
  document.getElementById("key").value = K;
  login();
}
</script>
</body>
</html>`;
}



function scratchPickPrize(prizes) {
  const units = prizes.map(p => Math.round(Number(p.probability) * 100));
  const total = units.reduce((a,b) => a+b, 0);
  if (total > 10000) throw new Error("Scratch prize probabilities exceed 100%");
  const range = 0x100000000, limit = Math.floor(range / 10000) * 10000;
  let word;
  do { word = crypto.getRandomValues(new Uint32Array(1))[0]; } while (word >= limit);
  const roll = word % 10000;
  let edge = 0;
  for (let i=0;i<prizes.length;i++) {
    edge += units[i];
    if (roll < edge) return prizes[i];
  }
  return null;
}
async function handleScratchState(request,env) {
  if ((await setting(env,"scratch_enabled","0")) !== "1") return wheelCorsJson({ok:false,error:"اللعبة غير متاحة حالياً."},404);
  const parsed = await readJsonBodyLimited(request,12000);
  if (!parsed.ok) return wheelCorsJson({ok:false,error:parsed.error},parsed.status);
  const uid = await verifyWheelInitData(parsed.value.initData,env.BOT_TOKEN);
  if (!uid) return wheelCorsJson({ok:false,error:"تعذر التحقق من حساب Telegram."},401);
  const user = await database(env).prepare("SELECT is_banned FROM users WHERE telegram_id=?").bind(uid).first();
  if (!user || Number(user.is_banned)===1) return wheelCorsJson({ok:false,error:"الحساب غير متاح."},403);
  const [account,active] = await Promise.all([
    database(env).prepare("SELECT cached_balance FROM points_accounts WHERE telegram_id=?").bind(uid).first(),
    database(env).prepare("SELECT id,cost FROM scratch_rounds WHERE telegram_id=? AND status='open' ORDER BY id DESC LIMIT 1").bind(uid).first()
  ]);
  const cost = Number(await setting(env,"scratch_cost","10"));
  if (!Number.isSafeInteger(cost) || cost < 1) return wheelCorsJson({ok:false,error:"إعداد تكلفة اللعبة غير صالح. يرجى مراجعة الإدارة."},503);
  return wheelCorsJson({ok:true,balance:Number(account?.cached_balance||0),cost,activeRoundId:active?Number(active.id):null});
}
async function handleScratchStart(request,env) {
  if ((await setting(env,"scratch_enabled","0")) !== "1") return wheelCorsJson({ok:false,error:"اللعبة غير متاحة حالياً."},404);
  const parsed = await readJsonBodyLimited(request,12000);
  if (!parsed.ok) return wheelCorsJson({ok:false,error:parsed.error},parsed.status);
  const body = parsed.value;
  const uid = await verifyWheelInitData(body.initData,env.BOT_TOKEN);
  if (!uid) return wheelCorsJson({ok:false,error:"تعذر التحقق من حساب Telegram."},401);
  const user = await database(env).prepare("SELECT is_banned FROM users WHERE telegram_id=?").bind(uid).first();
  if (!user || Number(user.is_banned)===1) return wheelCorsJson({ok:false,error:"الحساب غير متاح."},403);
  const requestKey = String(body.requestKey||"");
  if (!/^[a-f0-9-]{20,64}$/i.test(requestKey)) return wheelCorsJson({ok:false,error:"معرف المحاولة غير صالح."},400);
  const db = database(env);
  const prior = await db.prepare("SELECT id,status,cost,selected_card,prize_label,points_awarded FROM scratch_rounds WHERE request_key=? AND telegram_id=?").bind(requestKey,uid).first();
  if (prior) {
    const balance = await db.prepare("SELECT cached_balance FROM points_accounts WHERE telegram_id=?").bind(uid).first();
    return wheelCorsJson({ok:true,roundId:Number(prior.id),cost:Number(prior.cost),balance:Number(balance?.cached_balance||0),reused:true,completed:prior.status==="revealed",selectedCard:prior.selected_card,prizeLabel:prior.prize_label,pointsAwarded:Number(prior.points_awarded||0)});
  }
  const active = await db.prepare("SELECT id,cost FROM scratch_rounds WHERE telegram_id=? AND status='open' ORDER BY id DESC LIMIT 1").bind(uid).first();
  if (active) {
    const balance = await db.prepare("SELECT cached_balance FROM points_accounts WHERE telegram_id=?").bind(uid).first();
    return wheelCorsJson({ok:true,roundId:Number(active.id),cost:Number(active.cost),balance:Number(balance?.cached_balance||0),reused:true});
  }
  const cost = Number(await setting(env,"scratch_cost","10"));
  if (!Number.isSafeInteger(cost) || cost < 1 || cost > 1000000000) return wheelCorsJson({ok:false,error:"إعداد تكلفة اللعبة غير صالح."},503);
  const prizeRows = await db.prepare("SELECT id,label,points,probability FROM scratch_prizes WHERE active=1 AND probability>0 ORDER BY sort_order,id").all();
  const prizes = prizeRows.results || [];
  const totalUnits = prizes.reduce((n,p)=>n+Math.round(Number(p.probability)*100),0);
  if (totalUnits > 10000) return wheelCorsJson({ok:false,error:"إعدادات نسب الجوائز غير صحيحة؛ مجموعها يتجاوز 100%."},409);
  const selected = [];
  try { for (let i=0;i<6;i++) selected.push(scratchPickPrize(prizes)); }
  catch { return wheelCorsJson({ok:false,error:"تعذر قراءة إعدادات الجوائز."},409); }
  await db.prepare("INSERT OR IGNORE INTO points_accounts(telegram_id) VALUES(?)").bind(uid).run();
  const stamp = now();
  const statements = [
    db.prepare("INSERT OR IGNORE INTO scratch_rounds(telegram_id,cost,status,request_key,created_at) VALUES(?,?,'creating',?,?)").bind(uid,cost,requestKey,stamp),
    db.prepare("UPDATE points_accounts SET cached_balance=cached_balance-?,updated_at=? WHERE telegram_id=? AND cached_balance>=? AND changes()=1").bind(cost,stamp,uid,cost),
    db.prepare("UPDATE scratch_rounds SET status='open' WHERE request_key=? AND telegram_id=? AND status='creating' AND changes()=1").bind(requestKey,uid),
    db.prepare("INSERT INTO points_ledger(telegram_id,amount_signed,operation_type,source_type,source_id,customer_description,idempotency_key) SELECT ?,?,'scratch_attempt_cost','scratch',?,'تكلفة محاولة اكشط واربح',? WHERE EXISTS(SELECT 1 FROM scratch_rounds WHERE request_key=? AND telegram_id=? AND status='open') AND NOT EXISTS(SELECT 1 FROM points_ledger WHERE idempotency_key=?)").bind(uid,-cost,requestKey,"scratch_cost:"+requestKey,requestKey,uid,"scratch_cost:"+requestKey)
  ];
  for (let i=0;i<6;i++) {
    const p = selected[i];
    statements.push(db.prepare("INSERT OR IGNORE INTO scratch_cards(round_id,card_index,prize_id,prize_label,points_awarded) SELECT id,?,?,?,? FROM scratch_rounds WHERE request_key=? AND telegram_id=? AND status='open'").bind(i,p?.id||null,p?String(p.label):"حظ أوفر",p?Number(p.points):0,requestKey,uid));
  }
  try { await db.batch(statements); }
  catch (e) {
    const activeAfterRace = await db.prepare("SELECT id,cost FROM scratch_rounds WHERE telegram_id=? AND status='open' ORDER BY id DESC LIMIT 1").bind(uid).first();
    if (activeAfterRace) {
      const currentBalance = await db.prepare("SELECT cached_balance FROM points_accounts WHERE telegram_id=?").bind(uid).first();
      return wheelCorsJson({ok:true,roundId:Number(activeAfterRace.id),cost:Number(activeAfterRace.cost),balance:Number(currentBalance?.cached_balance||0),reused:true});
    }
    throw e;
  }
  const round = await db.prepare("SELECT id,status,cost FROM scratch_rounds WHERE request_key=? AND telegram_id=?").bind(requestKey,uid).first();
  if (!round) return wheelCorsJson({ok:false,error:"تعذر إنشاء المحاولة. حاول مجدداً."},409);
  if (round.status !== "open") {
    await db.prepare("DELETE FROM scratch_rounds WHERE id=? AND status='creating'").bind(round.id).run();
    const account = await db.prepare("SELECT cached_balance FROM points_accounts WHERE telegram_id=?").bind(uid).first();
    return wheelCorsJson({ok:false,error:"رصيد النقاط غير كافٍ. تحتاج إلى "+cost+" نقطة لبدء محاولة جديدة.",balance:Number(account?.cached_balance||0),cost},409);
  }
  const account = await db.prepare("SELECT cached_balance FROM points_accounts WHERE telegram_id=?").bind(uid).first();
  return wheelCorsJson({ok:true,roundId:Number(round.id),cost:Number(round.cost),balance:Number(account?.cached_balance||0)});
}
async function handleScratchReveal(request,env) {
  if ((await setting(env,"scratch_enabled","0")) !== "1") return wheelCorsJson({ok:false,error:"اللعبة غير متاحة حالياً."},404);
  const parsed = await readJsonBodyLimited(request,12000);
  if (!parsed.ok) return wheelCorsJson({ok:false,error:parsed.error},parsed.status);
  const body = parsed.value;
  const uid = await verifyWheelInitData(body.initData,env.BOT_TOKEN);
  if (!uid) return wheelCorsJson({ok:false,error:"تعذر التحقق من حساب Telegram."},401);
  const user = await database(env).prepare("SELECT is_banned FROM users WHERE telegram_id=?").bind(uid).first();
  if (!user || Number(user.is_banned)===1) return wheelCorsJson({ok:false,error:"الحساب غير متاح."},403);
  const roundId = Number(body.roundId), cardIndex = Number(body.cardIndex);
  if (!Number.isSafeInteger(roundId)||roundId<1||!Number.isInteger(cardIndex)||cardIndex<0||cardIndex>5) return wheelCorsJson({ok:false,error:"البطاقة أو المحاولة غير صالحة."},400);
  const db = database(env);
  const round = await db.prepare("SELECT id,status,selected_card,prize_label,points_awarded FROM scratch_rounds WHERE id=? AND telegram_id=?").bind(roundId,uid).first();
  if (!round) return wheelCorsJson({ok:false,error:"المحاولة غير موجودة."},404);
  if (round.status==="revealed") {
    if (Number(round.selected_card)!==cardIndex) return wheelCorsJson({ok:false,error:"لقد اخترت بطاقة أخرى في هذه المحاولة."},409);
    const balance = await db.prepare("SELECT cached_balance FROM points_accounts WHERE telegram_id=?").bind(uid).first();
    return wheelCorsJson({ok:true,roundId,cardIndex,prizeLabel:String(round.prize_label||"حظ أوفر"),pointsAwarded:Number(round.points_awarded||0),balance:Number(balance?.cached_balance||0),replayed:true});
  }
  if (round.status!=="open") return wheelCorsJson({ok:false,error:"المحاولة غير جاهزة للكشف."},409);
  const card = await db.prepare("SELECT prize_id,prize_label,points_awarded FROM scratch_cards WHERE round_id=? AND card_index=?").bind(roundId,cardIndex).first();
  if (!card) return wheelCorsJson({ok:false,error:"تعذر العثور على البطاقة."},404);
  const stamp = now(), award = Number(card.points_awarded||0);
  await db.batch([
    db.prepare("UPDATE scratch_rounds SET status='revealed',selected_card=?,prize_id=?,prize_label=?,points_awarded=?,revealed_at=? WHERE id=? AND telegram_id=? AND status='open'").bind(cardIndex,card.prize_id||null,String(card.prize_label),award,stamp,roundId,uid),
    db.prepare("UPDATE points_accounts SET cached_balance=cached_balance+?,updated_at=? WHERE telegram_id=? AND changes()=1").bind(award,stamp,uid),
    db.prepare("INSERT INTO points_ledger(telegram_id,amount_signed,operation_type,source_type,source_id,customer_description,idempotency_key) SELECT ?,?,'scratch_prize','scratch',?,'جائزة اكشط واربح',? WHERE changes()=1 AND ?>0").bind(uid,award,String(roundId),"scratch_award:"+roundId,award)
  ]);
  const finalRound = await db.prepare("SELECT status,selected_card,prize_label,points_awarded FROM scratch_rounds WHERE id=? AND telegram_id=?").bind(roundId,uid).first();
  if (!finalRound || finalRound.status!=="revealed" || Number(finalRound.selected_card)!==cardIndex) return wheelCorsJson({ok:false,error:"تم اختيار بطاقة أخرى لهذه المحاولة."},409);
  const balance = await db.prepare("SELECT cached_balance FROM points_accounts WHERE telegram_id=?").bind(uid).first();
  return wheelCorsJson({ok:true,roundId,cardIndex,prizeLabel:String(finalRound.prize_label||"حظ أوفر"),pointsAwarded:Number(finalRound.points_awarded||0),balance:Number(balance?.cached_balance||0)});
}

const GT_LINES=[[1,1,1,1,1],[0,0,0,0,0],[2,2,2,2,2],[0,1,2,1,0],[2,1,0,1,2],[0,0,1,2,2],[2,2,1,0,0],[1,0,0,0,1],[1,2,2,2,1],[0,1,1,1,2]];
const GT_SYMBOLS=[{id:"lemon",pay:[0,0,2,5,12]},{id:"cherry",pay:[0,0,2,5,12]},{id:"orange",pay:[0,0,2,6,14]},{id:"plum",pay:[0,0,3,7,16]},{id:"grape",pay:[0,0,4,9,20]},{id:"melon",pay:[0,0,5,12,28]},{id:"bell",pay:[0,0,7,18,40]},{id:"star",pay:[0,0,8,24,60]},{id:"gem",pay:[0,0,12,35,90]},{id:"tree",pay:[0,0,15,50,150]}];
const GT_ICONS={lemon:"🍋",cherry:"🍒",orange:"🍊",plum:"🍆",grape:"🍇",melon:"🍉",bell:"🔔",star:"⭐",gem:"💎",tree:"🌳"};
function gtRand(n){const lim=Math.floor(4294967296/n)*n;let v;do{v=crypto.getRandomValues(new Uint32Array(1))[0]}while(v>=lim);return v%n;}
function gtGrid(ww,sw){const symbols=GT_SYMBOLS.map(x=>({id:x.id,w:x.id==="tree"?ww:(x.id==="star"||x.id==="gem"?sw:({lemon:18,cherry:17,orange:16,plum:15,grape:13,melon:9,bell:7}[x.id]))}));return Array.from({length:5},()=>Array.from({length:3},()=>{let n=gtRand(symbols.reduce((a,x)=>a+x.w,0)),x=symbols[0];for(const q of symbols){n-=q.w;if(n<0){x=q;break;}}return{id:x.id,mult:x.id==="tree"?[2,3,5][gtRand(3)]:1};}));}
function gtEval(g,bet){const wins=[];let total=0;for(let i=0;i<GT_LINES.length;i++){const rows=GT_LINES[i],c=rows.map((r,j)=>g[j][r]),target=c.find(x=>x.id!=="tree")?.id||"tree";if(target==="star"||target==="gem")continue;let n=0,m=1;for(const x of c){if(x.id!==target&&x.id!=="tree")break;n++;if(x.id==="tree")m*=x.mult;}if(n>=3){const p=GT_SYMBOLS.find(x=>x.id===target).pay[n],v=Math.floor(bet*p*m);if(v){wins.push({line:i+1,rows,count:n,amount:v,multiplier:m});total+=v;}}}const scat=g.flat().filter(x=>x.id==="star"||x.id==="gem").length;if(scat>=3){const v=Math.floor(bet*(scat>=5?12:scat===4?5:2));wins.push({line:0,count:scat,amount:v});total+=v;}return{wins,total:Math.min(total,bet*500,1000000000)};}
async function gtConfig(env){const m=await settingsMany(env,["golden_tree_enabled","golden_tree_bets","golden_tree_bonus_cost","golden_tree_bonus_spins","golden_tree_bonus_packages","golden_tree_wild_weight","golden_tree_scatter_weight"]);let bets=[20,40,80,100,200];try{const x=JSON.parse(m.get("golden_tree_bets")||"[]");if(Array.isArray(x))bets=x.map(Number).filter(n=>Number.isSafeInteger(n)&&n>0).slice(0,8)}catch{}const bonusCost=Number(m.get("golden_tree_bonus_cost")||5000),bonusSpins=Number(m.get("golden_tree_bonus_spins")||5);let packages=[];try{const x=JSON.parse(m.get("golden_tree_bonus_packages")||"[]");if(Array.isArray(x))packages=x.filter(p=>p&&["wild1","wild2","wild3","mystery"].includes(p.id)&&Number.isSafeInteger(Number(p.cost))&&Number(p.cost)>0&&Number.isSafeInteger(Number(p.spins))&&Number(p.spins)>0&&Number(p.spins)<=50).map(p=>({id:p.id,cost:Number(p.cost),spins:Number(p.spins)}))}catch{}const ids=["wild1","wild2","wild3","mystery"];if(packages.length!==4||ids.some(id=>!packages.some(p=>p.id===id)))packages=ids.map(id=>({id,cost:bonusCost,spins:bonusSpins}));return{enabled:m.get("golden_tree_enabled")==="1",bets:bets.length?bets:[20,40,80,100,200],bonusCost,bonusSpins,packages,wild:Number(m.get("golden_tree_wild_weight")||2),scatter:Number(m.get("golden_tree_scatter_weight")||3)};}
async function gtAuth(req,env){const p=await readJsonBodyLimited(req,12000);if(!p.ok)return{res:wheelCorsJson({ok:false,error:p.error},p.status)};const uid=await verifyWheelInitData(p.value.initData,env.BOT_TOKEN);if(!uid)return{res:wheelCorsJson({ok:false,error:"تعذر التحقق من Telegram."},401)};const u=await database(env).prepare("SELECT is_banned FROM users WHERE telegram_id=?").bind(uid).first();if(!u||Number(u.is_banned)===1)return{res:wheelCorsJson({ok:false,error:"الحساب غير متاح."},403)};return{uid,b:p.value};}
async function handleGoldenTreeState(req,env){const a=await gtAuth(req,env);if(a.res)return a.res;const c=await gtConfig(env);if(!c.enabled)return wheelCorsJson({ok:false,error:"اللعبة متوقفة."},404);const [bal,b]=await Promise.all([database(env).prepare("SELECT cached_balance FROM points_accounts WHERE telegram_id=?").bind(a.uid).first(),database(env).prepare("SELECT id,bet_points,spins_remaining FROM golden_tree_bonus_sessions WHERE telegram_id=? AND status='active' ORDER BY id DESC LIMIT 1").bind(a.uid).first()]);return wheelCorsJson({ok:true,balance:Number(bal?.cached_balance||0),bets:c.bets,bonusCost:c.bonusCost,bonusSpins:c.bonusSpins,bonusPackages:c.packages,bonus:b?{id:Number(b.id),bet:Number(b.bet_points),remaining:Number(b.spins_remaining)}:null});}
async function gtSpinCore(uid,key,bet,bonusId,env){const db=database(env),c=await gtConfig(env),grid=gtGrid(c.wild,c.scatter),r=gtEval(grid,bet),stamp=now();await db.prepare("INSERT OR IGNORE INTO points_accounts(telegram_id) VALUES(?)").bind(uid).run();let batch;if(bonusId){batch=await db.batch([db.prepare("UPDATE golden_tree_bonus_sessions SET spins_remaining=spins_remaining-1,total_win=total_win+?,status=CASE WHEN spins_remaining<=1 THEN 'completed' ELSE 'active' END,updated_at=? WHERE id=? AND telegram_id=? AND status='active' AND spins_remaining>0").bind(r.total,stamp,bonusId,uid),db.prepare("INSERT INTO golden_tree_spins(telegram_id,request_key,bet_points,cost_points,win_points,grid_json,win_lines_json,bonus_session_id,created_at) SELECT ?,?,?,0,?,?,?,?,? WHERE changes()=1").bind(uid,key,bet,r.total,JSON.stringify(grid),JSON.stringify(r.wins),bonusId,stamp),db.prepare("UPDATE points_accounts SET cached_balance=cached_balance+?,updated_at=? WHERE telegram_id=? AND EXISTS(SELECT 1 FROM golden_tree_spins WHERE request_key=?)").bind(r.total,stamp,uid,key),db.prepare("INSERT INTO points_ledger(telegram_id,amount_signed,operation_type,source_type,source_id,customer_description,idempotency_key,created_at) SELECT ?,?,'golden_tree_bonus_win','golden_tree',?,'جائزة علاوة Golden Tree',?,? WHERE changes()=1 AND ?>0").bind(uid,r.total,key,"gt_bonus_win:"+key,stamp,r.total)]);}else{batch=await db.batch([db.prepare("UPDATE points_accounts SET cached_balance=cached_balance-?,updated_at=? WHERE telegram_id=? AND cached_balance>=?").bind(bet,stamp,uid,bet),db.prepare("INSERT INTO points_ledger(telegram_id,amount_signed,operation_type,source_type,source_id,customer_description,idempotency_key,created_at) SELECT ?,?,'golden_tree_bet','golden_tree',?,'رهان Golden Tree',?,? WHERE changes()=1").bind(uid,-bet,key,"gt_bet:"+key,stamp),db.prepare("INSERT INTO golden_tree_spins(telegram_id,request_key,bet_points,cost_points,win_points,grid_json,win_lines_json,created_at) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM points_ledger WHERE idempotency_key=?)").bind(uid,key,bet,bet,r.total,JSON.stringify(grid),JSON.stringify(r.wins),stamp,"gt_bet:"+key),db.prepare("UPDATE points_accounts SET cached_balance=cached_balance+?,updated_at=? WHERE telegram_id=? AND EXISTS(SELECT 1 FROM golden_tree_spins WHERE request_key=?)").bind(r.total,stamp,uid,key),db.prepare("INSERT INTO points_ledger(telegram_id,amount_signed,operation_type,source_type,source_id,customer_description,idempotency_key,created_at) SELECT ?,?,'golden_tree_win','golden_tree',?,'جائزة Golden Tree',?,? WHERE changes()=1 AND ?>0").bind(uid,r.total,key,"gt_win:"+key,stamp,r.total)]);}
if(Number(batch?.[0]?.meta?.changes||0)!==1)return{ok:false};const bal=await db.prepare("SELECT cached_balance FROM points_accounts WHERE telegram_id=?").bind(uid).first();let extra={};if(bonusId){const q=await db.prepare("SELECT spins_remaining,total_win FROM golden_tree_bonus_sessions WHERE id=?").bind(bonusId).first();extra={remaining:Number(q?.spins_remaining||0),totalWin:Number(q?.total_win||0)};}return{ok:true,grid,wins:r.wins,bet,cost:bonusId?0:bet,win:r.total,balance:Number(bal?.cached_balance||0),...extra};}
async function handleGoldenTreeSpin(req,env){const a=await gtAuth(req,env);if(a.res)return a.res;const c=await gtConfig(env),key=String(a.b.requestKey||""),bet=Number(a.b.bet);if(!c.enabled)return wheelCorsJson({ok:false,error:"اللعبة متوقفة."},404);if(!/^[a-f0-9-]{20,64}$/i.test(key)||!c.bets.includes(bet))return wheelCorsJson({ok:false,error:"رهان غير صالح."},400);const old=await database(env).prepare("SELECT grid_json,win_lines_json,bet_points,cost_points,win_points FROM golden_tree_spins WHERE request_key=? AND telegram_id=?").bind(key,a.uid).first();if(old){const x=await database(env).prepare("SELECT cached_balance FROM points_accounts WHERE telegram_id=?").bind(a.uid).first();return wheelCorsJson({ok:true,grid:JSON.parse(old.grid_json),wins:JSON.parse(old.win_lines_json),bet:Number(old.bet_points),cost:Number(old.cost_points),win:Number(old.win_points),balance:Number(x?.cached_balance||0),replayed:true});}const r=await gtSpinCore(a.uid,key,bet,null,env);if(!r.ok){const x=await database(env).prepare("SELECT cached_balance FROM points_accounts WHERE telegram_id=?").bind(a.uid).first();return wheelCorsJson({ok:false,error:"رصيد النقاط غير كافٍ لهذا الرهان.",balance:Number(x?.cached_balance||0)},409);}return wheelCorsJson(r);}
async function handleGoldenTreeBonusBuy(req,env){const a=await gtAuth(req,env);if(a.res)return a.res;const c=await gtConfig(env),key=String(a.b.requestKey||""),bet=Number(a.b.bet),packageId=String(a.b.packageId||""),pack=c.packages.find(p=>p.id===packageId),uid=a.uid,db=database(env);if(!c.enabled)return wheelCorsJson({ok:false,error:"اللعبة متوقفة."},404);if(!/^[a-f0-9-]{20,64}$/i.test(key)||!c.bets.includes(bet)||!pack||!Number.isSafeInteger(pack.cost)||pack.cost<1||pack.cost>1e9||!Number.isSafeInteger(pack.spins)||pack.spins<1||pack.spins>50)return wheelCorsJson({ok:false,error:"بيانات شراء العلاوة غير صالحة."},400);const prior=await db.prepare("SELECT id,spins_remaining FROM golden_tree_bonus_sessions WHERE request_key=? AND telegram_id=?").bind(key,uid).first();if(prior)return wheelCorsJson({ok:true,bonusId:Number(prior.id),remaining:Number(prior.spins_remaining)});const active=await db.prepare("SELECT id FROM golden_tree_bonus_sessions WHERE telegram_id=? AND status='active' AND spins_remaining>0").bind(uid).first();if(active)return wheelCorsJson({ok:false,error:"أكمل العلاوة الحالية أولاً."},409);const stamp=now();await db.prepare("INSERT OR IGNORE INTO points_accounts(telegram_id) VALUES(?)").bind(uid).run();const r=await db.batch([db.prepare("UPDATE points_accounts SET cached_balance=cached_balance-?,updated_at=? WHERE telegram_id=? AND cached_balance>=?").bind(pack.cost,stamp,uid,pack.cost),db.prepare("INSERT INTO points_ledger(telegram_id,amount_signed,operation_type,source_type,source_id,customer_description,idempotency_key,created_at) SELECT ?,?,'golden_tree_bonus_buy','golden_tree',?,'شراء باقة علاوة Golden Tree',?,? WHERE changes()=1").bind(uid,-pack.cost,key,"gt_bonus_buy:"+key,stamp),db.prepare("INSERT INTO golden_tree_bonus_sessions(telegram_id,request_key,bet_points,purchase_cost,spins_total,spins_remaining,status,created_at,updated_at) SELECT ?,?,?,?,?,?,'active',?,? WHERE EXISTS(SELECT 1 FROM points_ledger WHERE idempotency_key=?)").bind(uid,key,bet,pack.cost,pack.spins,pack.spins,stamp,stamp,"gt_bonus_buy:"+key)]);if(Number(r?.[0]?.meta?.changes||0)!==1)return wheelCorsJson({ok:false,error:"رصيد النقاط لا يكفي لشراء العلاوة."},409);const q=await db.prepare("SELECT id,spins_remaining FROM golden_tree_bonus_sessions WHERE request_key=?").bind(key).first(),bal=await db.prepare("SELECT cached_balance FROM points_accounts WHERE telegram_id=?").bind(uid).first();return wheelCorsJson({ok:true,bonusId:Number(q.id),remaining:Number(q.spins_remaining),balance:Number(bal?.cached_balance||0)});}
async function handleGoldenTreeBonusSpin(req,env){const a=await gtAuth(req,env);if(a.res)return a.res;const c=await gtConfig(env);if(!c.enabled)return wheelCorsJson({ok:false,error:"اللعبة متوقفة."},404);const id=Number(a.b.bonusId),key=String(a.b.requestKey||""),uid=a.uid;if(!/^[a-f0-9-]{20,64}$/i.test(key)||!Number.isSafeInteger(id)||id<1)return wheelCorsJson({ok:false,error:"طلب غير صالح."},400);const db=database(env),old=await db.prepare("SELECT grid_json,win_lines_json,bet_points,win_points FROM golden_tree_spins WHERE request_key=? AND telegram_id=?").bind(key,uid).first();if(old){const x=await db.prepare("SELECT cached_balance FROM points_accounts WHERE telegram_id=?").bind(uid).first(),q=await db.prepare("SELECT spins_remaining,total_win FROM golden_tree_bonus_sessions WHERE id=?").bind(id).first();return wheelCorsJson({ok:true,grid:JSON.parse(old.grid_json),wins:JSON.parse(old.win_lines_json),bet:Number(old.bet_points),win:Number(old.win_points),balance:Number(x?.cached_balance||0),remaining:Number(q?.spins_remaining||0),totalWin:Number(q?.total_win||0),replayed:true});}const q=await db.prepare("SELECT bet_points,spins_remaining FROM golden_tree_bonus_sessions WHERE id=? AND telegram_id=? AND status='active'").bind(id,uid).first();if(!q||Number(q.spins_remaining)<1)return wheelCorsJson({ok:false,error:"لا توجد جولات علاوة متبقية."},409);const r=await gtSpinCore(uid,key,Number(q.bet_points),id,env);return r.ok?wheelCorsJson(r):wheelCorsJson({ok:false,error:"تعذر إكمال جولة العلاوة."},409);}
const GT_SYMBOLS_DATA_URI = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzMjAiIGhlaWdodD0iMjQwIiB2aWV3Qm94PSIwIDAgMzIwIDI0MCI+PGltYWdlIHdpZHRoPSIzMjAiIGhlaWdodD0iMjQwIiBocmVmPSJkYXRhOmltYWdlL3dlYnA7YmFzZTY0LGg5VGh6emhvVTlHSDZuZEJDMjFBbTZ5VXJWcU1lQVlZSzZCNE9jVU92MGd6U2wrcTVHVjcxamh4dGorTm9FQWo4dFUvcjdqNldDSWpiZlhBNVlFVWRzSGlKaUpDUnpZUnQ0ejRHZyt0d3RjOS94WFRqRDZjM0tma21vbmZQeXk0a1VsNERLVXM0UWREcEF2eGxUZlZodjhFTUJSUXJkWjFGTENmVkpjdTVqZXZ2QkZJZ2NLU2hsaGYxelFnN2FCd2cwR0NORFhSM2FpR2IxZ2ZFMkhDTWxpOTJCVktQSkEzSC9MbnBoKytqMDJXS2FSVXV1dHR3bms4NXJNdFhnOVVINERzcERXYnN0TFVFZU1abGhTQzB6azIyQmJJWTFzbUN1T3htMGdaWmNLUlZvbWpBZVVqS3pBdFFZMFB3REpLaGc5VG9pYnEzbXVBY0s4L1phYUlYVjlBcnNxZVk0eHBBZ3FLUFRBUVFFb2tBa1EvNDNlWkdwSWQ1YTJsNWtnMDQxWDZBSmFDdzdZcERFdFVlNmNia1AveHFlTC9JOUxxZnFMK24yNU5sM05iYnNTRHpONlREYmg3M3g3NmFCS3VPWmJlQ2FhaEtob29vN2lHWEdnMGtWSDBIUjlySEp5eGlnenZ5WFEyVjdUdjlhblBVcDdqSEFoWFY5RkNDZ0xsaUE2eUdoWVJ2MzQ4Vk9CS2pyZ2FlbFhqSXdDVkROUENSSUdtZklyUXpaUGtYWW1aTGpwSi9tQmhycC9vUHZUVGVHRDJHVDMwUlVnOUplbmtJdHNVQ2VaRzExNDE5NlhJd1hBTU9xdGpYUW1nZDkvMy9pbmNLSithallkUXFGUDZ2Nk0yU0NCQU10a0RkTkpXZk1Sai8rVjI2NExXdEp2ZjQzQVNPLzFOemFXMWUxaTc5c0lpK21QQzR3ekgvem1VMjBnTEtMRU5taWRhVFh1b3J0aDZpamhjdHlOOUwxakE4NTdjc0gyR2d2R0UvNkJVYjJFdlgrbW03RFkzZ3pjN2JtS3RsTVplMHl2VjhCQVFsWHZCZHBqRXcwY2lYZzZtZkpRVThiOS9TdUNQelloUnBsZ3hXMHd3RWlRU2FYNWVhOEhFNWx2S1phSjJ6RVQxV2JpalUzVkpVaFhNSnBSeFJaQTFwUkIxaHRYQmhVNTRQN0haeEdEYW5Ya3Nzb0xJeTg2K1RjN0w0V1g2d1VCcUVSVXk3RXE5NUkzd29HTFFxTDRzeTVwVkx0YjZVWTcybWtDMzJzeVUreXVrbDVGNWFseXlvdHRBM3lnSTVSZUhjbGFRSWl1UWNXRDB4eUx0MFhoaVRtZXdyQjVJbURvRlBIbjZLaUpCTTREbktUN2RUek00dWNacDRIblE2M2F4VnovVEk0UDIxSkpEOWxWN2ZyckJWWXFSZ1BWajZGL3BDZ1BNY3Q2dWQrNklRR0xvQVE0aklBZENldVhVQkxIWkN3SmhYVERUT3orMUJPVkNZY05DcXBpMVhCOWxWcTFmWElXUWFma1lKdkkrMExsRm9GKzc3UUs2UGMyU0FmU3J4bHRkem5GTC96bVFENElwa0FCSEVCc2c4Q2JYSG4rYlR4eUo4T2Z5UC9DUlkyQ1l3WmR5VTNJOGk0aElKejNUeFpSa2swUFFrVHpBREZhcVNlYzBSK0J2Ny9lYjZhbUYvNi91WWh1Z042eXhuNkV6TTBZV2hJVnNjVW8zb1NGUytYcXpMMWhObi9GU1daTUdxY2tpeFV3bDZsTU9keldNWm91RldhWXV3Z0lEb0g5ZXpxTFVUdEpZMk9pYUFOblJGaUxLa2hERS84TzZ0QXNTU1hJYTZUaS95clFZN2RNNVllOFl6K0hMbm5lcFpWT2ZrN0dHQkM4OFo1aHF0a3JQbTlHU1pDOHkvZjRNVUZwZ1J3Z0NGT0ZGaWZxalgxYnVGaWt4NCtNWldIVXA1cnFEMVZzSFE4azlQSFp6TTlKaXJNM1dqa1NCM1M1SVVZZjdmU3BaTlRISDJaeW9zeXRxQmdEZTU4TlBmQlVWRHVWWTFnR2tyUCswQUZCQURsVGxLdCtYZVI1UlF4S1p0WVlBci9JT3NQcHdJdmc4cWdRenNPYXlBUzBXSjhkTml3dTBCWWtNeUN3bDVTMzhac1U3S25hVkw5SG5kMjM5RGx4bEd3alR3eTkxTjJHelpZVCt5SHlIcVh4cHFMUFNjTU9Xck5BY1BqQy9XcDZJb2p6aVdxNDY0WVhaaTZBTkRmWWQ1bXNKR1Jta0ZWYnJpMjZpY2tRdStYM2s0KzRqclVVendLeHhkdGh1dUdZdDB1eUluNXc5SmhMYXl6UGdhQzgxQnFDQ25uMXV3SDVDY1FqdUlVdVRWcnhmUGMyS1JCYmxkUU1MV3JzNXhXcW5aWHQ2UWhVUVNVdFR1MGFnbktGSmNPWnBEOUJxR1hBYTNhRFUwWlgxQklyejNXS0NJSzcvajgwNUZmSkU5c0wxd3lKRW83dnpaQ3VTUm05a3RaL1pWVkR0RzJtUlpYNXpQeGpjekVsTXJHL2Q5MW9OOERVcmlhamQvTFArYjBjSHg4dHBKaXBEM1IzVkZsRHh0Nlk5ZUFNSUI3alJLSUNuNTBvKzV2MzM2bExDMklDNzI4emRSSVByRVJlcklRcGhjeTRxMkY3dHB1clFob09wUFRpVGRDTUJFYXJTWHExMXZzMVZGeUovQXFqV05oS1dIdnBtNUVhRDd6WTFNWGVxV0h4Wmg0S0VKUUdDaUV6Rm5QdUhlUFRleHprckhra1c4QlBydGN0Q0c3bHdMUnZqWllLQUlGOHNZTURUWUtRaWZWYXR1SFVUQWRrbmp4NGRyN2VyVTlndDAwT2lMMXV6bzFyUytPUGFTY0ovME84UEN0OHNZbFFSQTA3NTZXOFF6NDJhaDluTWVBT3NwbGNyZ0hRR25WY0ZNKzhVS0lXaDRYd0poTllTZ0Z1M2hRQ2ZiZmNiZWQrakNRQ1FMbllpNUd5K3c0R1B1aWZiR2dINWNqVUZBZW5hRVJEVjZTRWpoUVd1YUY0YXhpMnNyeVNRS0E5NmRUSFNBZnBBQUp1VFRQbkxoeGRyZFd0a1VoT1N3NzQzQUV4WFYrQXRXRXdBRmdjd05ud0w5M0V0V2N5eStKVVVVL0ZIOGZtaWlzM0FqSW1LTFpwOVk3a2EwY0N6SWlVNGRvaWlHMmkzSWNRd2JzTlVkNnRlY0xmUVd4VGR0eFRNSDVBcUZZd0Zhb2dZQkhTTHREUFRSOHlkd3pFeXR2Rnh5U0dxdERLNkRrSlozTWdDU0ZNREVJZ1dWb0JYQUd1ZjBVN2IyTHVjZDU5TUhiR1FkcmRmVWwrUjNIbHhEZ0RwbzhMMUg5bUJSM1Q3QlF0VnY0M054b0JXQzUxNWZxME1NcnF0ZDB6L0pDWFVaZmkvQ1FlSFRnaGM2dlVoMUYrNkhwMWxwdmRWSEFmQnVFemFhV3doaTVJK0NjVm5xMGxMV0FMNWhWdVJRTmpidm9QZHpOdEZYMXhKZ0JrL2syTElsbkV6SUUrTkY3alh4dytjSFhnWUFoS3h4STZaRHJxQXZ1eXV6dE80cG1PL0pmelVjNFJYcmVmWEcyMU5jc3dobEVtMEJPTW9kVnZpbG14QnBCeHZySGpRRThsZ05MQUkzcG5SczdIZCtBdm1jcU5zMHNsU1BKS3g5cVQycU4yaEFkSzVtbkp2eVpWcmw3QVRyOUxHN0dsQWNLeGJscC9JaVkzd3VnMGE5T0VDSXczVnNNTEtic0d2b09oSTBqWlBQTnlueVNTM3gzNS9qdzJHbHFscCtscnc0SGxYMW1TaVpqUjlhY1RCMVhSMlZDdHJsZzVQNGtDOWFRcUpYeUZYb0VveTZzcHdqdUdjVmhDc21yV3BabTZPYTE5MWx6NS9NNndsZGdtdUlTU1BBS3B4MGF6dlZzODAvUDdKUXE4QWFoR1F5a1ZiWWV3UWNDd1VGbTFNRTBlSHk5UWRvTjN6QXg3WUYwNTBLRTRqaHB6cUVPSFRQNDBvOWhUQUV4R0U1WHNGUU1yWEVWSkZrc3p6bnVFQXZHRjYzRjZZUEZTbVRZbjI3V0NlTlpZQ0NKM2dUU0h6VUtDaVZpa1JseGdwL29PMTZISHJtczk3SXN6bXN4bVUvOVVacHpJRE5mOFBkZTJDekx2L0F2aVpBVDBGWUhQSysza0hwWVdBWEduQjFRYjBhQUhISWZFaC90KzlkVFhZVmpnb1BiTWR2MStIMWp6THNGRGt1MCthQ0xCK2VnR1VDRDhvKzJUWHRRc2xGRXNZc2J3YUhRQUFyL2FZeTdUR3puaEsxTk1BL0NlY3N2N0dZemJwcmMvRlBiRndvWERsdWQzN2dEZUJKTVU3WUozNHI0YnJIT1dBWGk2T2hkdjl2WE93cHlGcDZDUTcreW9GcjRCWllTMGdMUHNpUUoyN2JBNzJtaGVYWThTOWt4MWhSdmZYWjdhWXlOQWorTmpwNWIxczBDdllBUnkyMStwOEJ1R1B6RVlDNXZhRW1ibmRSYVYxTzlLelp4K05NbTJ4NkEwR1NLTlY4b1BBN0UzbS9ZQTQ3TFNmVW9pbFNLNElLT01reGxZZTdCODN6YjJSVlVqUGhqcDhpUUMxYW9ZQUFITE1wSlg5K1p3eCthTC9IRTh5ZGV0bnRlM3dDY0MzRlVwNWk3VzRaMVBWQnZ3QXhIY0NvdXZJQzZsdDdma2NVU0I5S2NheHJUWUQ1bldQTE54d096ZjJoM0lMQ2hZUGVuS2dGWW0vZURoWFN4STFXVjhIWGxFTTlxTWY5Nk1NM0diaEFtRXdtazJJWkU2L0dRcS9VeHhtTXlucGZrK3VvejJtdE15S0prNitZY2RCeE9ZTHFIdmhUR0ZYcGNic3ZwV1ZJS1g2enk1SnNSRDFOYlRncWg3cDBHVlE2VWhVR3dNTlFhcVN0eU5yTVA3OWhHWFZMbnM4OUdKTzdOa1RuQnk4aDFpcngvRSsvZDVXM1h3VlpBTUl1REIyNGVBdTFVYnZzcnk4d0U3QXpRZnYwZXlXd082djd0NE5UYTZnQ0kxbnBBYU16am84di9aUUIxTlB3cExGNWYzUlhCenFwSkQyQ0JqM21McWRpQjVvT3g5bHM4R2x4d2ZCd1RqODVBTGtuM0hUdkVCL290UjVwc3NQRnFhaC9OMEIvKzJVSlV5M0ZOTGZjV0JwSW1HTmJtNmJVTnlFQmROaGp5MVh4TTBUUWRtK3FwazRWbTh6WlFyQlRlcUZIQjJHOFhUYkdWZmFlTXdUWGl6dm5JTUd1K01JQWZBTHhYcDIzRHR6N1NPRGYzajdEcWJYWlBOWEhvUU1ZWFBUUFBiZjMzZ2RkVkFsTWxjMDZhS3hGSFBQNnE0OEg4MTRWczdQZDgxNU9tblI1WndjK0ltU2J3VDhjVDJiYnV3SFpZZEo4NmlkZ3psVCtuNUliL2FmUE1hMlcwSHZKQ0l2ajI2cHZjUWI2Sm1tWlRzeUZsQVZOcWxNMHR1T3lHVERvcDJObGtrbmNjMUhlL0lSZHFyZDBIVnZtb2Exb211bGJuTlNxdGcremJIRUpReDZ6dU1aakY5MjhBQXVKK2IxbzZBNzgvczNkbHlBUCs3NGpZYloyRHR4L2xhZ2F0My9CU3V3RVdOL2xWTjZiT2RqVDFGR21UblBGTndKUGxuVk9nc08xamxraHA1Q2kvVTkxSGk3MmJNQ1JzM2VjcXZvLzlNRkh6NmlUWG1EVWwwSzRlNVlRVVpzdFJNRzd5N0ExbTh5ZVdvejdpZnJNalQ5WEZTdnNRM3Iyd3UrWEF5NWg4RkpRRGowTmJtNk1abWFIamxVeVRDeUJTTzcvZ2pWZ2F5czcxZ3FwYUNUUy9qcXMycU94R0w1aDh1a0tScy94RVRIZldIUlVhTzNxOE40MWN2UVBpaXc1WFFKSnZUZUtpaGtCTnhRdUN4ZXRKWmFDLzNHTnRqUXkyMGVld2I4Ym9acUU3ZWpDNnJsWGd0bFBoc0hJbzZOaWY1N2RIV0plMHovK2c5OXh4eDBtWUY4ZGVtNy9xZ2o1Q2piMVJTakNIdkRLNFZGYnkvNTV3WFIzbXN4SGZna3hXSTJ2ZnU0NGtMd2lFOHpkYm9YNVFnTVFnbWVVaWkrQzRKeEt0dGJyakNydkhaNXhZckJ0dkd0Q2RyNkpKODZ6aTRjWjY1anVOdUdrSU5uK2lZTzNqenFyUzhFN2hFZWRiZHFaYTBHWDNwdm80VktHVWtuTUY3ZmFOUVYzR0xtdWt3TjFyNm90NkhrODlPYXZsQkkwNEtLQTlWVW01RytPc2NIK25EOUxQMjlKVTlvZWQyc2dNMVJ0UGQvNll0MGJicjl4M3pIU08xQzRHV1Zna1NGc2M4UmUwNk5FdmdkZG1VZitzQ1FRVlMrbGQ4TmFKckdYcUhEeG91Y2xsQ0Z2ZDdVeDkvMkJjZ1JOM1hjM1ZYT1RxTlorUTdTOHE3VDhnVEZJODFRT2hYSHhRaEYva0FZK29PNE9wVEx3VDcvak9SKzNQOTdJTDlUMU5nUDUzdk5pU2ZJU0s2RngyVjR0M0lXMVhTdkd4VkEyVFUvL1ZEUitSc3RPQm5OOUppN2JEVEp2TjRKS1grZU93cDBpaW15b1lld1R5dURnNmE4Q0xSb2x1anRmc3Q5MkVsczBUNlQ0UkEwdHBJbXJTM082MkJ4K3pUdTVrR3FWenM5TEFHdnA1M1pGelBtS1FZOWpoaEkyZ0wzc1MvZW1xRExiUElHa3VjSUNiNzNBSFRMWmpiRGVZVEhvV09kU3h1M0RzQ290ZUw0N09LclREWVBpWGIxeDY2alJOVEdydG1jVEpwSDkrWmw5TXJoZjlzQnVXTHhKQlFaemRudmxBeGI0YW5kYnF6dWo1bUY1ajU5TUZRWGRDeHlURWZLQ0MvTHJnS1Zsdk92Uk5HbVB1T2J1N3VIU3dhaFVyTDhyTkk4MTZYSTN5SHoxWHpkQ2JJa0FnaEV5UTk5WnBCbUVpMzBoWnRBNklrZDZVczJnRlgxYURmY1FPZTVaTHhQc2hZZmp0RldBMWJMMHk0WTRwYlFzc293dXZDUklBSkZxdHhtWlRpVVBNRjhZYlNTcUFDR1JWL3F5Tmh5UHpwYlNvQXZkVVJuMW1mWWYrRFJDS2R5L21ZdExDbmUrWHovemF5dGxidlRyT2s3Q2FrOWJYb3Z2WGdDZVU0aXlwaEpQQ0tic3RVaHJYTmNpVEpRcUIvMElUSFMrNFQyZlMweG9mbFRnM2JmTE4wUE9KNllyMzg3TTRzRDZ5N0JjUlpTN1krQzhkSzhKcEh3QW5sTjRESzBzMitRR3ZIY2dmSitGNEJmdDlEZkxmcUIrSzdGY01NOHkwOXY4aGhtYkRveWF2NmVkV29CblVGU2UyRVpPTVBLMzBGY29yb1VzNDRVazBGY1BadjZRd0JNT2x4UTN3ZDlncHJRWlVMdTdsZ0V5aHp5dmlvaWdNUzEybFh3L2NKRzJCckF0d0p5RUtpSEtzcDVhVTRtZHBGbFc3WXVJOTJ4MkRWbE43dU1KL3UxajZyV0RQYktZUjhNOVRveHVuVCtLTnFiczJYZ3VKK0ppaXZaUlYvck80a09qVWZsUVMvNGs1RGV2MDljZkJVb3JNcjdXWUI3OUpmdEFTcFRVeW01akxqV1Z2UmNjMzJ0OGF2eHVUMHljSkwrbUFTUXlSdlNpVFJoellIMmQwZndZbmRzV1duV1BoTVNjNzZZU1RNd3d4YnE1TDNyQ2FqOVlFRTdVRFMrT2dTSHRUejdNdk1lOWhUWmQxQXczbGlFL1RmV29mS3RuY1Iyc0VhZHEwR0pnWTlyWDhvTUp3akM1R3RaS2FtQ2xheG5MZXJEenFod1dZa0JGai9FVjJsUHNnSFhlZVMvM3B0S2J5Mjg1aWJXUjRyeUtsc0hBSE92V0FiRmxhL3cvSHdlWUZpZTBNQVc5dDZJWU1hejZQbGJiQTgyaWRqMFk5WmI1Nm9wZ3BVNlROdW1HZW0vMyt2cmV2SWcvdENKZnNvU3ZaL0VrT3o4R3ZnOCtySHNlZXdUcFVwRzVxUFVrS3Nka3dTMzZjeGU5SVFqL21RQ05uUnRVYW9JSWRSTGRSUEczbTFZVnJPZWliUFFKQmFESDNuaitLMTFVTHZhek1aNzZ0a25BK1lXUnA0Wjd2ZVhGbVJwTDNCVi92ZWZ0T3pXT0tlYTZ4eW1xSklVVWVkbTg3ZW1TT3lZbml6c1JZemdOR095a09vbVZRbHpWMHc3ZjBNOWlFcEpIMjNodCtuZ2E3WnNqdlRwUURRREJKMTBValpmMVlKSllaQzVVYWluSXJhUTcwNlBlUmpibFM0enVRVXdRSS9RTzNzT05TMmN1b0h0SlNUVXVqbzRHMUhkSTlYdjZSdEYwVVRhdjhhcEVVZ0dpd2NKNGVrUkNvdWh6KzJmNTV0UGtBTnpSMFk0Vm1iSTBiWllKSkZFWWUvRjdiYnlieTlkaHJ3VDY0ZGswOURObGkrUDVNcXg0ZzJSOVg3TXVsaEI4MWlpaWZtQnpMbFY2L21aOG55SmJ4V01KZXo5UStpVHdVUExYdEoxVSsvWHIwNzRDSm44cHNER3FvbmNPOW5ja3JJUHFkZ0lpZTZndE9vUWZFZU4vSTFSeVNmZVhTbWdSbDZiN2hSTWduVUZid0twK3YvdStBdTJHQVYxYnhocmFHMnJIdGU4VjRMMEpxMFFnSmY4ZWgrcE9zR3NDM0hCZWVhMjBVNXdzRi9GL2lyQnBaWGp3VHNWejhmSHFZdEdMNG0zR2ZRMUdJd3pXcVlVN1prajk3dGp0b25mZ250N0orU0dteTB4amRyMnVmVWR6MmYrY1RnWXZlMlVQbWtiNG82V29HQ2ZqQ2poMkVzOEdXQlFsZy9VRUt2aVFBT2tuQ2NXSlYrOFBQd3VXcWg4ZmlpSlJJdFVQaUdtdlo1SWxUVW9TbXhlVG0rL1ZXOUg5TThZMnQ1UGl2a3RGQkZaSWh5anQ1MnlVU2c0V2d3QStqd04zNWIzSHVDQ3p5M3I1aEI3ZEJVY3BjRHp3M1FDZkVLcmhMbkFwc2JBOUtXOGtzRVBFZXFuM3E2THQwbjJHYXFNRi9raHBvd1k4NGxseXplWEhoYlkwYWFaZi9hckxuUVpmUFl6NFVlUEp6eitJS2xzaDJMVmxnMDNUY0tORkJLeEx5UjAwWFJJRUFpTjNQUllaWndIMjdOblJ3Vjc5N1hYaExkbURLVnlhS3JPS0cwUG9KRmExZTA3RzBUL1pwbi80VWVkZkVHUU0zTzc0NWExakdSNHRmUE9nTTZEeEovaFpHQlk0ejNTVmhJUkY1T2d6VHJ0WE5PZGtDSVVvZzIxMXU4YzRYUG9SMytkTm80bHpXMXAzYWxtNUVMZ1VqTWZGTk0xaHI5OXFtUllBSUZ0VG8wQlVNQVl0dHVaUG11RzFjVGF0ZjJDd05MM3YwTXIxRkZ2K1ZRZU10dS9Ba3Mra3hhemJPdzR0REJ1RlFhenZ2VUJkR3NIQm9qd2x3S2VPMXVwaWJqQlo4VWRyYzFHckYrUmlCV0kraCs1Qzk3QnFSTE03QkYxSFZqOEd0Y3JsSFpIbmZlWGNIcFROVEp2ckcrVDQ2ckl2YTJkdWYzWUEvWTFycWI3QlBNQmZMQ3Jja0prTWd3eTVGdVJDSFlJczlwZTBCSW11OTZ2cmFXaStES2RKbnM1S0s1WmhLc0lSWXZBdG4xTjRRdC9XdFVZcmNvbjFYRDVkeS9oUTFpV0hjL2oyQ2hoQUlaL3Bqcnh2Qi9GakdrWU5ETk9mRmtrUjVUZUNXcDVTMklPNFgvUUVvL1J4ZmxiTThWMHdVQm9DWjBKL1c5azRXTCtwT2p4aGJYeHd2U1MveVJYZUU4UUZyZDMvWFVKbk00K0RPc3lJMVBpVWRuOW5waFg0S2YzOGVRYVp2cWYxQUdQUWY2cUpkQnNWUFpOU1Rka003dUtXMXpvZVQrNlR3dThYNUFTcy9kM0M0TEIzRjBvSUwvbWdzTCtRVnZRUWZpdFZ3U1Q2eW0rOExtb1hLQkdQbndVOG5KR0NIYW1KUTRXbUJsVlE4UDRQVkxtTVhFNFlDbDRpSTNyNW9yY2FwT29wL3NEbjV5VklZVmxuOXkwNCtrbDk5YzMzUTF5UHM1K01acTh5aGRyRVFsMnZuWGRuZkFCWExBS1RUMVcyMWtQUmtUaXBVbmNWbGVQNHdoOVVNZUM4VkRqQ0VJZWRxT3BXak9zcmhXdjJmdzJsK0hVVVhJOEorNWZvbXo4K1VBMDVyMFpDYzRWOERDMS9SVUxFN0lscVZMUG5TZzBGWWN4ajR3S1U2R1hRaUdhWUE0UDNZZVZOQUdTTXNYUm1Wa0d0djY2cXVBaWFrblI3SXpqTXpuY2pQYTYxZ3FvL1d4MVVsT1NoSGl4U3J3QisrL0pETzArbzdUK3Z5UUsrV0xpZXBacVVaQjNrS3dkcnlYeUdqK0kxeUljRmFGMWxKVE5rUXhlZCtUejNHaG56SU9XZHAvQ0xxVmlrSis2ZXhZTlNVSjlNWDJqWW00NFY1TWZZWEk0cTZBWmNIR20wblpIYlBzQkcrdmtVNjRVd0pGZmdueng5dThXRnRRRnJlU1V0bTI2cEFPWVpFYzBXM2NvNGNremNPMFU4UFRRcFByR0ZPOExGMWVlbjNmYnVxeis4cVVKTmZ2MHBxdzZiQVJQMnc3MWZ6Vk1iMTJDTVZVdk0yUTlZbm5EeVYxOEo4QmhySzNrNG9jVjcwYkNXQWRKUzdYUE5nMzZtNWIxVG5QOFl5ckxmZFVPdGNHMjdOekpraXpFSi9reUdKL2NSejYrR0RkRzlSOXJqbmNZYnI2bktoOGprcnVXbU1tcFZyUUlpV0R2ZWdvUHJCcDY2TjZtblhaaGczcTVCam5DRUZpSnNML2ZIb3JoTkJ2ZXEyU1F4a0RKeHpOSGpFV2poVVRLVS83U1RVcEtBblFSdTc1T1hQTVYrazdTNXRuMWgyR3dnZTJqQnpkbzNlc2FieWdVc1AzWE1zSzU3cklWTGNKeFBQYkdCajR5RXdBeFZGallKMnhTWnppQ2hHYXB4Um5qeWoyakxoWkVlOWRYdTdLQXhKOFZZY1dxRGwxYmhJUTJ3bHJ3TlhKeDZCQ3c1S1FvWG9oZ3ZXcE1xZGI4QUFMdFU0R05Sdm8yaStIa2d4bXl4aFFRb1FYWmhodVdPbjF4cWMrMTdlM056R1A0RmdYbjRoREQ2blZwL3B6MDdoaVA0MEFqNHBZMU9XTGp6WTVpMFdhZDBBVTIwdUN4dVZsUDY2ZUl2ZDdDSmpYQVpNMDFJb2M1NTZyZ2pXTWpMQzcwM012enhZRVQyakpidG9PNnJFNWRjTnJ4YjZscWdUdWk4QmtRVXI2ZlZXU0o4TFBWSFZLZFk4UkQ5UjA0RkxLOXlSWHMzMWxQZy9Hcnl2WjRnUmxpdHpxcnJRalMvc3MvR2t5ZzB0NkROQitUcVFjUHpoT1M0SGE1Wm1FV0R2NmlIaHNQOE5lV1NqN3dLOFFvSUErNUlaU3AyTmZhOTBqSHhia3R1NGI0M2ZGTCtIZGMwRWh5ZHUvaVI3bFFaSFdMVnltTmpHY0UwbG5TbjlYak5yTXg4a2pwSkNPVkRmdkI2RldOMFJUcU5HbnczOGhNUWxlN0lDOTIxRnFZR01XcEI4bjM0b0ZQRWl5WlZlbFhtbTR0NVdyT2FUMHZvTmVsc3dWSG5rUDQya00vc2lpZC9zbnROM3prZm03M0F3SFZJZ1BTaHZ2MlZoZ0FHMzkveFJ0b3g1dkt6NkI0YmNuTFFSQU00NVVhb3pGL2tjRHVvdGlVSkJRQWMxSDBzbHA1MTI0bzlLRE1CVzJ3QUlXQlhsdVorbTJxVS9POHo1bEZjWlpvVGdtT0FHSVlWNW5rRFowNmtTQVkwWUdkbmkwNTlCelREK0hJTngyNzF0UTFzUDlYTmxnSFRCVHRCV3c0M25FUGdJcGtPYlh6OWVNYVlGWENHQTk2cC9jcVhzU0Z4bUZOTHdKSkwyS0lFVWZ2OUpkeDR2bklZQVJjUlNDeDB3cHJ5RGIxRlQ2Y0Z0eVZLVTd0b0NhbGsyL0hlRkFWZ3VxbmpMNVArSUJVaVpkUmRrSml1SXVqTGw3Y0Q5RnJ2U3N1bUt4MDZYdFI4aUNScnNhS3Q0bS9MdHJrVTA5YUs1RmVLZXNRYjk5Y3VhVHRnY2xPTlFsNENpM3g2VjJYZWZGZWZCMU8yTFI0VjRxOHN1OWFJNkpZMWltZy9iY00xZWNQaFhYTU85TWFGekFndDBzQVgxTnZUT3NIbUVuUURRTVZxaVcxYXcySy9qYWNoZXBna1BjcG5vSmExTTZzRk1PNnlzTU9aUDEwVUZtMDlDL1NRRDltNk1WS2VTOGtja2RwakJKdHMwQWo4TjZWS3JxdmtlRmFHUGtBUEVjZ3Q4Z2krQXNpaEhYY1NVTURXdkZmOHc5NGlWcC9VY0VOb1B3bk5PUkFRUVFiZVE0UE1hYm0vRWlDVzI2SUtUbFVBTzJXd1p5d0ZBeUZJQW9IdlFjUmVIRU9iSzBkd2dnOGNuazQ4QXpkdk1ERUxWK2g1VHB0TXZJa2FQeHhKMGtwSVNncWlpK3NsVGVyOVdFSFpVakwzVmVXci9wVzZZRmtwZm1ucm90bERaTHlSa2RaSHJUVitpYmhvcGJIamMvbnVIOUl0Y2k2RmQrT2dkbHZob1BuNFNmOVNUWU9xWXlUNEl3cDI5bGF0Y0p3U1BMbTZ5Wk5TdVdVWTNNaFh1VFdKMUZzeDduN09JNVp6N2pJdTNWcUJGL2hCN0oxcGpCdTlCajdWcFNGNkFmcko4VFh3V2VWanVLQ0VxWHR0ZHd5ZDdia2pObkZ6Z0pKbkFiN05PbUlwVDJISk1XMVZGVE1rY0J4Qml0VE4vS1M3MEhuLzFHeGFpTzd6TVh6bFQrdlJDazcwRGwzeHppU0RNM3htK2lZNk1hdU5yZEM1OFRKRUF6TjJqUDdHSUd0N05tNzlVU0xPNHYxSytnblVqMURGK1BIcHJFS0xNOTRsdC9JMzlLT3ZUSGhvb2dHb3dWZ3VObXhkMzlPMXRsSW5qVnNyQ0FQN2RxMFEzNXlQbElNWXhmb3EvcjA3Vi9KTmNPYld3bkZWU0dsZDF4WEVqY3cwUkNxQW56ZEdWcm41K0lYK3hNdXFZZmY1cFRWNmxCME0wQkdJTitlSVM2dnlFbXlTNFVHOGNNaTNFcXdGN1lKZDZTUHk0dWFBRjJqblFNOWtlam9LL0lGNFQxWU9HUVduRm1NeEJJNjdDMHV2N0tLWUJZU0JEUjk5ZTNiUDJiSnRmQSt6bDdjYVJvSHZ5WGVhdHJNRFBZK2lVRWViYm5iOTJXbS9JMkdzaklVY3ZmQXNkL1BITnZhdGZsOHVWNXRzWk1WejhNTHp0SmxDanNaZjRwUFBROGRveC9NUkhpSHFJL0ptU3JWZ2JXakY2VmlXSXFKNGdNc0RWeDlrSmNYRkhFRU1HTnJYbC96TXhrUEgyMWpGUGtibEJlMEh6Q01tLy9lZExJWVFDN0EvNnE5d0pIazlyMlBNTmJZR2hOOWNtczI0TGIveHZLZjhmQlY0S2hIaGJXdjc0aTBhTlhPUUdWYmY0T3lmLzBnVUNnZS9lZTNnWk9Hc2dUcXBkTG5USVFIYkp3dFVjSWc2cVdHVTMvNUtlZkpHejU4dUxKczRSeFg3d1FtL2I4NmdlTXZKUHVnSXAvSlVSNGZjZnVod0JuUENYdkxBdGgzTkdBMVBZQ2lmaXJhSEs3Q3oxZmY4Vkxtc2pXcENNNDM0dU1qQi85SFg2a1BwSjVGa3g1dUVFY0VERi9YdHErdmNzRXhQNGt0RkRNbENDLzQrOTJJcTVLa0lVUzcvV24xU0VDU0lEMHRxaysvK0MyTkplWjAvcFF5RFN3eWFIQUFONEJmT09RWVNGb2lrRDVvT0lwa0VxUUxKNE1LeUFhQm9odFV6ZmNLQnQzL2gxMlR5MkEwOGVrNGFBaG1ZbXRtOW84blNqYkpSY3J6K3lCRnRjK2k0a1RaaUFKTzNvQmwxU1VHMFpRU3BPSVJLTVN0OE96TWJRZG1MN0l0UzVuNXBTUHlCcmZOTGJkZnQ1UjJoYTVGMHhLVHljT0dSWGVmZnZtUXlwK2s4aXJJZ2hwdXBTVkFZRDlJOVd5QVpEVWR2NklPd2M4QzFYbFBLd3BxNDVOQm9jbHdPSUpzN2RaSUNnYWhzWVg1NFdDbkp4UDU1dGJrTmRYQzhBTHFMUVFSV0xOUHJjZFJFSlNnZm05NzZMMW9NeWZCZzZrUlJtUlM4MjZWY2dFZHdVWG9LN1lMTHFINVZKUWxhcWttUGZ1ODZMSDNQQmFBckRpbno0QWpXVGNaUWZtR2VpbFR4d1drZ3VxbS83U3owaFlpUElPZ2NLbjZFMEg1V1JhM2hzV2k3dFNReDZLMk5vN3V4ZXI4LzZMNW9mUlR6Mjh2MVRLZVZaWms0Q0dVOWVaZmNNMTdMSnAvaVhQaU9RTGtxMXRpdzI5WkdYT2Vvd0ZCTnBVSXJrcUMvZ0FyZG1wMmJsMmN1TC9iaWwwMTJSRTMzbDNTVlBpTW9ad3Y1eE1sMW92RHp1QUJVZU80RW5KaDRFdnJvSlg0M3pCWncxTU5UV0F2VWFsNmxNK01yeERaTmtQcWUxZFkxQ3haanFOSzg4QnM4RUhPZVZSK1diUEFMNmJBMk5mazRFcWNtWFU4VStxZklyMi93OG9hcGhxVVlITWYycXdOMStDaG5INWJCRmUwdGFuQnQySWxDakk4STJ0VnNHQXNuRi9NQnp5dEZLNE4zN2pCa0swamlCYkNmMjhKMHpOS0Zqdzh2RlpTQ09SWXFHdlE2OU9MM1ZoQ2V0WmpCOFVydXN6U3VXTC9CQmRaZklCaGFlcndvckFrZW1BU3BGUVJyUTZWTEF3U3Q4T2pOUzhSeThaK3ZXRGlqZWhJRUt2QVVBVG4xMklRL0Q0QXpMbHV0TzcrZlFBQUptZFpZSzdRTW0wQWg1ZnAzRzRCU0llSWFuZHN6T21Ub2FxMlNIaXpYK003d3ArQVJOVFdJdnVRdU9pek1PZjk0WVRBNGtzYjdNNU1lbFNwY0o0Z3hicXVJb0o4T09IMW1Ybkdibk9rQnNCLzlyS3J6V25IK3llakFicml5QnV1YURyaTRTYUVtblFPcGVLU09aZWNrRC85dnZLMXpoRVNkSTZUQy9LV0g1L3U5L2dGQVg2aVErbmx6Qi93Z3IwaFBFSVFHRFZjbzdHaGhKNm1PN1hqU2pHNlR2alBJUDdFZWdJVzhiYTZqS3R5RDRBRm5LMVVKQkJlODdrNFZvUmt6cmVrblRxVmYxdTBGcmM0Sm9UZTJwclFaYXkrcTI0UUhQMnRnVnJSblJPVFVRMXJCNUN2SjlQTFNENG5pb1dDYmFkRW1nOTNleE1rd1ZvanRySFdoemJpYi80OFhGQ0FWZ2M4REg3SFhPZitrdURGNFNOM3h4ZjgwTnNueTR3UStTRzJTUmdCcmpJKzlhd0J6dE5PWm5WTUlqT3Uvb0daS3dTNlRhcTd1OFJYTldOZ1A2Z25lbDdpSmdVL3h6emMwZGNSdTBXYmE2TlNzcW5OYllJUmFYZEJ4VVhhWUM3OVVZeGFRUjVJM3I3am1aTXh5MGhxZHUzakpabFpUbTFjSTluVEkvQ01rK1NwK1ZxQ2dFV282Y0VmUTZ6N0JJTjV0LzNDMUxINDg5RXI1MjJxOXNkc2gvWmNsbFZlakVTdS9NNnBsT1RsUncraHZyOHJyQUR6blhyT0JLWElxbU9Jb2p5Yk4vamxCdVVvR2pPRFQrZUQ5aUFYVmtvQXJMRG5sOTVMRlBVWjEwUjRqcXhOTEI4MGJJSHVISVBtWHJCTHhqMnBvMVFOLy9WeEpoVnRPNmtiR3J2Q2tNRExOdjRpYXBrYm9oeGJFRDVVb2tWQmp6NG5HQnNPdlNmeEQ4RmZDajk3UDE2SmEyaDg1VG1qeXd0d3JCK1AvWWhaSUxqRzJ6K3JSZm8wbjl5SjN0NTN4V2NWbzdDdDNLQUxNZnNlWkJpWW1IcW1Kd0M3SmhudDNxMmN1VEVBaER5THd5ejRPZC94NXE2cE9odWlrYmZ2SmpERDRaTlVnV0k3cVQ5cFhhVjcrUGRidHdqZ0h0UEVzZlFOcEdoSlJaTDZJQmljZ3c3ZjVFQXNtd2p1YVRLb0pLaThmRjArMy9MMXd1dUw0TGV4TVFzdXhMNERSMmtuandpd2NPY1pSOFZzMG13VVBhSUJkdk5HTHVZME4xODkrOXBPRmc4UDRzK1lnNUtDS2RTelRWR0JsUHZmZ0lQalc5T3ljWXQ4VWtOR3ZIRStCb0hhRFkrdm1FeWEvUVpWTDdMSXByaFNjZy9kWnVXSTdBK0pUelFyM0N2Uy94MEdpbnhsUXNzTGE0RkxCVEFiM3lhNlZHbktSRk92cVZvMGJrK3FVOXl4K0NBTkpyeHRUUnprSHJmcFk5ZE5aelR3aGV0UDJFRU5LSjQ5cVdVQWd5cElQVjgrZ2ZzbWlGa0ZLQUJLei9QRS8vNzhMMTltOVROSTUrUjNuaTV1R3BSTlRlbVlsS1hvR0ZKQ1J0U3plZnV6bHFjbHorb29hUUNzY1B4TEtMOFNTeGxhNnNVM3NTOVBTOE5INjBYM3U2S1FCbWlLRU9jVmZFazFSU09SNHFsSWsveEQyaENWbkdyTm1WUGpXMDJINFhNbCtjaGhBZ0E1ZVhvd09PeDNCMkRCc1VKLzQyOVkrTFI4VGsvYzJIRFFhZXUrQkFra0xnQ0I3RGF2MUFaQXBNWHVxWmc1cjI4dDZFN0lwWTNxWms0MmV2TkpQTWowNFF5Z0Y4UStVb1FVT283MVVoOGs4dGN0b1Bqdlk3QWE4Q3JoYVJXN09uS1p5VnNkSEZRblpaaC9qeWMrNXJyWjdwOElrTDd0WXlQZDFpL2VDeUpBUGZrazAxZXBQb2ZMdmt6VkpFMWt0WW84Nm9wVmNyYkVweVRybGJmL05vZUhKRXVKTmN3ZkJ1NUpkT0hZRlRJeU8vNjdXL2FITDhzRStZUDVEQkZObUc4a0FHTy9CaW16bFFUMjZMbGEyZnYrNlp1Sjd5b2VzQUl2UVQzSUlpNkRRNXhwS3ZnMmZsSVBBaGxtbG9WL0ZQenlGR0VVS0RCVlU2ZnhtTVlHS0xnSlBjZS9SNzhHcE9wVDRoOWhITEJpQ0Vtd0JFcXVyaXllMlg0YWhndG02K0tHRU1udjBsMm90c1FUMnhwNll3bm44ZEVJMWUvV0hxeDJoK3NOK0R4YTJhbVBYb1FUQndGOXdYcFlLazBmL1haL1hta1RoNmh6M01BWjNwUDVlbkFBQUFCNEFaSUlIR1NBUVdyYWdMSjJPQklRbXhGTWRRbzY3bmNVeTFIWGZQdjNXOSs3ZVFJUm4xWjVicUV4djZ2WnZaTEVpR1AvKzlKWXZpWVk2UW5xRkYrMjlDdytIK1FIK2syRHhWT2ZvTEY1R3Ntamd2Q2h6Q2prNTJsaXNvckdoOG1DYmdzWGV2WDJaUC82dWJBV0Y4R0FDYml3Rk1jc2RJSnlxOUphdW1SYlNuQm5wejgxWjEyLzdoQW1Ra3BjWU9RalRrM0VZQmpMN0FoQUF6R29PQnRWeGZISEMydVZYRVgrNm82NG5CS2ZiaENERWlzWDZGcjVwdzhFbXROZXgycXkxcmxlaWtEb3VCN3M3emg5MmM5UGd0YlJ1UFZJOFl5LzlEQmdBOEpGUVB2bG5ZbEV0SjVUQ2RxWXd0YVJ0dFozODRTUmNtZ1RHYUpVN25WdjkrdTh1T09MQ3IxbS9UbE9VYTNEd1JKYkU5WUxnSEhEaTQ2QzhrTUVlemEzVHUwSlU0TXgxL0RqeUpyVnNOS1lrM1VuM2NtcUt2MTNUZncvYU1QRFVJNnlBKzFYc2tRdWtoRWdCbXZLV2lqdm9XcW5FZktoUTduanVxWjZpRUdaY2hZc3QraWFOUjRiSXQ1UTVmQjJWcmlsbm8rZ0QzbmFQRERMQ3B1eVFwT0xBUkg5S3M5V2h6bVJNbnlUZkJ3QmFTZEk0d0MreWJpdHJhZUFUQXpqQ2lGY0NvS25jOEY2aHg0RUYySmZGeUZaTmFnekcra1hZc2pXVlE3Z2FhZmdFWEk1WDFKMWZiSlREelMvZ3hRVXlrMzZ0VndiTHNMZU1VR2RZTU1nQk11QlZ1dFBsVktJVVNEMmdGNnltRlk2TVl6K21vRStWMlFjL0R1b1RyNlUwVm1IK0h5aHFydWlXd3F4YkZTNGNKbngzcjJTenlmQTdmVTMzcDJHSXZ1dE8xSzBOdGU1U0VlM29Jd0VoR3p5SjVFbHJpeEkxWTM4c0I3b0RJZ0ZEcDFRS2lQbTdJaUdiaHhnVnVITFNPWHU5d2gya0NtaGJlU3VmYUduQ290YUxxamVNMGRtclNBSWtWMTFqZmNuSndIaEdGYXZSL2NjY3NhbGFYRTMvSGRQTTV4MWhNZ2I1S291bHF2L0JZMzMwdGRTc25sWFZsVzhsekR2aVJPS0FLa28rdWhzYjBFRjFzODF4RUgwNStxaFBHWmRDdXFOenRBUEdGZW9QR2dpMzJwQ2luM3l1N2R4bkFZMHQ2MVZPV3VHVXQ0RkcyWnFzcXhlUVN3M3lFVlhiNm0yMVgzL28rbjlLVzYxWEVGVkh5ZDNVQnAxRXllbmRTYzc2SDlFOWZzTWx3dVBUK0EzN1hkYlhJd2NZMFBVbTEvVWpSSTRRWXFrTzdheVQycUMvOFRmUE0rSmZyRGkrUjMrVUg4a0tBdFJpSk54TGZLVlJPMXlLbEYzYUl2M2pQWDFLK2x4dU5FNUJkb0h4b0VhQlpGOFk3T2llZW96cmJoMU4xdHY2MGNyRWJ2cVZMTnJtVlViYmN4N3lUbzRxVFlXQ3ZHSU9OUEZVeUZRTDF1Ly9PazdONEMrWTdLNjNQdDF2T214b09kK29PTWN0S0pTRlZtbUdRVTVmdFVobHJLdDVIL0l2V3dEMVQxbkdqT0RDckxHYkRaK1pGeDZJMXo2YzZaaHkrUjBPR1lmc2R3Y1FkcS9qT1hDYUMzczU1eVZtaG15cDFQS2dXYk1NVnFubDZGa3BIbVZreU9Ub2VwK1k1Ri9QdnEzeUxPdlBCR01sZDROK2FzZXdCTWdSaFZDcmdnOFBoazdsNzg5STlwdXQvTlJrcG5oaEMxbkVNNW5IQ1hyZFRsb1F0VmtGL1lSQnI5YUlpckVxM3ZKNUU5MzNOK0FFKzE3dUZhcFJXemYwSm9zeEpvRzZua1hWTGk2a3ZQRENFZ0ZQejZCbkw3VzlnaWFQNlV4NUVKdGw4ZGRGMDhVck5wcE4rSFJBaXYxM2RLakhzQ0E1MDBNYytxeTJkMWI2cXRRcFFXaitOUlVhODd4TzRXY2c5UURpQjYwelk4RzUzNkYzU1hwaVpoR3ZkbExjbzlxcWJtVkwrbjA1OElzdGp4Zmt3Tm9zdDJHZnFRNERFVEtkUmdKQzg1MVV4UXRwN3ZWdXpZN3Y3S21YQVdDc1dGamluSHNQUnJFeGc3NEtKSlJOazY2d1gwbmJQSEtaQTc0dFNwNUpDdVpwZFd1eTMrU2tQMHZzSjMrQ0x4SkFtNTg3K2RTNVRET2t0a3dhU0JwY3JIQzNPTFMraTZ6SGlQV2prb2gvRDAxTkhZeEdGalBkQ0s0ZUN6d05YQnFwN2dLcEJWdDRCUjlCS2d6aEtmR01GbThXYk5wWkhJTnYyaXZhZk04VEREN20wN3FkVHRQTmRzQUNFcUwrY1NMSytuSWtyRTdzN0dPZ1JZT08xbTcxbUY3dndvc2NZdm5SalhJUXZLZkZFS2l4RzBSaytNd0FBNWdKSFFuYVV5ZFk4d090VFBGMzNiSkRxQVRidnM1dyszb2haR2pScTAxcmhCUVR4VDZFekVZdWxWelRwK2w5cnJBN3p1V1hobCtZcXB6UERpWTRoZUtBemhHU3RVWWdMbHVxOFRYbkl0aTJMVVhVZUpteThMVm54TWJ4Y1hRRnJZV2Vvb0FJSDZub2Z4YlNXRStRaHRON3NYcFRHYTZrL1ZBaXpxblZvTW50czhLYlhPczhMdUZjS1IzMzJpQWF1VXltOFVGM1VMeWJEbVlJazNHaVdqYmJRZVMvVnlCRkNUVzZZVUVBVVFRRXpGbldreGc5QUpNZWpYcE16SVl6YmwxWWh0Uml6QnNLcGpRaWd2SkVicnFDSWN6d294ZUtxZ3JCcUFGRlhpelgwSEF4TTRqbVVSemV3SFpvWDZRZldrRTRVT25BQkRGdGVtNmZ1V3Fkek9GMUQwZTZYUlBNOUl3d2drcHpCM1dEKzUzVExwY1V2VDNjTmQ5Tk5zNjB3dGR1bTgyRlIrY3VrRFZuMEdJRFRVUEZKbUY3VjFuU05CRFlEcDhTZDBuUS9ITmIvL3dpMldkdTlQSjBVN08ydkNod3lKamZJcTVWcHFGbzdVMlBUN0hhTjhyMGdzTGVVS3NoRzk1VFlJckYyVzIwN24xR3pzb1BOWXRBaFh4WmF5UzFRSHlHNG1qTnFJRnYzMkVCWlVoNzdwZTgvZG04UmhrdGZpeVowV0o0ZHVxNmhjcnpIVng4WGs2NDBIbDBiSUd1YnByYVh3eDh3bGJJdVdoSVkwS3hZVVVVNXcyRHRROGlLc3FGemFiTWFzdktoWmxOU05OZ1pScllMWVRuRUtObEZpemlFSjlLbUhxNzVXcGF4U0sxMUtQMXBvZkRMVFpOT042WGp4a1BpS2w5Qkx4QlZLbTN0bVU5OTVLQm5UQVRsUEl3b1NTYkFPdXp3aFlQb1h5d044ajlWcEUvdFNQNTRiM1JGUXJRSDNyZDRBcllvWG5aNng0ZmdPcXNaTllvVWpBbUxlRWU5Z0hObnVhUDN4ODNiK252QWZJYUlqWmNIbkRUbmVpTmlIemtGd2gvMDROcDliWlVxWWVUL3dUT0p2Q1U1Y0x3RU9TRkpLUjFHNEVsV1B3MVltUUR6RDJzV0JMQ3JKVXJVdisrU1c5QW5PKzFnREdDZGlPYU5MYWZpeFVlUmdHOTVUcjd6dEQwdm9pVXdtQXF1K0VqK0ZIRENkeFJVVWhWV2VYMlpnOEsvN0QwRCtNNGNROE1hL0E1cldUQndpUXlWRjJnTHU2cnl5aGlRNWZnNngyZkFPcFJSYS80Q0xDWDZpb21YcWVzWE1SVXA5dHVxL21jWEVTS0Vxb2NFcXF5UFFUbEdqVHZTZW5vN1lrT0gwUkI4UXBaREdsUys4SDRMSEJXY0pkRmdpSGYwUjhabmtxcC9wWVFLZlZ0c3lBQXdUYldHOFhqNUVKSE1vcjIvZTFBUGJqRUxsY1dBOHU5bE1xdDV4ZUhqZXRUaGwxRXk2Z0hLMnlQMk5IWVp4aWMvV2JtKzdzdFJhZjhCckxYN0xwL3ZoYzVqVTlzMDMzSUNtWWlISlFndG04ZDZ6RmIwWTlqMnF0QkpwUFMyc0o4TFIvTEZVQXpORzJPVlNRekhpRU16WmVkZ21ZejJ1YUh5KzJtY0R1ektiUmIwTGpOVEppSk1rTWJDVVJuMDgvS0JxSFNPdWhsd01rWE9XWWtQT1BVR0dRQ0Zid3VBSDhiOENLMVllNlF4TUQ2M1pqQ0UxWmM5ZVdqT3FqRitoQTkyN3FKUkpmdWNVQWw3UTY0YkpjVFd0MEdxeVZJWGFVYVhzdU16c3RUQnZydTdhOThLanE5cXN4YUs5Nk1aRnZ5VFM4VENqdE9XejNDbVZMd3I0OXFMV3pCR0pvcTRyUjNLcFZOWGNqcFlKaUNuTVIwczkxdG5uZFhmanh1Yjh3aGNKMDNnMDI2NUxhTlZtQmJFa0FPZTRUUFdKZ3FUZGVsVXlvaFZ4LzBpS2lCaGp3UFhsRGtmVGFlUkVWYWt5bUV1a0hWbnFVdXFFbjdhWVMvS0FCSFFPK3QyQzk5NTV5cXhJV1lOdHBuaUhRR2pkN2VBOHdadjJTZFFpajd6U1RmRWw0NjNiaFJyaGJ2cks0Y2d4YUtwNldLWHljbVBFN25uNitESjM3SW1KZ2FXbXNRMnI0NHdzRTVZdHNXNEhzQ0t0SFc1U2tYMWgra0E1Q2ZmdVJUcEQ0dVdmOU5ZSTVlZG5PdkxCSlc4bEtxYWVWOWEyK3RGUU5VazEvR2tzZDdFTUYxWjJCbEpzSEEwNlRCa09vbFd5SlhxY3dqWjBWSVhOS0JiRGRpNmFDRHZiR2RvUWMzSjByUmpJRW4zSEwxSC82bHZ4VHkxUHpJMXZ6SWs2T3VFcFhrVXVjL3p4bjV3UTFVZWROOGRWUEorbWV0VEI3T3ZkWHhUcjRBK2c3T3FscjBWNllzczlHMStzSGxLSkpPeElQQkpPdUhPVjRTeHRoZHJ4ZGtWRmE5NHBZcmtHckJGamZhSmNaVmlPYk8wRitqMUszVXVoY3FMKzQzYSt5ZzR2SFh6MS9oOVlkaXVXUUhhR1FKaXVZdjA5eHBTY0JqZVRSRG9IellBTFpIbkNLM3hjQnNyM3lRL1RIQUpzWWxFOTB6cXJMdjd2a1A0cTRXNUZEbWY1RVRHaW9vcTkweXViZlphdy9tYWoxeUtKRUM2VjhscEM4WFNkdXNORXRRVXhBUExYSWh4N0ZISGZVSmtDTE9scW5EWXFieTFXRm9QeVkvT04zTzZENmFzaUxFL0JyM1ZqaDNXNENrRkNKQ0YzeERtMlRZM1cyK2g0UncwRzd0Z3RmVEpSNFBELzNWekNDUlYyUjQ2V2R3S2I1YWV2a1Y0SFVJcW9ob2NldUxXK2dBN2Y3NVZiSWxkMnhuUmhKcC8vMnAvcnZZb3RPL3dIYU9KRFZjeW9wUm1ORklsSlZZOXlCZVArOGZzaWlCeHBUcVJkRTlaQUViVHhZeVBtYkRKck9KMVJjb0pRUngxME5tZnpIQ3UweDVuaTJjcFlWckxZWDJvcHplRjIrRnlETXBXRUJXL0ZaUkcwSFFJblFnTE9ZM3VtbktBcHhwWEh2ejAyUitTQ05FT00vckgvSHdqMm03b0xpdjMzZ0VHZTdra1Ewb0xGYkZSKzM2ajFDbmtqTXloZEQ4aC9saW1OSnh2cDF3dWtHVHJTU1RtYWRWVjJpN0hjcjRnSnplZWFIU1NrWlV4MXh0dER1b3VuQTJweEJINFBvSUM0aG1MeVA3YWhGQWJoMkcvZWpLS0JpeTJJcnZibVdtS21raEIwNDUveEM5dHVjNGx5NEdpNXF2N2NBMDJDYUxQd2RQUFV3a2wzUDdReC9UYlpKNWMwSERwWnBUMEs1eGorT1hIdThyYTc1eHZiTG13Vm9PRTFEM0d4QUxYczJVUEl1aVBlZ1lTVWNla1BLRGlTUzVBc0xWQURiU2R2N1NldDhmM2tiQjQvSGFaZzFNUDJ6QWxWNEphUitFMGhGMTQybW1hc1A2R1ZaQmVDam14WjNRNktKeUx3RHNEVnFRN0xzK0J2WnQ5SmlZMmQ4aE54VWNzRU13TUtHRVY4RjJKdmlJZkx6SVNTNWxJNDY2ekczR3FYZEh5NEd6NTdQK2tSTzFUbkM1Z2hDVlBjeFFkbjNNT1cwd1hhd2NtVkZ4dkdIbzNmTDJXVFdTcytXZklzK0VIcFhhc1NGdTc3YXA3WkVMZXM3RmcxM0tlek9DcnJZcnl5YVBEVnpISjlhZVJGamtEZERDNTQ4cTc1RllEMktlelU0bGFSNUVQQ1d5QUV4U1c4VGFaZDlYNHhaRXAyOUxnUDVLZDRFTEo4eFBwbVMyaTVTeHZzRGtXWDZoN3BhSWpKZkhrQ0RSVWoyYkZXa3d2VkpjaUdvL0tFck1jaXZ4RDZaclUxSG5RSHkrSVk5NFNaTyttR1JIMGxLOTEzQlBQZzZBUkhMZldFU093VVJ5QjFnRlB2NWRSZHJkdnczWS9UVVo4TEE3SHJ6ZnVOSE9tMkQ0TEpxMkxnQkZ0ZmhGZVhhNDNTZCtuMU4yNFhzTGI5T09OSFYyUk5CWjlUbEZjL0hEa2dVT1YwazBzVmlCT0ZyV29zbHBMWXg0S3lGWnhlQWp5YTJVSDlocWdmdURlVUtaaWVrS3R1ZU9VSzdtenZiMFgwVmJld01pTXNLWGNleUIvVHVVeGoyQmhyL3ZSazJjS2Y0VktleklhNm9QSS90VkE0Qy96QmRJTS9qRXp3YjJ2YzRHT08wRGw3MlN4OVlCZDE0c1g4eEMzRnVZT0dpTTFFOGtyeHhnT0JuTFBPSkRwYXlIVFRXbWltakFsRjBLa3Q5ZUJDczNWYjlQeUNKdS9VZUw2L0ozNXE5Q1hxQkNpUjFSaE5BQ0hRdGs5S01pV0VRangvbUs2dFB3UjFWOE92ZGVxWXBnMWNCaHFyQXZXZFcwT2xPYlJBWGk0OUpvK2YxTEZlWEREdFRoM3BqeVpRYUpDbk5EazNOZU56TEhRT3J2T2ZJVDVHL0FiZDZMbmEybmZtcng4MzB6NUZkdVl3QXVCSkt5UW01NkNLbUZNa3hJQmM3cllNbExWL09MMERabDVneXRibUtnZkNSaUNZY0tUbGNUOURmN3BlS2ExN0dNZ21xR2tJVjRUL3JNZkRxK1VPYjBrMXVJNzkyQmZFaDB0MnB0NGd1d3Zva055L2N0cDJ2YWJxY0wxN1d1anc5cjMzWGxSL3dmbWU0S015UDZOdDN5UHlyQWxhVE1zOVdic3hEZWZHbEx0d2ROUzFEVWpSZ2dtSjFwU0h3a253WWp5NG5LQUExbmgyY3BRT0RZMW9XZEZZRnRUU1BOeGY0SWxZQnpER0N1Q1V2NFdRUXBNZnkrbXRZRGVwNlZFSXk4SWRMN0wxQ1J0VzRBQXdZQmFSQnZML2phc0xsZnZrSm1XSWlVV2ZWN002WUVMS1JkR1FnKzR4VjlKTFVmNzh6YkF3b25WZzl4YTlJWG9nWG04VkdpS3Y0ZmhTQ3kxd2ZGajBKVDhDK1BvY0hoU21Vak5xV2xTaUxvU3JsZWd2eFNGY20xY3NMNVpzckZOeU0rdnR5TXVicUNDdkg4d2pCMUhyTGIzd0hSNUJDWEFuL0RtRUZzNUlXaUNMK0pIQm1RVHdjK0JUbTRCblk2UFZIYitwWmtvNE1wN0JraElQdmZ6czV5ZnJuM1NDc05BS0E1NnhRS1BJSmxpbndXSzJ5akxDa2R0SjViLzF4WUF6cUMybU94N2JhaTAzWEVRaWJEaFFoNG1ZVlpBL01hR0psb3I0dTRaU1JZMEJjUGJWaXBHYnlKcHQ5NTdnVFhkeG0vL0NIcis2SnBUZ1BKWi93YUp6SEVxUFVPMGxEMjFBcTBKTTg5NEFjUVcyRjQzR1dNckhFYzFwcjdneFhuM1FDcHMyV3YvTWYraTMvM2xEdUxSU0ViMGd3MVlhNFhmV2JUVElzUWptNWJvdGFqeHl4U3JSY28yc0l4TFFFeWl1bWlYMmFUd3E4MThFa2YwVlY5TzliTDI4dmlKczAvRG1mS1QrZU1jWkszeEYzcThmQ2dneXZKT3lmYlAvMTRPSFNPbkNBODk5bFh5S2hCWTRDU2tmRFV2N25ZcnJzYzlZT01VenUzeVppK1hQS0N5bXIrTjhFRDg2TWVJcm0rSjRuNmlrS01xbUp1NkgrVWU1SXVrVUNLL0YvNzJ4dCt0K0NOOHd4cW43a1EyM0ZEcXV5Y0xURnJ0VWg0OG4vazF5UFBzRnBjV1lyZUNUTEZPOGxvWGlKQm8vNGZtM0VWbFgzMXV1alVVZTEwWHlyOFJBUHlFb1BBNzR5ZFZscXRYanE5YUI3VlZQYTFjRXhEYzVEODBDUDIyaDNyYThuU0EyM2g5b21FbEpoU3BBRUFIZjJibXpTd3EvRFpFcWxSam9RZEtxbEg3djk5aXpCWHg1dndmbmkwcW9rMUgvUGFWb01mNzRUVHpLSm9FV3RYTUpFSjg5ME9NV1JOSUdiNzkwcE1jbFVCdVRxMi8zU2NNUGFNSzdzbVl5THBsd3pnelZlUmM1NmZ4NmROdFVxUis5K3VJUEpKRlJKcG5nN0xIY0d1YzRnVlo3UTdNUmV4NlFGSXNPYjFKYkV1N0dXUERreitKRWJiMzRIZTcvZmJQUkhhOHZvcTNmWldqRjhVMkw3dncweXEzMG01d21IWXdkYS9iUXpUMUlOMy83R2N6OFZaKzdra1hrMUJ1Y09FdVM1MmQ1WjNwMTJ4T1M1WEp6dXZzQXd0WStSaFpwRkFLWmx0Z2xDM0R5YzVIQzhvYlJnYjVubXpqYmY4aStiTTdKWnNueEljdHJjaUozcU1xanptZmxndUV3MHMyaTdqRm9QN3MrbGMzeG1PNUZZY2V3VFpadlZxS2VCOEV6a0ExMnMvY0NtdlFPdnpJdGh2dWZ6SWJSZHRMYnI4Wms2Q0QrcGRKS1g1aDBESEpMbzNydHRtaUorL2tjQVJ3aDVxWHptbzBwa3V4ZW1PYkp0ZVROdFRkdFNNRDU0VmkwQUFBQUFBQSIvPjwvc3ZnPg==";
function goldenTreePageHtml(){return String.raw`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><script src="https://telegram.org/js/telegram-web-app.js"></script><title>Golden Tree</title><style>
*{box-sizing:border-box}:root{color-scheme:dark;--a:#20d6c2;--b:#f7c95b}body{margin:0;min-height:100vh;background:radial-gradient(ellipse at 50% 12%,#253b78,#101538 43%,#07091a);color:white;font-family:Arial;padding:14px 10px}.wrap{max-width:560px;margin:auto}.brand{text-align:center;font-size:clamp(25px,7vw,36px);font-weight:1000;color:#e8f7ff;text-shadow:0 2px #147a83,0 0 18px #25e3d477}.brand span{color:var(--b)}.sub{text-align:center;color:#b9c9e8;font-size:12px;margin:6px 0 14px}.top{display:flex;gap:8px}.pill{flex:1;background:linear-gradient(145deg,#202a55,#10162f);border:1px solid #53689a;border-radius:13px;padding:9px;text-align:center}.pill small{display:block;color:#aab8d7;font-size:11px}.pill b{font-size:18px;color:#f7e4a4}.machine{position:relative;margin:16px auto;padding:9px;border:2px solid #e6c45e;border-radius:20px;background:linear-gradient(145deg,#34477d,#111632 60%,#26365f);box-shadow:0 0 0 3px #091027,0 14px 35px #0009}.reels{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:5px;direction:ltr;position:relative;z-index:1}.paylines{position:absolute;inset:9px;width:calc(100% - 18px);height:calc(100% - 18px);z-index:4;pointer-events:none;overflow:visible}.paylines path{fill:none;stroke:#ffe47d;stroke-width:4;stroke-linecap:round;stroke-linejoin:round;filter:drop-shadow(0 0 5px #ffcf38);stroke-dasharray:1000;stroke-dashoffset:1000;animation:gtLine .75s ease forwards}.paylines[hidden]{display:none}@keyframes gtLine{to{stroke-dashoffset:0}}.reel{height:clamp(180px,58vw,280px);display:grid;grid-template-rows:repeat(3,1fr);gap:3px;padding:3px;border:1px solid #f0d47a;border-radius:9px;background:#101633}.cell{display:flex;align-items:center;justify-content:center;position:relative;border-radius:6px;background:radial-gradient(circle,#364578,#111735);font-size:clamp(26px,8vw,48px);text-shadow:0 4px 8px #0009}.cell svg{width:90%;height:90%;overflow:visible;filter:drop-shadow(0 5px 5px #0009)}.cell .symbol-art{position:relative;z-index:1;display:block;width:100%;height:100%;background-image:url('${GT_SYMBOLS_DATA_URI}');background-repeat:no-repeat;background-size:400% 300%;background-position:var(--sx) var(--sy);filter:drop-shadow(0 4px 2px #000c) drop-shadow(0 0 3px #ffd36b66)}
.bonus-art .symbol-art{width:clamp(42px,12vw,62px);height:76px;flex:0 0 clamp(42px,12vw,62px)}
.wild .symbol-art{filter:drop-shadow(0 5px 3px #000d) drop-shadow(0 0 5px #ffcf52aa)}
.wild{background:radial-gradient(circle,#4b8b76,#152d48);border:1px solid #ffd66b}.mult{position:absolute;bottom:2px;right:2px;font-size:10px;color:#fff4a8}.reels.spin .cell{animation:blur .1s linear infinite alternate}@keyframes blur{to{filter:blur(2px);transform:translateY(3px)}}.controls{background:linear-gradient(145deg,#182044,#0c1128);border:1px solid #3b4a7c;border-radius:16px;padding:12px}.bets{display:grid;grid-template-columns:repeat(5,1fr);gap:5px;margin-bottom:12px}.bet,.action{border:1px solid #69739a;border-radius:24px;padding:10px 2px;background:#1a2040;color:white;font-weight:800}.bet{font-size:12px}.bet.active{border:2px solid var(--b);color:#ffe28b}.actions{display:grid;grid-template-columns:1fr 1.4fr 1fr;gap:7px;align-items:center}.action{border-radius:12px;font-size:12px}.spin{height:72px;border-radius:50%;border:3px solid #ffe18a;background:radial-gradient(circle at 35% 25%,#39e0ca,#087d83 55%,#063f59);color:white;font-size:24px;font-weight:1000}.bonusrow{display:flex;gap:8px;margin-top:9px}.bonusrow button{flex:1}.status{text-align:center;min-height:28px;color:#f7d879;font-size:13px;margin:9px}.footer{display:flex;justify-content:space-between;background:#080d20;border:1px solid #46537b;border-radius:25px;padding:10px;margin-top:12px;color:#c5d2ec;font-size:12px}.modal{position:fixed;inset:0;z-index:20;background:#02040ddd;display:none;align-items:center;justify-content:center;padding:18px}.modal.show{display:flex}.dialog{width:min(100%,420px);border:2px solid #f5d16b;border-radius:20px;background:linear-gradient(145deg,#28366c,#101631);padding:22px;text-align:center}.dialog h2{color:#ffe28b}.buy{width:100%;padding:13px;border:0;border-radius:12px;background:linear-gradient(135deg,#f9df91,#c28a2f);font-weight:1000}.bigwin{font-size:58px;color:#ffe35b;font-weight:1000}.close{float:left;background:#ffffff20;color:white;border:0;border-radius:50%;padding:5px 12px}.confetti{position:fixed;inset:0;pointer-events:none;z-index:30}.confetti i{position:absolute;top:-20px;width:7px;height:13px;background:#f8d45f;animation:drop 2s linear forwards}.confetti i:nth-child(3n){background:#24d7c3}@keyframes drop{to{transform:translateY(110vh) rotate(680deg);opacity:.2}}@media(max-width:370px){.bet{font-size:10px}.reel{padding:2px;gap:2px}.spin{height:64px}}
/* Golden Tree cabinet redesign */
body{padding:10px 9px 24px;background:radial-gradient(ellipse at 50% 0%,#4a287c 0%,#1b1640 42%,#080b20 100%);font-family:Arial,sans-serif}
.wrap{max-width:520px}
.brand{font-size:clamp(28px,8vw,40px);letter-spacing:1px;color:#fff4c9;text-shadow:0 2px 0 #754214,0 0 16px #f4c65a99}
.brand span{color:#ffd65a}
.sub{margin:3px 0 10px;color:#e8d8ae;font-weight:700}
.jackpots{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;margin:0 0 10px}
.jp{min-width:0;text-align:center;padding:7px 2px 6px;border:1px solid #e8c66a;border-radius:9px;background:linear-gradient(180deg,#493078,#1a163b 78%);box-shadow:inset 0 1px #fff5b344,0 3px 9px #0008}
.jp b{display:block;color:#ffe58c;font-size:clamp(10px,2.8vw,13px);letter-spacing:.3px}
.jp small{display:block;color:#fff0c4;font-size:9px;margin-top:3px;white-space:nowrap}
.top{align-items:stretch;gap:6px}
.pill{border:1px solid #e0bd65;background:linear-gradient(145deg,#32245c,#141631);box-shadow:inset 0 1px #fff4b333}
.pill small{color:#e8d9b8}
.pill b{color:#ffe27d}
.machine{margin:10px auto 12px;padding:8px;border:3px solid #f3d16b;border-radius:17px;background:linear-gradient(145deg,#563a83,#17163a 55%,#33204f);box-shadow:0 0 0 2px #4c2b71,0 0 22px #f5ca5b55,inset 0 0 16px #000b}
.reels{gap:4px}
.reel{height:clamp(174px,53vw,254px);padding:3px;gap:3px;border:2px solid #e9c76a;border-radius:8px;background:linear-gradient(180deg,#17132e,#29204a)}
.cell{border-radius:5px;position:relative;overflow:hidden;background:radial-gradient(ellipse at 50% 28%,#33204f 0%,#1b1234 58%,#100b24 100%);box-shadow:inset 0 1px 2px #fff3,inset 0 -5px 9px #0008}
.cell:before{content:"";position:absolute;inset:2px 3px auto;height:34%;border-radius:50%;background:linear-gradient(180deg,#ffffff13,transparent);pointer-events:none}
.cell svg{position:relative;z-index:1;width:100%;height:100%;overflow:visible;filter:drop-shadow(0 4px 2px #000c) drop-shadow(0 0 3px #ffd36b66)}
.wild{background:radial-gradient(ellipse at 50% 30%,#664018,#29163e 70%,#130c29);border:1px solid #ffe27a;box-shadow:inset 0 0 13px #ffc84c66,0 0 7px #f4c55a66}
.wild svg{filter:drop-shadow(0 5px 3px #000d) drop-shadow(0 0 5px #ffcf52aa)}
.cell svg defs linearGradient stop:first-child{stop-opacity:1}
.controls{padding:11px;border:2px solid #b78a43;background:linear-gradient(145deg,#251b4a,#0d112a 75%);box-shadow:0 8px 20px #0007}
.betbar{display:grid;grid-template-columns:42px 1fr 42px;gap:6px;align-items:center;margin-bottom:8px}
.betstep{height:37px;border:1px solid #e3c36c;border-radius:9px;background:linear-gradient(180deg,#694b91,#30204e);color:#ffe38a;font-size:21px;font-weight:900}
.betlabel{text-align:center;color:#e9d8ae;font-size:11px;font-weight:800}
.bets{margin:5px 0 11px}
.bet{background:linear-gradient(180deg,#3b2b65,#1b193c);border-color:#9c80b7;color:#f5e8cb}
.bet.active{background:linear-gradient(180deg,#f7d978,#b97c2e);color:#321c42;border:2px solid #fff0a4;box-shadow:0 0 10px #f4cf67aa}
.actions{grid-template-columns:1fr 1.35fr 1fr;gap:6px}
.action{background:linear-gradient(180deg,#57417e,#27204b);border:1px solid #c5a35e;color:#fff1cf}
#shop-open{background:linear-gradient(180deg,#a16a31,#57301f);border-color:#f6d57b}
#turbo{background:linear-gradient(180deg,#4c4784,#27214e)}
.spin{height:70px;border:3px solid #fff0a5;background:radial-gradient(circle at 35% 25%,#ffeaa0,#d69b32 48%,#75401e);color:#4a2251;text-shadow:0 1px #fff8;font-size:27px;box-shadow:0 0 15px #f8d46b77,inset 0 2px #fff9}
.bonusrow{gap:6px}
.bonusrow .action{background:linear-gradient(180deg,#40306b,#201b43)}
.status{color:#ffe18a;font-weight:700}
.footer{background:linear-gradient(90deg,#120f29,#28204a,#120f29);border-color:#8f744c;color:#eadbb8}
.bonus-dialog{max-height:88vh;overflow:auto;width:min(100%,440px);padding:16px}.bonus-dialog h2{margin:8px 0 14px;color:#ffe27b;font-family:Georgia,serif;font-size:30px;text-shadow:0 3px #8a4c13}.bonus-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.bonus-card{min-height:145px;border:2px solid #e6b94d;border-radius:14px;background:linear-gradient(145deg,#4b327b,#1a1439);color:#fff3d4;padding:10px 6px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;box-shadow:inset 0 0 14px #f4c85a22,0 5px 12px #0007}.bonus-card.selected{outline:3px solid #fff0a0;background:linear-gradient(145deg,#7650a4,#281b53);box-shadow:0 0 16px #f5ca5b88}.bonus-art{display:flex;align-items:center;justify-content:center;gap:0;min-height:76px;filter:drop-shadow(0 4px 5px #0009)}.bonus-art svg{width:clamp(42px,12vw,62px);height:76px;overflow:visible}.mystery-mark{font-size:27px;font-weight:1000;color:#ffe36e;text-shadow:0 2px #8a4319}.bonus-card b{font-size:13px;color:#ffe18a}.bonus-card small{font-size:12px;color:#fff;line-height:1.5}.bonus-bet{display:grid;grid-template-columns:42px 1fr 42px;gap:8px;align-items:center;margin:14px 0}.bonus-bet button{height:40px;border:2px solid #f4c85b;border-radius:10px;background:linear-gradient(#ffdb72,#b86d1c);color:#371a36;font-size:24px;font-weight:900}.bonus-bet strong{padding:10px 4px;border:2px solid #f4c85b;border-radius:10px;background:#ffe8a4;color:#291744;font-size:13px}.bonus-dialog .buy{margin-top:5px}@media(max-width:360px){.bonus-card{min-height:125px}.bonus-dialog{padding:12px}}.dialog{background:linear-gradient(145deg,#493176,#171633);border-color:#f1ce71;box-shadow:0 12px 40px #000b}
.buy{background:linear-gradient(135deg,#ffe9a1,#d29a3d 65%,#8d5427);color:#321c37}

.jp strong{display:block;color:#fff4bb;font-size:clamp(11px,3vw,16px);line-height:1.35;margin:3px 0;text-shadow:0 0 8px #f7d26c88}
.double-bet{display:block;width:100%;margin:-4px 0 9px;padding:8px;border:1px solid #e6c46e;border-radius:9px;background:linear-gradient(180deg,#58417d,#241b45);color:#ffe8a6;font-weight:900}
.double-bet:active,.betstep:active{transform:translateY(1px);filter:brightness(1.2)}
.jackpots{padding:3px;border-radius:12px;background:linear-gradient(90deg,#9a6b30,#f3d87a,#815328);box-shadow:0 0 15px #e6bd5b33}
.jp{border-color:#f7d77d}
@media(max-width:370px){.jp{padding:6px 1px}.jp small{font-size:8px}.betstep{height:34px}.double-bet{font-size:12px}}


/* Architecture v1.1: suppress unimplemented jackpot and unresolved x2 economy controls. */
.jackpots{display:none!important}
.double-bet{display:none!important}
.status{min-height:30px}
.footer{position:sticky;bottom:6px;z-index:5;box-shadow:0 6px 24px #0009}
@media(max-width:390px){.reel{height:clamp(160px,51vw,205px)}.machine{padding:6px}.reels{gap:3px}}
.cell .symbol-art{position:relative;z-index:1;display:block;width:100%;height:100%;background-image:url('${GT_SYMBOLS_DATA_URI}');background-repeat:no-repeat;background-size:400% 300%;background-position:var(--sx) var(--sy);filter:drop-shadow(0 4px 2px #000c) drop-shadow(0 0 3px #ffd36b66)}
.bonus-art .symbol-art{width:clamp(42px,12vw,62px);height:76px;flex:0 0 clamp(42px,12vw,62px)}
.wild .symbol-art{filter:drop-shadow(0 5px 3px #000d) drop-shadow(0 0 5px #ffcf52aa)}
</style></head><body><main class="wrap"><div class="brand">✦ <span>GOLDEN</span> TREE ✦</div><div class="sub">Syria Cash • لعبة البكرات الذهبية</div><div class="jackpots"><div class="jp"><b>GRAND</b><strong id="jackpot-grand">—</strong><small>الجائزة الكبرى</small></div><div class="jp"><b>MAJOR</b><strong id="jackpot-major">—</strong><small>الجائزة الكبيرة</small></div><div class="jp"><b>MINOR</b><strong id="jackpot-minor">—</strong><small>الجائزة المتوسطة</small></div><div class="jp"><b>MINI</b><strong id="jackpot-mini">—</strong><small>الجائزة المصغّرة</small></div></div><div class="top"><div class="pill"><small>رصيد نقاطك</small><b id="balance">—</b></div><div class="pill"><small>مجموع أرباح الجولة</small><b id="win">0</b></div><button class="action" id="sound">🔊</button></div><section class="machine"><svg class="paylines" id="paylines" viewBox="0 0 500 300" preserveAspectRatio="none" hidden></svg><div class="reels" id="reels"></div></section><section class="controls"><div class="betbar"><button class="betstep" id="bet-down" aria-label="تقليل الرهان">−</button><div class="betlabel">قيمة الرهان لكل جولة</div><button class="betstep" id="bet-up" aria-label="زيادة الرهان">+</button></div><button class="double-bet" id="bet-double">×2 مضاعفة الرهان</button><div class="bets" id="bets"></div><div class="actions"><button class="action" id="shop-open">شراء العلاوة</button><button class="spin" id="spin" disabled>▶</button><button class="action" id="turbo">⚡ سريع</button></div><div class="bonusrow"><button class="action" id="bonus-spin" disabled>جولات العلاوة: <span id="remaining">0</span></button><button class="action" id="help">جدول الجوائز</button></div><div class="status" id="status">جارٍ التحميل…</div></section><div class="footer"><span>SYRIA CASH</span><span>الرهان <b id="current-bet">—</b></span><span id="mode">عادي</span></div></main><div class="modal" id="shop"><div class="dialog bonus-dialog"><button class="close" data-close="shop">×</button><h2>BUY BONUS</h2><div class="bonus-grid" id="bonus-packages"><button class="bonus-card" data-package="wild1"><span class="bonus-art" data-art="1"></span><b>شجرة Wild واحدة</b><small id="wild1-meta">—</small></button><button class="bonus-card" data-package="wild2"><span class="bonus-art" data-art="2"></span><b>شجرتا Wild</b><small id="wild2-meta">—</small></button><button class="bonus-card" data-package="wild3"><span class="bonus-art" data-art="3"></span><b>ثلاث أشجار Wild</b><small id="wild3-meta">—</small></button><button class="bonus-card" data-package="mystery"><span class="bonus-art" data-art="mystery"></span><b>الرموز المخفية</b><small id="mystery-meta">—</small></button></div><div class="bonus-bet"><button id="bonus-bet-down">−</button><strong>رهان الجولة: <span id="package-bet">—</span></strong><button id="bonus-bet-up">+</button></div><p class="muted">يُخصم سعر الباقة المحددة من رصيد النقاط بعد تأكيد الشراء.</p><button class="buy" id="buy" disabled>شراء الباقة المحددة</button><p id="bonus-selection" class="muted">اختر إحدى الباقات أعلاه</p></div></div><div class="modal" id="result"><div class="dialog"><h2 id="result-title">مبروك!</h2><div class="bigwin" id="result-amount">0</div><p>نقطة أضيفت إلى رصيدك</p><button class="buy" data-close="result">متابعة</button></div></div><div class="modal" id="help-modal"><div class="dialog help-dialog"><button class="close" data-close="help-modal">×</button><h2>معلومات Golden Tree</h2><div class="help-section"><h3>طريقة اللعب</h3><p>تتكون اللعبة من 5 بكرات و3 صفوف. يبدأ احتساب التركيبة من البكرة الأولى، وتظهر خطوط الربح العشرة فوق البكرات بعد توقفها. اختر قيمة الرهان ثم اضغط زر الدوران.</p></div><div class="help-section"><h3>🌳 Wild — الشجرة الذهبية</h3><p>تحل الشجرة محل الرموز العادية في خطوط الربح، وتحمل مضاعفاً ×2 أو ×3 أو ×5. لا تستبدل رموز Scatter. يحدد الخادم المضاعف وقيمة الفوز.</p></div><div class="help-grid"><section class="help-section"><h3>⭐ Star Scatter</h3><p>رمز Scatter مستقل. تُحسب مرات ظهوره وفق قاعدة النجمة المعتمدة في محرك اللعبة.</p></section><section class="help-section"><h3>💲 Dollar Scatter</h3><p>رمز Scatter مستقل عن النجمة، وله قاعدة احتساب منفصلة. لا يتم جمع النوعين كرمز واحد.</p></section></div><div class="help-section"><h3>جدول الجوائز</h3><p>تعرض قيم الجوائز بحسب جدول الدفع الذي يعتمده مدير اللعبة. لا تعتمد هذه الصفحة أرقاماً مرجعية من اللعبة الأصلية كقيم إنتاجية.</p></div><div class="help-section"><h3>شراء BONUS</h3><p>شراء العلاوة عملية مدفوعة بالنقاط. لا توجد لفات مجانية يومية؛ جولات العلاوة لا تبدأ إلا بعد نجاح عملية الشراء وتأكيدها من الخادم.</p></div></div></div><div class="confetti" id="confetti"></div><script>
let selectedPackage=null;let tg=window.Telegram?.WebApp;try{tg?.ready();tg?.expand()}catch(e){}const readLaunchInitData=()=>{try{return new URLSearchParams(location.hash.slice(1)).get("tgWebAppData")||new URLSearchParams(location.search).get("tgWebAppData")||""}catch(e){return""}};let initData=tg?.initData||readLaunchInitData(),el=id=>document.getElementById(id);let state=null,bet=20,busy=false,turbo=false,bonusId=null,remaining=0,soundOn=true,audio=null;const GT_SPRITE_POS={lemon:["0%","0%"],cherry:["33.333%","0%"],orange:["66.667%","0%"],plum:["100%","0%"],grape:["0%","50%"],melon:["33.333%","50%"],bell:["66.667%","50%"],seven:["100%","50%"],dollar:["0%","100%"],star:["33.333%","100%"],tree:["66.667%","100%"],gem:["100%","100%"]};
function symbolMarkup(id){const p=GT_SPRITE_POS[id]||GT_SPRITE_POS.lemon;return '<span class="symbol-art" style="--sx:'+p[0]+';--sy:'+p[1]+'" aria-hidden="true"></span>';}

async function api(path,body){const r=await fetch(path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({initData,...body})}),d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||"تعذر تنفيذ العملية");return d}function tone(f){if(!soundOn)return;try{audio=audio||new(window.AudioContext||window.webkitAudioContext)();if(audio.state==="suspended")audio.resume();const o=audio.createOscillator(),g=audio.createGain();o.frequency.value=f;g.gain.setValueAtTime(.07,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.14);o.connect(g);g.connect(audio.destination);o.start();o.stop(audio.currentTime+.15)}catch(e){}}
function cell(c){const id=typeof c==="string"?c:c.id,m=Number(c.mult||1);return '<div class="cell '+(id==="tree"?"wild":"")+'">'+symbolMarkup(id)+(id==="tree"?'<span class="mult">×'+m+'</span>':"")+'</div>'}function render(g){el("reels").innerHTML=Array.from({length:5},(_,c)=>'<div class="reel">'+Array.from({length:3},(_,r)=>cell(g[c][r])).join("")+'</div>').join("")}
function drawBonusPackages(){const labels={wild1:"شجرة Wild واحدة",wild2:"شجرتا Wild",wild3:"ثلاث أشجار Wild",mystery:"الرموز المخفية"};for(const art of el("bonus-packages").querySelectorAll("[data-art]")){const n=art.dataset.art;art.innerHTML=n==="mystery"?'<span class="mystery-mark">?</span>'+symbolMarkup("tree")+'<span class="mystery-mark">?</span>':symbolMarkup("tree").repeat(Number(n));}for(const p of (state.bonusPackages||[])){const elMeta=document.getElementById(p.id+"-meta");if(elMeta)elMeta.textContent=Number(p.cost).toLocaleString("en-US")+" نقطة • "+p.spins+" جولات";}el("bonus-packages").querySelectorAll("[data-package]").forEach(card=>card.onclick=()=>{selectedPackage=card.dataset.package;el("bonus-packages").querySelectorAll("[data-package]").forEach(x=>x.classList.toggle("selected",x===card));const p=state.bonusPackages.find(x=>x.id===selectedPackage);el("buy").disabled=!p;el("bonus-selection").textContent=labels[selectedPackage]+" — "+p.spins+" جولات مقابل "+Number(p.cost).toLocaleString("en-US")+" نقطة";});}function stepBonusBet(dir){if(!state)return;const i=state.bets.indexOf(bet),n=Math.max(0,Math.min(state.bets.length-1,(i<0?0:i)+dir));updateBet(state.bets[n]);}function drawBets(){el("bets").innerHTML=state.bets.map(v=>'<button class="bet '+(v===bet?"active":"")+'" data-v="'+v+'">'+v.toLocaleString("en-US")+'</button>').join("");el("bets").querySelectorAll("button").forEach(x=>x.onclick=()=>{if(busy)return;bet=Number(x.dataset.v);drawBets();el("current-bet").textContent=bet;el("package-bet").textContent=bet+" نقطة"})}
function drawLines(wins){const svg=el("paylines");svg.innerHTML="";const active=(wins||[]).filter(x=>x.line>0);if(!active.length){svg.hidden=true;return}svg.hidden=false;for(const w of active){const pts=w.rows.map((r,c)=>((c+.5)*100)+","+((r+.5)*100));const p=document.createElementNS("http://www.w3.org/2000/svg","path");p.setAttribute("d","M"+pts.join(" L"));svg.appendChild(p)}}
function celebrate(){el("confetti").innerHTML=Array.from({length:36},()=>'<i style="left:'+Math.random()*100+'%;animation-delay:'+Math.random()*.6+'s"></i>').join("");setTimeout(()=>el("confetti").innerHTML="",2200)}
function winModal(n){if(n<=0)return;el("result-title").textContent=n>=bet*30?"MEGA WIN":"مبروك!";el("result-amount").textContent=Number(n).toLocaleString("en-US");el("result").classList.add("show");celebrate();tone(880);setTimeout(()=>tone(1180),170)}
async function animate(g){const rs=[...el("reels").children];el("reels").classList.add("spin");for(let i=0;i<5;i++){await new Promise(r=>setTimeout(r,turbo?70:230));rs[i].innerHTML=Array.from({length:3},(_,j)=>cell(g[i][j])).join("");tone(280+i*90)}el("reels").classList.remove("spin")}
async function spin(isBonus){if(busy)return;if(isBonus&&(!bonusId||remaining<1))return;busy=true;el("spin").disabled=true;el("bonus-spin").disabled=true;el("status").textContent="تدور البكرات…";tone(180);try{const d=await api(isBonus?"/golden-tree/bonus-spin":"/golden-tree/spin",isBonus?{bonusId,requestKey:crypto.randomUUID()}:{bet,requestKey:crypto.randomUUID()});await animate(d.grid);drawLines(d.wins);el("balance").textContent=Number(d.balance).toLocaleString("en-US")+" نقطة";el("win").textContent=Number(d.win).toLocaleString("en-US");if(isBonus){remaining=d.remaining;el("remaining").textContent=remaining;if(!remaining){bonusId=null;el("mode").textContent="عادي"}}el("status").textContent=d.win>0?"تركيبة رابحة!":"حظ أوفر في الجولة القادمة";winModal(d.win)}catch(e){el("status").textContent=e.message}finally{busy=false;el("spin").disabled=false;el("bonus-spin").disabled=!bonusId||remaining<1}}
async function load(){render(Array.from({length:5},()=>Array.from({length:3},()=>"lemon")));for(let attempt=0;!initData&&attempt<12;attempt++){tg=window.Telegram?.WebApp||tg;try{tg?.ready();tg?.expand()}catch(e){}initData=tg?.initData||readLaunchInitData();if(!initData)await new Promise(resolve=>setTimeout(resolve,250))}if(!initData){el("status").textContent="تعذر استلام بيانات Telegram الآمنة. أغلق اللعبة وافتحها مجدداً من زر اللعبة داخل البوت.";return}try{state=await api("/golden-tree/state",{});el("balance").textContent=Number(state.balance).toLocaleString("en-US")+" نقطة";bet=state.bets[0];drawBets();el("current-bet").textContent=bet;drawBonusPackages();el("spin").disabled=false;if(state.bonus){bonusId=state.bonus.id;remaining=state.bonus.remaining;el("remaining").textContent=remaining;el("bonus-spin").disabled=false;el("mode").textContent="علاوة مشتراة"}render(Array.from({length:5},()=>Array.from({length:3},()=>"lemon")));el("status").textContent="اختر الرهان واضغط زر الدوران."}catch(e){el("status").textContent=e.message}}
function updateBet(v){bet=v;drawBets();el("current-bet").textContent=bet;el("package-bet").textContent=bet+" نقطة"}function stepBet(dir){if(!state||busy)return;const i=state.bets.indexOf(bet),next=Math.max(0,Math.min(state.bets.length-1,(i<0?0:i)+dir));updateBet(state.bets[next])}function doubleBet(){if(!state||busy)return;const target=bet*2;const valid=state.bets.filter(v=>v<=target);updateBet(valid.length?valid[valid.length-1]:state.bets[0]);}el("bonus-bet-down").onclick=()=>stepBonusBet(-1);el("bonus-bet-up").onclick=()=>stepBonusBet(1);el("bet-double").onclick=doubleBet;el("bet-down").onclick=()=>stepBet(-1);el("bet-up").onclick=()=>stepBet(1);el("spin").onclick=()=>spin(false);el("bonus-spin").onclick=()=>spin(true);el("turbo").onclick=()=>{turbo=!turbo;el("turbo").textContent=turbo?"سريع: مفعل":"⚡ سريع"};el("sound").onclick=()=>{soundOn=!soundOn;el("sound").textContent=soundOn?"🔊":"🔇";tone(600)};el("shop-open").onclick=()=>{selectedPackage=null;el("package-bet").textContent=bet+" نقطة";el("buy").disabled=true;el("bonus-selection").textContent="اختر إحدى الباقات أعلاه";el("shop").classList.add("show")};el("buy").onclick=async()=>{if(busy)return;busy=true;el("buy").disabled=true;try{const d=await api("/golden-tree/bonus-buy",{bet,packageId:selectedPackage,requestKey:crypto.randomUUID()});el("balance").textContent=Number(d.balance).toLocaleString("en-US")+" نقطة";bonusId=d.bonusId;remaining=d.remaining;el("remaining").textContent=remaining;el("bonus-spin").disabled=false;el("mode").textContent="علاوة مشتراة";el("shop").classList.remove("show");el("status").textContent="تم شراء العلاوة. ابدأ جولاتك الإضافية."}catch(e){el("status").textContent=e.message}finally{busy=false;el("buy").disabled=false}};el("help").onclick=()=>el("help-modal").classList.add("show");document.querySelectorAll("[data-close]").forEach(x=>x.onclick=()=>el(x.dataset.close).classList.remove("show"));load();</script></body></html>`;}
function goldenTreeAdminPage(adminPath){const base=JSON.stringify(adminPath),attr=String(adminPath).replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;").replace(/>/g,"&gt;");return String.raw`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>إدارة Golden Tree</title><style>*{box-sizing:border-box}body{margin:0;background:#0b1220;color:#eef3fb;font:16px Arial;line-height:1.8}header{padding:18px;background:#121e32}main{max-width:900px;margin:18px auto;padding:12px}.card{background:#142239;border:1px solid #293d5b;border-radius:16px;padding:16px;margin:12px 0}input{font:inherit;border-radius:9px;padding:10px;border:1px solid #385071;background:#0b1729;color:#fff;width:100%;margin:5px 0}button{font:inherit;border:0;border-radius:9px;padding:10px 14px;background:#168d91;color:white;margin:4px}.grid{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}.muted{color:#9cb0cf;font-size:14px}@media(max-width:600px){.grid{grid-template-columns:1fr}}</style></head><body><header><b>🌳 Syria Cash — إدارة Golden Tree</b></header><main><div class="card" id="login"><h3>دخول الإدارة</h3><input id="key" type="password" placeholder="مفتاح الإدارة"><button onclick="login()">دخول</button><a href="__ATTR__">لوحة الإدارة</a></div><div id="panel" style="display:none"><div class="card"><h3>إعدادات اللعبة</h3><label><input id="enabled" type="checkbox" style="width:auto"> تفعيل اللعبة</label><label>قيم الرهان مفصولة بفواصل</label><input id="bets" placeholder="20,40,80,100,200"><div class="grid"><label>سعر شراء العلاوة<input id="cost" type="number" min="1"></label><label>عدد جولات العلاوة<input id="spins" type="number" min="1" max="20"></label><label>وزن ظهور Wild<input id="wild" type="number" min="1" max="20"></label><label>وزن ظهور Scatter<input id="scatter" type="number" min="1" max="20"></label></div><h3>باقات شراء BONUS الأربع</h3><p class="muted">حدد سعر وعدد الجولات لكل باقة. القيم هنا هي التي يعتمدها الخادم عند الخصم.</p><div class="grid"><label>شجرة Wild واحدة — السعر<input id="pkg-wild1-cost" type="number" min="1"></label><label>عدد الجولات<input id="pkg-wild1-spins" type="number" min="1" max="50"></label><label>شجرتا Wild — السعر<input id="pkg-wild2-cost" type="number" min="1"></label><label>عدد الجولات<input id="pkg-wild2-spins" type="number" min="1" max="50"></label><label>ثلاث أشجار Wild — السعر<input id="pkg-wild3-cost" type="number" min="1"></label><label>عدد الجولات<input id="pkg-wild3-spins" type="number" min="1" max="50"></label><label>الرموز المخفية — السعر<input id="pkg-mystery-cost" type="number" min="1"></label><label>عدد الجولات<input id="pkg-mystery-spins" type="number" min="1" max="50"></label></div><button onclick="save()">حفظ الإعدادات</button><p class="muted">لا توجد محاولات مجانية. شراء العلاوة مدفوع مسبقاً. تغيير الأوزان يؤثر في الجولات الجديدة.</p></div><div class="card"><h3>إحصائيات اللعبة</h3><div id="stats"></div><h3>آخر الجولات</h3><div id="recent"></div></div></div><div id="msg" class="muted"></div></main><script>const BASE=__BASE__;let K="";const el=id=>document.getElementById(id);async function api(path,body){const r=await fetch(BASE+path,{method:body?"POST":"GET",headers:Object.assign({"x-admin-key":K},body?{"content-type":"application/json"}:{}),body:body?JSON.stringify(body):undefined}),d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||"فشل الطلب");return d}async function login(){K=el("key").value.trim();try{await load();el("login").style.display="none";el("panel").style.display="block";el("msg").textContent="تم تسجيل الدخول"}catch(e){K="";el("msg").textContent=e.message}}async function load(){const d=await api("/golden-tree/data");el("enabled").checked=d.enabled;el("bets").value=d.bets.join(",");el("cost").value=d.bonusCost;el("spins").value=d.bonusSpins;el("wild").value=d.wild;for(const p of d.packages||[]){el("pkg-"+p.id+"-cost").value=p.cost;el("pkg-"+p.id+"-spins").value=p.spins;}el("scatter").value=d.scatter;el("stats").textContent="عدد الجولات: "+d.total+" | إجمالي الرهانات: "+d.staked+" | إجمالي الجوائز: "+d.paid;el("recent").innerHTML=d.recent.map(x=>'<p>#'+x.id+' — '+x.telegram_id+' — رهان '+x.bet_points+' — جائزة '+x.win_points+'</p>').join("")||"لا توجد جولات"}async function save(){try{const bets=el("bets").value.split(",").map(x=>Number(x.trim()));await api("/golden-tree/config",{enabled:el("enabled").checked,bets,bonusCost:Number(el("cost").value),bonusSpins:Number(el("spins").value),wildWeight:Number(el("wild").value),scatterWeight:Number(el("scatter").value),bonusPackages:["wild1","wild2","wild3","mystery"].map(id=>({id,cost:Number(el("pkg-"+id+"-cost").value),spins:Number(el("pkg-"+id+"-spins").value)}))});await load();el("msg").textContent="تم حفظ الإعدادات"}catch(e){el("msg").textContent=e.message}}</script></body></html>`.replace("__ATTR__",attr).replace("__BASE__",base);}

function gamesPageHtml(scratchEnabled,wheelEnabled,goldenTreeEnabled=false) {
  const cards=[];
  if (scratchEnabled) cards.push('<a class="game" href="/scratch"><span class="emoji">🎟️</span><b>اكشط واربح</b><small>اختر بطاقة واكشف جائزتك</small><span class="go">العب الآن ←</span></a>');
  if (wheelEnabled) cards.push('<a class="game" href="/wheel"><span class="emoji">🎡</span><b>عجلة الحظ</b><small>أدر العجلة واكتشف الجائزة</small><span class="go">العب الآن ←</span></a>');
  if (goldenTreeEnabled) cards.push('<a class="game" href="/golden-tree"><span class="emoji">🌳</span><b>Golden Tree</b><small>تحدّ البكرات الذهبية</small><span class="go">العب الآن ←</span></a>');
  const empty = cards.length ? "" : '<p class="empty">لا توجد ألعاب متاحة حالياً.</p>';
  return String.raw`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><script src="https://telegram.org/js/telegram-web-app.js"></script><title>ألعاب سوريا كاش</title><style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;background:radial-gradient(ellipse at 50% 0%,#1b3152,#0b1425 52%,#05070d);color:#f7f2e7;font-family:Arial,sans-serif;padding:24px 14px}.wrap{max-width:520px;margin:auto}.brand{text-align:center;color:#f4d58c;font-weight:900;letter-spacing:3px;font-size:13px}h1{text-align:center;margin:15px 0 5px;font-size:28px}.sub{text-align:center;color:#aebbd0;line-height:1.8;margin:0 0 22px}.games{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:13px}.game{min-height:190px;text-decoration:none;color:#fff;background:linear-gradient(145deg,#182943,#0b1424);border:1px solid #8e713d88;border-radius:20px;padding:18px 13px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;box-shadow:0 14px 30px #0007}.emoji{font-size:43px;filter:drop-shadow(0 5px 12px #d8b66b55)}.game b{font-size:18px;color:#ffe7a3}.game small{color:#aebbd0;text-align:center;line-height:1.6}.go{margin-top:7px;background:linear-gradient(135deg,#f6df9e,#b88b43);color:#17120a;padding:8px 16px;border-radius:10px;font-weight:900}.empty{text-align:center;color:#b9c5d5}.back{display:block;margin:22px auto 0;border:1px solid #8e713d;background:#111e33;color:#ffe7a3;border-radius:12px;padding:12px 20px;font-weight:800} @media(max-width:360px){.games{grid-template-columns:1fr}}
</style></head><body><main class="wrap"><div class="brand">✦ SYRIA CASH ✦</div><h1>🎮 مركز الألعاب</h1><p class="sub">اختر لعبتك وابدأ التحدي</p><section class="games">__CARDS__</section>__EMPTY__<button class="back" onclick="try{Telegram.WebApp.close()}catch(e){history.back()}">العودة إلى البوت</button></main><script>try{Telegram.WebApp.ready();Telegram.WebApp.expand()}catch(e){}document.querySelectorAll("a.game[href^=\"/\"]").forEach(a=>a.addEventListener("click",e=>{e.preventDefault();location.href=a.getAttribute("href")+location.hash;}));</script></body></html>`.replace("__CARDS__",cards.join("")).replace("__EMPTY__",empty);
}
function scratchPageHtml() {
  return String.raw`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><script src="https://telegram.org/js/telegram-web-app.js"></script><title>اكشط واربح - Syria Cash</title><style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;background:radial-gradient(ellipse at 50% 0%,#1b3152,#0b1425 50%,#05070d);color:#f7f2e7;font-family:Arial,sans-serif;padding:20px 12px 35px;touch-action:pan-y}.wrap{max-width:520px;margin:auto}.brand{text-align:center;color:#f4d58c;font-weight:900;letter-spacing:3px;font-size:12px}h1{text-align:center;margin:12px 0 4px;color:#ffe7a3;font-size:26px}.sub{text-align:center;color:#aebbd0;font-size:13px;line-height:1.8;margin:6px 0 18px}.top{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin:12px 0}.pill{background:#111e33;border:1px solid #80673d;border-radius:13px;padding:11px;text-align:center;color:#ffe7a3;font-weight:900}.pill small{display:block;color:#aebbd0;font-size:11px;margin-bottom:4px}.notice{border:1px solid #725b35;background:#151e2d;border-radius:12px;padding:10px;color:#e5cc91;text-align:center;font-size:12px;line-height:1.7}.actions{text-align:center;margin:15px 0}.start{width:100%;border:1px solid #f4d78f;border-radius:14px;padding:14px 18px;background:linear-gradient(135deg,#f6df9e,#b88b43);color:#17120a;font-weight:900;font-size:16px;box-shadow:0 8px 22px #0006}.start:disabled{opacity:.55}.status{min-height:25px;text-align:center;color:#ffe7a3;font-size:13px;margin:10px 0}.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:14px 0}.card{position:relative;overflow:hidden;border:1px solid #a8874e;border-radius:17px;background:linear-gradient(145deg,#182943,#0a1220);padding:9px;min-height:150px;box-shadow:0 12px 24px #0006}.card .under{height:132px;border-radius:11px;background:radial-gradient(circle at 50% 30%,#243c5d,#101a2b 75%);display:flex;align-items:center;justify-content:center;flex-direction:column;gap:8px;color:#ffe7a3;text-align:center}.under .symbol{font-size:31px}.under .prize{font-size:17px;font-weight:900;color:#fff}.under .hint{font-size:11px;color:#c0cad8}.scratch{position:absolute;inset:9px;width:calc(100% - 18px);height:132px;border-radius:11px;touch-action:none;cursor:crosshair;transition:opacity .45s ease}.card.revealed .scratch{opacity:0;pointer-events:none}.card.disabled{opacity:.42;filter:grayscale(.4)}.card.selected{border-color:#ffe7a3;box-shadow:0 0 0 2px #d8b66b55,0 12px 24px #0008}.cardno{text-align:center;color:#aebbd0;font-size:11px;margin-top:7px}.foot{text-align:center;color:#78879c;font-size:11px;line-height:1.8;margin-top:17px}.back{display:block;margin:12px auto;border:1px solid #8e713d;background:#111e33;color:#ffe7a3;border-radius:12px;padding:11px 20px;font-weight:800}.win{color:#ffe7a3!important}.lose{color:#b9c5d5!important}@media(max-width:350px){.grid{gap:7px}.card{padding:6px}.scratch{inset:6px;width:calc(100% - 12px)}}
</style></head><body><main class="wrap"><div class="brand">✦ SYRIA CASH ✦</div><h1>🎟️ اكشط واربح</h1><p class="sub">اختر بطاقة واحدة واكشط طبقتها الفضية لتكشف ما تخبئه لك.</p><div class="top"><div class="pill"><small>رصيد نقاطك</small><span id="balance">—</span></div><div class="pill"><small>تكلفة المحاولة</small><span id="cost">—</span></div></div><div class="notice">تحتوي كل جولة على 6 بطاقات. اختر بطاقة واحدة فقط في كل محاولة. لا توجد محاولات مجانية.</div><div class="actions"><button id="start" class="start">ابدأ المحاولة</button></div><div id="status" class="status">جارٍ تحميل اللعبة…</div><section id="grid" class="grid" hidden></section><button class="back" onclick="location.href='/games'+location.hash">العودة إلى مركز الألعاب</button><div class="foot">تُحدد نتيجة البطاقة على الخادم قبل كشفها، وتُضاف النقاط بعد تأكيد النتيجة.</div></main><script>
const tg=window.Telegram&&Telegram.WebApp;try{tg?.ready();tg?.expand();}catch(e){}
const initData=tg?.initData||"";const el=id=>document.getElementById(id);let state=null,roundId=null,busy=false,finished=false;
async function api(path,body){const r=await fetch(path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(Object.assign({initData},body||{}))});const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||"تعذر تنفيذ الطلب");return d;}
function say(t){el("status").textContent=t;}
function setBalance(v){el("balance").textContent=Number(v||0).toLocaleString("en-US")+" نقطة";}
function drawCover(canvas){const w=560,h=320;canvas.width=w;canvas.height=h;const c=canvas.getContext("2d");const g=c.createLinearGradient(0,0,w,h);g.addColorStop(0,"#eef0f2");g.addColorStop(.22,"#8d969f");g.addColorStop(.45,"#d7dce0");g.addColorStop(.7,"#777f88");g.addColorStop(1,"#e8ebee");c.fillStyle=g;c.fillRect(0,0,w,h);for(let i=0;i<85;i++){c.strokeStyle=i%2?"#ffffff35":"#27313b22";c.lineWidth=2;c.beginPath();c.moveTo(Math.random()*w,Math.random()*h);c.lineTo(Math.random()*w,Math.random()*h);c.stroke();}c.fillStyle="#273447";c.font="900 43px Arial";c.textAlign="center";c.textBaseline="middle";c.fillText("اكشط هنا",w/2,h/2);c.font="700 22px Arial";c.fillText("SYRIA CASH",w/2,h/2+55);}
function clearRatio(c){const w=c.canvas.width,h=c.canvas.height,d=c.getImageData(0,0,w,h).data;let empty=0,total=0;for(let y=0;y<h;y+=12){for(let x=0;x<w;x+=12){const a=d[(y*w+x)*4+3];if(a<90)empty++;total++;}}return empty/total;}
function makeCards(){el("grid").innerHTML="";el("grid").hidden=false;finished=false;busy=false;for(let i=0;i<6;i++){const card=document.createElement("article");card.className="card";card.id="card-"+i;card.innerHTML='<div class="under"><div class="symbol">🎁</div><div class="prize">؟ ؟ ؟</div><div class="hint">تم إخفاء النتيجة</div></div><canvas class="scratch" aria-label="اكشط البطاقة '+(i+1)+'"></canvas><div class="cardno">البطاقة '+(i+1)+'</div>';el("grid").appendChild(card);const canvas=card.querySelector("canvas");drawCover(canvas);let drawing=false,last=null,moves=0;const point=e=>{const r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left)*canvas.width/r.width,y:(e.clientY-r.top)*canvas.height/r.height};};canvas.addEventListener("pointerdown",e=>{if(busy||finished||!roundId)return;drawing=true;last=point(e);canvas.setPointerCapture(e.pointerId);const c=canvas.getContext("2d");c.globalCompositeOperation="destination-out";c.lineWidth=48;c.lineCap="round";c.beginPath();c.arc(last.x,last.y,24,0,Math.PI*2);c.fill();});canvas.addEventListener("pointermove",e=>{if(!drawing||busy||finished)return;const p=point(e),c=canvas.getContext("2d");c.globalCompositeOperation="destination-out";c.lineWidth=54;c.lineCap="round";c.lineJoin="round";c.beginPath();c.moveTo(last.x,last.y);c.lineTo(p.x,p.y);c.stroke();last=p;moves++;if(moves%7===0&&clearRatio(c)>.43){drawing=false;reveal(i,card);}});const stop=()=>{drawing=false;};canvas.addEventListener("pointerup",stop);canvas.addEventListener("pointercancel",stop);}}
async function load(){makeCards();if(!initData){say("افتح اللعبة من داخل بوت Telegram.");el("start").disabled=true;return;}try{state=await api("/scratch/state",{});setBalance(state.balance);el("cost").textContent=Number(state.cost).toLocaleString("en-US")+" نقطة";el("start").textContent="ابدأ المحاولة — "+Number(state.cost).toLocaleString("en-US")+" نقطة";el("start").disabled=false;if(state.activeRoundId){roundId=state.activeRoundId;el("start").textContent="المحاولة الحالية قيد التنفيذ";el("start").disabled=true;say("اختر بطاقة واحدة واكشطها حتى تظهر النتيجة.");}else{say("اضغط لبدء محاولة جديدة، ثم اختر بطاقة من البطاقات الست.");}}catch(e){say(e.message);el("start").disabled=true;}}
async function start(){if(busy||roundId)return;busy=true;el("start").disabled=true;try{const d=await api("/scratch/start",{requestKey:crypto.randomUUID()});roundId=d.roundId;setBalance(d.balance);makeCards();el("start").textContent="المحاولة الحالية قيد التنفيذ";say("تم خصم تكلفة المحاولة. اختر بطاقة واحدة واكشطها.");}catch(e){say(e.message);if(e&&e.balance!==undefined)setBalance(e.balance);el("start").disabled=false;}finally{busy=false;}}
async function reveal(index,card){if(busy||finished)return;busy=true;for(let i=0;i<6;i++){const x=el("card-"+i);if(i!==index)x.classList.add("disabled");else x.classList.add("selected");}say("جارٍ كشف البطاقة وتأكيد النتيجة…");try{const d=await api("/scratch/reveal",{roundId,cardIndex:index});finished=true;setBalance(d.balance);const under=card.querySelector(".under");const won=String(d.prizeLabel||"حظ أوفر")!=="حظ أوفر";under.innerHTML='<div class="symbol">'+(won?"🏆":"🍀")+'</div><div class="prize '+(won?"win":"lose")+'">'+(won?(Number(d.pointsAwarded)>0?"+"+Number(d.pointsAwarded).toLocaleString("en-US")+" نقطة":escapeHtml(d.prizeLabel)):"حظ أوفر")+'</div><div class="hint">'+(won?(Number(d.pointsAwarded)>0?"مبروك! تمت إضافة الجائزة إلى رصيدك":"مبروك! لقد ربحت جائزة"):"حظ أوفر في المرة القادمة")+'</div>';card.classList.add("revealed");for(let i=0;i<6;i++){const x=el("card-"+i);if(i!==index){x.querySelector(".scratch").style.display="none";}}say(won?(Number(d.pointsAwarded)>0?"🎉 مبروك! ربحت "+Number(d.pointsAwarded).toLocaleString("en-US")+" نقطة.":"🎉 مبروك! ربحت "+String(d.prizeLabel)):"🍀 حظ أوفر! حاول مرة أخرى.");roundId=null;el("start").disabled=false;el("start").textContent="محاولة جديدة — "+Number(state.cost).toLocaleString("en-US")+" نقطة";}catch(e){say(e.message);busy=false;return;}finally{busy=false;}}
function escapeHtml(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
el("start").addEventListener("click",start);load();
</script></body></html>`;
}
function scratchHtml() {
  return new Response(scratchPageHtml(),{headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff","x-frame-options":"DENY","referrer-policy":"no-referrer","permissions-policy":"camera=(), microphone=(), geolocation=()","content-security-policy":"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' 'unsafe-inline' https://telegram.org; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: https:; connect-src 'self'; upgrade-insecure-requests"}});
}
function scratchAdminPage(adminPath) {
  const base=JSON.stringify(adminPath);
  const baseAttr=String(adminPath).replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  return String.raw`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>إدارة اكشط واربح - Syria Cash</title><style>
*{box-sizing:border-box}body{margin:0;background:#0b1220;color:#eef3fb;font:16px Arial;line-height:1.8}header{padding:18px;background:#121e32;border-bottom:1px solid #263650}main{max-width:920px;margin:18px auto;padding:12px}.card{background:#142239;border:1px solid #293d5b;border-radius:16px;padding:16px;margin:12px 0}input{font:inherit;border-radius:9px;padding:10px;border:1px solid #385071;background:#0b1729;color:#fff;width:100%;margin:5px 0}button{font:inherit;border:0;border-radius:9px;padding:10px 14px;background:#2878ef;color:white;margin:4px;cursor:pointer}.danger{background:#b23b42}.secondary{background:#33445e}.success{background:#278442}.grid{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}.item{padding:10px;background:#0d1a2d;border:1px solid #293d5b;border-radius:10px;margin:8px 0}.muted{color:#9cb0cf;font-size:14px}a{color:#9fcaff}@media(max-width:600px){.grid{grid-template-columns:1fr}}
</style></head><body><header><b>🎟️ Syria Cash — إدارة اكشط واربح</b></header><main><div class="card" id="login"><h3>تسجيل دخول الإدارة</h3><input id="key" type="password" placeholder="مفتاح الإدارة"><button onclick="login()">دخول</button><a href="__ADMIN_BASE__" style="margin-right:12px">لوحة الإدارة الرئيسية</a></div><div id="panel" style="display:none">
<div class="card"><h3>إعدادات اللعبة</h3><div class="grid"><label><input type="checkbox" id="enabled" style="width:auto"> تفعيل اللعبة وإظهارها للمستخدمين</label><label>تكلفة المحاولة بالنقاط (لا تقبل الصفر)<input id="cost" type="number" min="1" step="1"></label></div><button onclick="saveConfig()" class="success">حفظ الإعدادات</button><p class="muted">لا توجد محاولات مجانية. كل جولة تكلف النقاط المحددة، وتمنح المستخدم اختيار بطاقة واحدة من ست بطاقات.</p></div>
<div class="card"><h3 id="formtitle">إضافة جائزة</h3><input id="pid" type="hidden"><input id="label" maxlength="80" placeholder="اسم الجائزة"><div class="grid"><input id="points" type="number" min="0" placeholder="عدد النقاط"><input id="prob" type="number" min="0" max="100" step="0.01" placeholder="احتمال ظهور الجائزة %"></div><label><input id="active" type="checkbox" checked style="width:auto"> جائزة فعالة</label><button onclick="savePrize()">حفظ الجائزة</button><button class="secondary" onclick="resetForm()">تفريغ الحقول</button><p class="muted">مجموع احتمالات الجوائز الفعالة لا يتجاوز 100%. النسبة المتبقية تُخصص تلقائياً لـ«حظ أوفر».</p><div id="prizes"></div></div>
<div class="card"><h3>آخر المحاولات</h3><div id="rounds"></div><b id="total"></b></div></div><div id="msg" class="muted"></div></main><script>
const BASE=__BASE__;let K="";const el=id=>document.getElementById(id),say=t=>el("msg").textContent=t;
async function api(path,body){const r=await fetch(BASE+path,{method:body?"POST":"GET",headers:Object.assign({"x-admin-key":K},body?{"content-type":"application/json"}:{}),body:body?JSON.stringify(body):undefined});const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||"فشل الطلب");return d;}
async function login(){K=el("key").value.trim();try{await load();el("login").style.display="none";el("panel").style.display="block";say("تم تسجيل الدخول");}catch(e){K="";say(e.message);}}
async function load(){const d=await api("/scratch/data");el("enabled").checked=d.enabled;el("cost").value=d.cost;el("total").textContent="إجمالي المحاولات: "+d.total+" — مجموع نسب الجوائز الفعالة: "+d.probability_total+"%";el("prizes").innerHTML=d.prizes.map(p=>'<div class="item"><b>'+esc(p.label)+'</b> — '+p.points+' نقطة — '+p.probability+'% — '+(p.active?"فعالة":"معطلة")+'<br><button onclick="editPrize('+p.id+')">تعديل</button><button class="danger" onclick="deletePrize('+p.id+')">حذف</button></div>').join("")||"لا توجد جوائز بعد";el("rounds").innerHTML=d.rounds.map(x=>'<div class="item">#'+x.id+' — '+esc(x.telegram_id)+' — '+esc(x.prize_label||"لم تُكشف بعد")+' — '+Number(x.points_awarded||0)+' نقطة — '+(x.status==="revealed"?"مكتملة":"بانتظار الاختيار")+'<br><span class="muted">'+esc(x.created_at)+'</span></div>').join("")||"لا توجد محاولات";}
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
async function saveConfig(){try{await api("/scratch/config",{enabled:el("enabled").checked,cost:Number(el("cost").value)});await load();say("تم حفظ الإعدادات");}catch(e){say(e.message);}}
async function savePrize(){try{const b={id:Number(el("pid").value||0),label:el("label").value.trim(),points:Number(el("points").value),probability:Number(el("prob").value),active:el("active").checked};await api("/scratch/prize",b);resetForm();await load();say("تم حفظ الجائزة");}catch(e){say(e.message);}}
function editPrize(id){api("/scratch/data").then(d=>{const p=d.prizes.find(x=>x.id===id);if(!p)return;el("pid").value=p.id;el("label").value=p.label;el("points").value=p.points;el("prob").value=p.probability;el("active").checked=!!p.active;el("formtitle").textContent="تعديل الجائزة #"+id;window.scrollTo({top:0,behavior:"smooth"});}).catch(e=>say(e.message));}
async function deletePrize(id){if(!confirm("حذف الجائزة؟"))return;try{await api("/scratch/prize/delete",{id});await load();say("تم حذف الجائزة");}catch(e){say(e.message);}}
function resetForm(){el("pid").value="";el("label").value="";el("points").value="";el("prob").value="";el("active").checked=true;el("formtitle").textContent="إضافة جائزة";}
</script></body></html>`.replace("__ADMIN_BASE__",baseAttr).replace("__BASE__",base);
}


function wheelAdminPage(adminPath) {
const base=JSON.stringify(adminPath);
const baseAttr=String(adminPath).replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>إدارة عجلة الحظ - Syria Cash</title><style>
*{box-sizing:border-box}body{margin:0;background:#0b1220;color:#eef3fb;font:16px Arial;line-height:1.8}header{padding:18px;background:#121e32;border-bottom:1px solid #263650}main{max-width:900px;margin:18px auto;padding:12px}.card{background:#142239;border:1px solid #293d5b;border-radius:16px;padding:16px;margin:12px 0}input{font:inherit;border-radius:9px;padding:10px;border:1px solid #385071;background:#0b1729;color:#fff;width:100%;margin:5px 0}button{font:inherit;border:0;border-radius:9px;padding:10px 14px;background:#2878ef;color:white;margin:4px;cursor:pointer}.danger{background:#b23b42}.secondary{background:#33445e}.success{background:#278442}.grid{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}.item{padding:10px;background:#0d1a2d;border:1px solid #293d5b;border-radius:10px;margin:8px 0}.muted{color:#9cb0cf;font-size:14px}@media(max-width:600px){.grid{grid-template-columns:1fr}}</style></head><body><header><b>🎡 Syria Cash — إدارة عجلة الحظ</b></header><main><div class="card" id="login"><h3>تسجيل دخول الإدارة</h3><input id="key" type="password" placeholder="مفتاح الإدارة"><button onclick="login()">دخول</button><a href="${baseAttr}" style="color:#9fcaff;margin-right:12px">لوحة الإدارة الرئيسية</a></div><div id="panel" style="display:none">
<div class="card"><h3>الإعدادات العامة</h3><div class="grid"><label><input type="checkbox" id="enabled" style="width:auto"> تفعيل العجلة (إظهارها للمستخدم)</label><label><input type="checkbox" id="free" style="width:auto"> محاولة مجانية يومياً</label></div><label>تكلفة المحاولة الإضافية بالنقاط</label><input id="cost" type="number" min="0" step="1"><button onclick="saveConfig()" class="success">حفظ الإعدادات</button></div>
<div class="card"><h3 id="formtitle">إضافة جائزة</h3><input id="pid" type="hidden"><input id="label" maxlength="80" placeholder="اسم الجائزة"><div class="grid"><input id="points" type="number" min="0" placeholder="عدد النقاط"><input id="prob" type="number" min="0" max="100" step="0.01" placeholder="نسبة الفوز %"></div><label><input id="active" type="checkbox" checked style="width:auto"> جائزة فعالة</label><button onclick="savePrize()">حفظ الجائزة</button><button class="secondary" onclick="resetForm()">تفريغ الحقول</button><p class="muted">مجموع نسب الجوائز الفعالة يجب ألا يتجاوز 100%. النسبة المتبقية تعني «حظ أوفر».</p><div id="prizes"></div></div>
<div class="card"><h3>آخر المحاولات</h3><div id="spins"></div></div><div class="card"><b id="total"></b></div></div><div id="msg" class="muted"></div></main><script>
const BASE=${base};let K="";const el=id=>document.getElementById(id),say=t=>el("msg").textContent=t;
async function api(path,body){const r=await fetch(BASE+path,{method:body?"POST":"GET",headers:{"x-admin-key":K,...(body?{"content-type":"application/json"}:{})},body:body?JSON.stringify(body):undefined});const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||"فشل الطلب");return d;}
async function login(){K=el("key").value.trim();try{await load();el("login").style.display="none";el("panel").style.display="block";say("تم تسجيل الدخول");}catch(e){K="";say(e.message);}}
async function load(){const d=await api("/wheel/data");el("enabled").checked=d.enabled;el("free").checked=d.free_enabled;el("cost").value=d.extra_cost;el("total").textContent="إجمالي المحاولات المسجلة: "+d.total;el("prizes").innerHTML=d.prizes.map(p=>'<div class="item"><b>'+esc(p.label)+'</b> — '+p.points+' نقطة — '+p.probability+'% — '+(p.active?"فعالة":"معطلة")+'<br><button onclick="editPrize('+p.id+')">تعديل</button><button class="danger" onclick="deletePrize('+p.id+')">حذف</button></div>').join("")||"لا توجد جوائز بعد";el("spins").innerHTML=d.spins.map(x=>'<div class="item">#'+x.id+' — '+esc(x.telegram_id)+' — '+esc(x.prize_label)+' — '+x.points_awarded+' نقطة — '+(x.spin_type==="free"?"مجانية":"مدفوعة")+'<br><span class="muted">'+esc(x.created_at)+'</span></div>').join("")||"لا توجد محاولات";}
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
async function saveConfig(){try{await api("/wheel/config",{enabled:el("enabled").checked,free_enabled:el("free").checked,extra_cost:Number(el("cost").value)});await load();say("تم حفظ إعدادات العجلة");}catch(e){say(e.message);}}
async function savePrize(){try{const b={id:Number(el("pid").value||0),label:el("label").value.trim(),points:Number(el("points").value),probability:Number(el("prob").value),active:el("active").checked};await api("/wheel/prize",b);resetForm();await load();say("تم حفظ الجائزة");}catch(e){say(e.message);}}
function editPrize(id){api("/wheel/data").then(d=>{const p=d.prizes.find(x=>x.id===id);if(!p)return;el("pid").value=p.id;el("label").value=p.label;el("points").value=p.points;el("prob").value=p.probability;el("active").checked=!!p.active;el("formtitle").textContent="تعديل الجائزة #"+id;window.scrollTo({top:0,behavior:"smooth"});}).catch(e=>say(e.message));}
async function deletePrize(id){if(!confirm("حذف الجائزة؟"))return;try{await api("/wheel/prize/delete",{id});await load();say("تم حذف الجائزة");}catch(e){say(e.message);}}
function resetForm(){el("pid").value="";el("label").value="";el("points").value="";el("prob").value="";el("active").checked=true;el("formtitle").textContent="إضافة جائزة";}
</script></body></html>`;
}

async function adminIpFingerprint(request) {
  const ip = String(request.headers.get("CF-Connecting-IP") || "unknown").trim();
  const bytes = new TextEncoder().encode(ip || "unknown");
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, "0")).join("");
}

async function checkAdminAuthLimit(env, request) {
  const fingerprint = await adminIpFingerprint(request);
  const row = await database(env).prepare("SELECT window_start, attempts FROM admin_auth_limits WHERE ip_hash=?").bind(fingerprint).first();
  if (!row) return { allowed: true, fingerprint };
  const started = Date.parse(row.window_start || "");
  if (!Number.isFinite(started) || Date.now() - started >= 15 * 60 * 1000) {
    return { allowed: true, fingerprint };
  }
  return { allowed: Number(row.attempts || 0) < 8, fingerprint, retryAfter: Math.max(1, Math.ceil((15 * 60 * 1000 - (Date.now() - started)) / 1000)) };
}

async function recordAdminAuthFailure(env, fingerprint) {
  const stamp = now();
  const cutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  await database(env).prepare(`
    INSERT INTO admin_auth_limits(ip_hash,window_start,attempts,updated_at)
    VALUES(?,?,1,?)
    ON CONFLICT(ip_hash) DO UPDATE SET
      attempts=CASE WHEN admin_auth_limits.window_start<=? THEN 1 ELSE admin_auth_limits.attempts+1 END,
      window_start=CASE WHEN admin_auth_limits.window_start<=? THEN excluded.window_start ELSE admin_auth_limits.window_start END,
      updated_at=excluded.updated_at
  `).bind(fingerprint, stamp, stamp, cutoff, cutoff).run();
}

async function clearAdminAuthFailures(env, fingerprint) {
  await database(env).prepare("DELETE FROM admin_auth_limits WHERE ip_hash=?").bind(fingerprint).run();
}

async function handleAdmin(env, request) {
  const adminPath = getAdminPath(env);
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";

  if (request.method === "GET" && path === adminPath) {
    return html(adminPage(adminPath));
  }

  if (request.method === "GET" && path === adminPath + "/wheel") return html(wheelAdminPage(adminPath));
  if (request.method === "GET" && path === adminPath + "/scratch") return html(scratchAdminPage(adminPath));
  if (request.method === "GET" && path === adminPath + "/golden-tree") return html(goldenTreeAdminPage(adminPath));

  if (!path.startsWith(adminPath + "/")) {
    return json({ ok: false, error: "Not found" }, 404);
  }

  const authLimit = await checkAdminAuthLimit(env, request);
  if (!authLimit.allowed) {
    return new Response(JSON.stringify({ ok: false, error: "تم إيقاف محاولات الدخول مؤقتاً. حاول بعد انتهاء المهلة." }), {
      status: 429,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "retry-after": String(authLimit.retryAfter || 900), "x-content-type-options": "nosniff" }
    });
  }
  const key = String(request.headers.get("x-admin-key") || "");
  const expectedKey = String(env.ADMIN_KEY || "");
  if (!expectedKey || !timingSafeEqualStr(key, expectedKey)) {
    await recordAdminAuthFailure(env, authLimit.fingerprint);
    return json({ ok: false, error: "Unauthorized" }, 401);
  }
  await clearAdminAuthFailures(env, authLimit.fingerprint);

  const sub = path.slice(adminPath.length);
  let b = {};
  if (request.method === "POST") {
    const parsedBody = await readJsonBodyLimited(request, MAX_ADMIN_BODY_BYTES);
    if (!parsedBody.ok) {
      return json({ ok: false, error: parsedBody.error }, parsedBody.status);
    }
    b = parsedBody.value;
  }

  if (request.method === "GET" && sub === "/scratch/data") {
    const prizes=await database(env).prepare("SELECT id,label,points,probability,active,sort_order FROM scratch_prizes ORDER BY sort_order,id").all();
    const rounds=await database(env).prepare("SELECT id,telegram_id,status,prize_label,points_awarded,created_at FROM scratch_rounds ORDER BY id DESC LIMIT 50").all();
    const total=await database(env).prepare("SELECT COUNT(*) n FROM scratch_rounds").first();
    const probabilityTotal=(prizes.results||[]).filter(p=>Number(p.active)===1).reduce((n,p)=>n+Number(p.probability||0),0);
    return json({ok:true,enabled:(await setting(env,"scratch_enabled","0"))==="1",cost:Number(await setting(env,"scratch_cost","10")),prizes:prizes.results||[],rounds:rounds.results||[],total:Number(total?.n||0),probability_total:Math.round(probabilityTotal*100)/100});
  }
  if (request.method === "POST" && sub === "/scratch/config") {
    const cost=Number(b.cost),enabled=b.enabled===true;
    if(!Number.isSafeInteger(cost)||cost<1||cost>1000000000)return json({ok:false,error:"تكلفة المحاولة يجب أن تكون عدداً صحيحاً أكبر من صفر."},400);
    await putSetting(env,"scratch_enabled",enabled?"1":"0");
    await putSetting(env,"scratch_cost",String(cost));
    await log(env,"scratch_config",JSON.stringify({enabled,cost}));
    return json({ok:true});
  }
  if (request.method === "POST" && sub === "/scratch/prize") {
    const id=Number(b.id||0),label=String(b.label||"").trim(),points=Number(b.points),probability=Number(b.probability),active=b.active!==false;
    const units=Math.round(probability*100);
    if(!label||label.length>80||!Number.isSafeInteger(points)||points<0||points>1000000000||!Number.isFinite(probability)||probability<0||probability>100||Math.abs(probability*100-units)>1e-7)return json({ok:false,error:"تحقق من اسم الجائزة والنقاط والنسبة (حتى منزلتين عشريتين)."},400);
    const current=await database(env).prepare("SELECT probability FROM scratch_prizes WHERE active=1 AND id<>?").bind(id).all();
    const currentUnits=(current.results||[]).reduce((sum,p)=>sum+Math.round(Number(p.probability)*100),0);
    if(currentUnits+(active?units:0)>10000)return json({ok:false,error:"مجموع احتمالات الجوائز الفعالة لا يجوز أن يتجاوز 100%."},400);
    if(id>0) await database(env).prepare("UPDATE scratch_prizes SET label=?,points=?,probability=?,active=?,updated_at=? WHERE id=?").bind(label,points,probability,active?1:0,now(),id).run();
    else await database(env).prepare("INSERT INTO scratch_prizes(label,points,probability,active,sort_order,updated_at) VALUES(?,?,?,?,(SELECT COALESCE(MAX(sort_order),0)+1 FROM scratch_prizes),?)").bind(label,points,probability,active?1:0,now()).run();
    await log(env,"scratch_prize_save",JSON.stringify({id,label,points,probability,active}));
    return json({ok:true});
  }
  if (request.method === "POST" && sub === "/scratch/prize/delete") {
    const id=Number(b.id);
    if(!Number.isSafeInteger(id)||id<1)return json({ok:false,error:"معرف الجائزة غير صالح."},400);
    await database(env).prepare("DELETE FROM scratch_prizes WHERE id=?").bind(id).run();
    await log(env,"scratch_prize_delete","id="+id);
    return json({ok:true});
  }

  if (request.method === "GET" && sub === "/wheel/data") {
    const prizes=await database(env).prepare("SELECT id,label,points,probability,active,sort_order FROM wheel_prizes ORDER BY sort_order,id").all();
    const spins=await database(env).prepare("SELECT id,telegram_id,prize_label,points_awarded,spin_type,created_at FROM wheel_spins ORDER BY id DESC LIMIT 50").all();
    const total=await database(env).prepare("SELECT COUNT(*) n FROM wheel_spins").first();
    return json({ok:true,enabled:(await setting(env,"wheel_enabled","0"))==="1",free_enabled:(await setting(env,"wheel_daily_free_enabled","1"))==="1",extra_cost:Number(await setting(env,"wheel_extra_spin_cost","10")),prizes:prizes.results||[],spins:spins.results||[],total:Number(total?.n||0)});
  }
  if (request.method === "POST" && sub === "/wheel/config") {
    const cost=Number(b.extra_cost), enabled=b.enabled===true, free=b.free_enabled!==false;
    if(!Number.isSafeInteger(cost)||cost<0||cost>1000000000)return json({ok:false,error:"تكلفة المحاولة غير صالحة."},400);
    await putSetting(env,"wheel_enabled",enabled?"1":"0");
    await putSetting(env,"wheel_daily_free_enabled",free?"1":"0");
    await putSetting(env,"wheel_extra_spin_cost",String(cost));
    await log(env,"wheel_config",JSON.stringify({enabled,free,cost}));
    return json({ok:true});
  }
  if (request.method === "POST" && sub === "/wheel/prize") {
    const id=Number(b.id||0),label=String(b.label||"").trim(),points=Number(b.points),probability=Number(b.probability),active=b.active!==false;
    const probabilityUnits=Math.round(probability*100);
    if(!label||label.length>80||!Number.isSafeInteger(points)||points<0||points>1000000000||!Number.isFinite(probability)||probability<0||probability>100||Math.abs(probability*100-probabilityUnits)>1e-7)return json({ok:false,error:"تحقق من اسم الجائزة والنقاط والنسبة (حتى منزلتين عشريتين)."},400);
    const current=await database(env).prepare("SELECT probability FROM wheel_prizes WHERE active=1 AND id<>?").bind(id).all();
    const currentUnits=(current.results||[]).reduce((sum,p)=>sum+Math.round(Number(p.probability)*100),0);
    if(currentUnits+(active?probabilityUnits:0)>10000)return json({ok:false,error:"مجموع نسب الجوائز الفعالة لا يجوز أن يتجاوز 100%."},400);
    if(id>0) await database(env).prepare("UPDATE wheel_prizes SET label=?,points=?,probability=?,active=?,updated_at=? WHERE id=?").bind(label,points,probability,active?1:0,now(),id).run();
    else await database(env).prepare("INSERT INTO wheel_prizes(label,points,probability,active,sort_order,updated_at) VALUES(?,?,?,?,(SELECT COALESCE(MAX(sort_order),0)+1 FROM wheel_prizes),?)").bind(label,points,probability,active?1:0,now()).run();
    await log(env,"wheel_prize_save",JSON.stringify({id,label,points,probability,active}));
    return json({ok:true});
  }
  if (request.method === "POST" && sub === "/wheel/prize/delete") {
    const id=Number(b.id);
    if(!Number.isSafeInteger(id)||id<1)return json({ok:false,error:"معرف الجائزة غير صالح."},400);
    await database(env).prepare("DELETE FROM wheel_prizes WHERE id=?").bind(id).run();
    await log(env,"wheel_prize_delete","id="+id);
    return json({ok:true});
  }


  if (request.method === "GET" && sub === "/golden-tree/data") {
    const c=await gtConfig(env);
    const [recent,total,staked,paid]=await Promise.all([
      database(env).prepare("SELECT id,telegram_id,bet_points,win_points,created_at FROM golden_tree_spins ORDER BY id DESC LIMIT 40").all(),
      database(env).prepare("SELECT COUNT(*) n FROM golden_tree_spins").first(),
      database(env).prepare("SELECT (SELECT COALESCE(SUM(cost_points),0) FROM golden_tree_spins)+(SELECT COALESCE(SUM(purchase_cost),0) FROM golden_tree_bonus_sessions) n").first(),
      database(env).prepare("SELECT COALESCE(SUM(win_points),0) n FROM golden_tree_spins").first()
    ]);
    return json({ok:true,...c,recent:recent.results||[],total:Number(total?.n||0),staked:Number(staked?.n||0),paid:Number(paid?.n||0)});
  }
  if (request.method === "POST" && sub === "/golden-tree/config") {
    const bets=Array.isArray(b.bets)?b.bets.map(Number):[],cost=Number(b.bonusCost),spins=Number(b.bonusSpins),wild=Number(b.wildWeight),scatter=Number(b.scatterWeight),packages=Array.isArray(b.bonusPackages)?b.bonusPackages:[];
    const ids=["wild1","wild2","wild3","mystery"];
    if(packages.length!==4||ids.some(id=>{const x=packages.find(p=>p&&p.id===id);return !x||!Number.isSafeInteger(Number(x.cost))||Number(x.cost)<1||Number(x.cost)>1000000000||!Number.isSafeInteger(Number(x.spins))||Number(x.spins)<1||Number(x.spins)>50;})||!bets.length||bets.length>8||bets.some(x=>!Number.isSafeInteger(x)||x<1||x>100000000)||new Set(bets).size!==bets.length||!Number.isSafeInteger(cost)||cost<1||cost>1000000000||!Number.isSafeInteger(spins)||spins<1||spins>20||!Number.isSafeInteger(wild)||wild<1||wild>20||!Number.isSafeInteger(scatter)||scatter<1||scatter>20)return json({ok:false,error:"تحقق من قيم الرهان والعلاوة وأوزان الرموز."},400);
    await putSetting(env,"golden_tree_enabled",b.enabled===true?"1":"0");
    await putSetting(env,"golden_tree_bets",JSON.stringify(bets));
    await putSetting(env,"golden_tree_bonus_cost",String(cost));
    await putSetting(env,"golden_tree_bonus_spins",String(spins));
    await putSetting(env,"golden_tree_bonus_packages",JSON.stringify(packages.map(x=>({id:x.id,cost:Number(x.cost),spins:Number(x.spins)}))));
    await putSetting(env,"golden_tree_wild_weight",String(wild));
    await putSetting(env,"golden_tree_scatter_weight",String(scatter));
    await log(env,"golden_tree_config",JSON.stringify({enabled:b.enabled===true,bets,cost,spins,packages,wild,scatter}));
    return json({ok:true});
  }

  if (request.method === "GET" && sub === "/data") {
    await recoverStaleAdApprovals(env);
    await expireSponsoredAdIfNeeded(env);

    const since1d = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const users = await database(env).prepare("SELECT COUNT(*) n FROM users").first();
    const bannedUsers = await database(env).prepare("SELECT COUNT(*) n FROM users WHERE is_banned=1").first();
    const active24h = await database(env).prepare("SELECT COUNT(*) n FROM users WHERE is_banned=0 AND last_seen>=?").bind(since1d).first();
    const alerts = await database(env).prepare("SELECT COUNT(*) n FROM price_alerts WHERE active=1").first();
    const supportCount = await database(env).prepare("SELECT COUNT(*) n FROM support_messages WHERE status='new'").first();
    const pendingAds = await database(env).prepare("SELECT COUNT(*) n FROM ad_requests WHERE status='pending'").first();
    const pendingSham = await database(env).prepare("SELECT COUNT(*) n FROM sham_exchanges WHERE status='pending'").first();
    const activeBroadcastJobs = await database(env).prepare("SELECT COUNT(*) n FROM broadcast_jobs WHERE status IN ('queued','running')").first();
    const uncertainDeliveries = await database(env).prepare("SELECT COUNT(*) n FROM broadcast_deliveries WHERE status='uncertain'").first();
    const adStats = await getAdRevenueAndStats(env);

    const support = await database(env).prepare("SELECT * FROM support_messages WHERE status='new' ORDER BY id DESC LIMIT 20").all();
    const logs = await database(env).prepare("SELECT * FROM admin_logs ORDER BY id DESC LIMIT 30").all();
    const adPlans = await database(env).prepare("SELECT * FROM ad_plans WHERE active=1 ORDER BY duration_hours ASC, id ASC").all();
    const adRequests = await database(env).prepare("SELECT * FROM ad_requests WHERE status='pending' ORDER BY id DESC LIMIT 20").all();
    const allAds = await database(env).prepare("SELECT * FROM ad_requests ORDER BY id DESC LIMIT 25").all();
    const myBots = await database(env).prepare("SELECT * FROM my_bots WHERE active=1 ORDER BY id DESC").all();
    const shamExchanges = await database(env).prepare("SELECT * FROM sham_exchanges WHERE status='pending' ORDER BY id DESC LIMIT 20").all();
    const recentUsers = await database(env).prepare("SELECT telegram_id, username, first_name, is_banned, ban_reason, last_seen FROM users ORDER BY last_seen DESC LIMIT 25").all();

    const formattedLogs = (logs.results || []).map(x => ({
      ...x,
      created_at_syria: fmtSyriaTime(x.created_at)
    }));

    const revSummary = adStats.revenueByUnit.size
      ? [...adStats.revenueByUnit.entries()].map(([u, v]) => `${fmt(v)} ${u}`).join(" | ")
      : "لا توجد إيرادات بعد";

    return json({
      ok: true,
      stats: {
        users: users?.n || 0,
        banned_users: bannedUsers?.n || 0,
        active24h: active24h?.n || 0,
        alerts: alerts?.n || 0,
        support: supportCount?.n || 0,
        pending_ads: pendingAds?.n || 0,
        pending_sham: pendingSham?.n || 0,
        active_broadcast_jobs: activeBroadcastJobs?.n || 0,
        uncertain_deliveries: uncertainDeliveries?.n || 0,
        total_ads: adStats.totalCount,
        active_ads: adStats.activeCount,
        expired_ads: adStats.expiredCount,
        mode: await setting(env, "price_mode", "auto"),
        maintenance: await setting(env, "maintenance_mode", "0") === "1",
        show_menu: await setting(env, "show_menu", "1") === "1",
        ad_enabled: await setting(env, "ad_enabled", "0") === "1",
        force_sub_enabled: await setting(env, "force_sub_enabled", "0") === "1",
        fluct_alert_enabled: await setting(env, "fluct_alert_enabled", "1") === "1"
      },
      ad_revenue_summary: revSummary,
      contact: await setting(env, "contact_text", ""),
      bot_dev_contact: await setting(env, "bot_dev_contact", ""),
      support_bot_text: await setting(env, "support_bot_text", ""),
      sham_cash_link: await setting(env, "sham_cash_link", ""),
      sham_fee_per_100_usd: await setting(env, "sham_fee_per_100_usd", "1"),
      sham_buy_margin_pct: await setting(env, "sham_buy_margin_pct", "0"),
      sham_sell_margin_pct: await setting(env, "sham_sell_margin_pct", "0"),
      ad_promo_text: await setting(env, "ad_promo_text", ""),
      fluct_min_pct: await setting(env, "fluct_min_pct", "1.0"),
      fluct_cooldown_min: await setting(env, "fluct_cooldown_min", "30"),
      force_sub_channel: await setting(env, "force_sub_channel", "@DCo_Sy"),
      force_sub_url: await setting(env, "force_sub_url", CHANNEL_DEFAULT),
      users: recentUsers.results || [],
      my_bots: myBots.results || [],
      ad_plans: adPlans.results || [],
      ad_requests: adRequests.results || [],
      all_ads: allAds.results || [],
      sham_exchanges: shamExchanges.results || [],
      support: support.results || [],
      logs: formattedLogs
    });
  }

  if (request.method === "POST" && sub === "/users/ban") {
    const res = await banUser(env, b.target_id, b.reason || "");
    if (!res.ok) return json({ ok: false, error: res.error }, 400);
    return json(res);
  }

  if (request.method === "POST" && sub === "/users/unban") {
    const res = await unbanUser(env, b.target_id);
    if (!res.ok) return json({ ok: false, error: res.error }, 400);
    return json(res);
  }

  if (request.method === "POST" && sub === "/users/remove") {
    const res = await removeUser(env, b.target_id);
    if (!res.ok) return json({ ok: false, error: res.error }, 400);
    return json(res);
  }

  if (request.method === "POST" && sub === "/db/reset") {
    await resetOperationalDatabase(env);
    return json({ ok: true });
  }

  if (request.method === "POST" && sub === "/fluct/toggle") {
    const next = (await setting(env, "fluct_alert_enabled", "1")) === "1" ? "0" : "1";
    await putSetting(env, "fluct_alert_enabled", next);
    await log(env, "fluct_toggle_web", `enabled=${next}`);
    return json({ ok: true, fluct_alert_enabled: next });
  }

  if (request.method === "POST" && sub === "/fluct/config") {
    const minPct = Number(b.min_pct);
    const cdMin = Number(b.cooldown_min);
    if (!Number.isFinite(minPct) || minPct <= 0 || minPct > 100 || !Number.isFinite(cdMin) || cdMin < 1) {
      return json({ ok: false, error: "قيم التقلب غير صالحة" }, 400);
    }
    await putSetting(env, "fluct_min_pct", String(minPct));
    await putSetting(env, "fluct_cooldown_min", String(Math.round(cdMin)));
    await log(env, "fluct_cfg_web", `min=${minPct}%;cd=${cdMin}m`);
    return json({ ok: true });
  }

  if (request.method === "POST" && sub === "/fsub/toggle") {
    const next = (await setting(env, "force_sub_enabled", "0")) === "1" ? "0" : "1";
    await putSetting(env, "force_sub_enabled", next);
    await log(env, "fsub_toggle_web", `enabled=${next}`);
    return json({ ok: true, force_sub_enabled: next });
  }

  if (request.method === "POST" && sub === "/fsub/config") {
    const ch = String(b.channel || "").trim();
    const chUrl = safeHttpUrl(b.url || (ch.startsWith("@") ? `https://t.me/${ch.slice(1)}` : CHANNEL_DEFAULT), CHANNEL_DEFAULT);
    if (!ch) return json({ ok: false, error: "أدخل معرف القناة" }, 400);
    await putSetting(env, "force_sub_channel", ch);
    await putSetting(env, "force_sub_url", chUrl);
    await log(env, "fsub_cfg_web", `${ch} | ${chUrl}`);
    return json({ ok: true });
  }

  if (request.method === "POST" && sub === "/sham/link") {
    const link = String(b.link || "").trim();
    if (!link) return json({ ok: false, error: "أدخل رابط أو حساب شام كاش" }, 400);
    await putSetting(env, "sham_cash_link", link);
    await log(env, "sham_link_web", link);
    return json({ ok: true });
  }

  if (request.method === "POST" && sub === "/sham/config") {
    if ([b.fee_per_100_usd, b.buy_margin_pct, b.sell_margin_pct].some(v => v === undefined || v === null || String(v).trim() === "")) {
      return json({ ok: false, error: "أدخل جميع قيم أجور وهوامش الصرافة" }, 400);
    }
    const fee = Number(b.fee_per_100_usd);
    const buyMargin = Number(b.buy_margin_pct);
    const sellMargin = Number(b.sell_margin_pct);
    if (![fee, buyMargin, sellMargin].every(Number.isFinite) || fee < 0 || fee > 100 || buyMargin < 0 || buyMargin > 50 || sellMargin < 0 || sellMargin > 50) {
      return json({ ok: false, error: "قيم أجور/هوامش الصرافة غير صالحة" }, 400);
    }
    await putSetting(env, "sham_fee_per_100_usd", String(fee));
    await putSetting(env, "sham_buy_margin_pct", String(buyMargin));
    await putSetting(env, "sham_sell_margin_pct", String(sellMargin));
    await log(env, "sham_config_web", `fee100=${fee};buy_margin=${buyMargin};sell_margin=${sellMargin}`);
    return json({ ok: true });
  }

  if (request.method === "POST" && sub === "/sham/decision") {
    const id = Number(b.id);
    if (!Number.isInteger(id) || id <= 0) return json({ ok: false, error: "معرف الطلب غير صالح" }, 400);
    if (!['complete', 'reject'].includes(b.decision)) return json({ ok: false, error: "قرار غير صالح" }, 400);
    const res = await processShamDecision(env, id, b.decision, b.delivered_amount || "", b.note || "", "web_admin");
    if (!res.ok) return json({ ok: false, error: res.error }, 400);
    return json({ ok: true });
  }

  if (request.method === "POST" && sub === "/bot-dev") {
    await putSetting(env, "bot_dev_contact", String(b.text || "").trim());
    await log(env, "bot_dev_web", "Updated bot dev contact");
    return json({ ok: true });
  }

  if (request.method === "POST" && sub === "/support-bot") {
    await putSetting(env, "support_bot_text", String(b.text || "").trim());
    await log(env, "support_bot_web", "Updated support bot text");
    return json({ ok: true });
  }

  if (request.method === "POST" && sub === "/my-bots/add") {
    const name = String(b.name || "").trim();
    const uOrUrl = String(b.username_or_url || "").trim();
    const desc = String(b.description || "").trim();
    if (!name || !uOrUrl) return json({ ok: false, error: "أدخل اسم البوت والمعرف أو الرابط" }, 400);
    await database(env).prepare("INSERT INTO my_bots(name,username_or_url,description,active) VALUES(?,?,?,1)").bind(name, uOrUrl, desc).run();
    await log(env, "my_bot_add_web", `${name}:${uOrUrl}`);
    return json({ ok: true });
  }

  if (request.method === "POST" && sub === "/my-bots/delete") {
    const id = Number(b.id);
    if (!Number.isInteger(id) || id <= 0) return json({ ok: false, error: "معرف غير صالح" }, 400);
    await database(env).prepare("UPDATE my_bots SET active=0 WHERE id=?").bind(id).run();
    await log(env, "my_bot_del_web", `id=${id}`);
    return json({ ok: true });
  }

  if (request.method === "POST" && sub === "/ad/toggle") {
    const next = (await setting(env, "ad_enabled", "0")) === "1" ? "0" : "1";
    await putSetting(env, "ad_enabled", next);
    await log(env, "ad_toggle_web", `enabled=${next}`);
    return json({ ok: true, ad_enabled: next });
  }

  if (request.method === "POST" && sub === "/ad/promo") {
    const t = String(b.text || "").trim();
    if (!t) return json({ ok: false, error: "النص التحفيزي مطلوب" }, 400);
    await putSetting(env, "ad_promo_text", t);
    await log(env, "ad_promo_web", "Updated ad promo text");
    return json({ ok: true });
  }

  if (request.method === "POST" && sub === "/ad/plans/add") {
    const label = String(b.label || "").trim();
    const hours = Number(b.duration_hours);
    const priceText = String(b.price_text || "").trim();
    if (!label || !Number.isFinite(hours) || hours <= 0 || hours > 8760 || !priceText) {
      return json({ ok: false, error: "بيانات الباقة غير مكتملة" }, 400);
    }
    await database(env).prepare("INSERT INTO ad_plans(label,duration_hours,price_text,active) VALUES(?,?,?,1)").bind(label, Math.round(hours), priceText).run();
    await log(env, "ad_plan_add_web", `${label}:${hours}h:${priceText}`);
    return json({ ok: true });
  }

  if (request.method === "POST" && sub === "/ad/plans/delete") {
    const id = Number(b.id);
    if (!Number.isInteger(id) || id <= 0) return json({ ok: false, error: "معرف الباقة غير صالح" }, 400);
    await database(env).prepare("UPDATE ad_plans SET active=0 WHERE id=?").bind(id).run();
    await log(env, "ad_plan_del_web", `id=${id}`);
    return json({ ok: true });
  }

  if (request.method === "POST" && sub === "/ad/decision") {
    const id = Number(b.id);
    if (!Number.isInteger(id) || id <= 0) return json({ ok: false, error: "معرف الطلب غير صالح" }, 400);
    if (!['approve', 'reject'].includes(b.decision)) return json({ ok: false, error: "قرار غير صالح" }, 400);
    const res = await processAdDecision(env, id, b.decision);
    if (!res.ok) return json({ ok: false, error: res.error }, 400);
    return json({ ok: true, jobId: res.jobId, queuedTargets: res.queuedTargets });
  }

  if (request.method === "POST" && sub === "/ads/retry-reviewed") {
    const id = Number(b.id);
    if (!Number.isInteger(id) || id <= 0) return json({ ok: false, error: "معرف الطلب غير صالح" }, 400);
    const updated = await database(env).prepare("UPDATE ad_requests SET status='pending', starts_at=NULL WHERE id=? AND status='needs_review'").bind(id).run();
    if (!updated.meta?.changes) return json({ ok: false, error: "الطلب ليس بانتظار المراجعة أو تمت معالجته" }, 409);
    await log(env, "ad_review_retry_authorized", `id=${id};admin_confirmed_not_published=1`);
    return json({ ok: true, message: "أعيد الطلب إلى قائمة الانتظار. تحقق من القناة أولاً لتجنب نشر نسخة مكررة." });
  }

  if (request.method === "POST" && sub === "/ad/delete") {
    const id = Number(b.id);
    if (!Number.isInteger(id) || id <= 0) return json({ ok: false, error: "معرف الإعلان غير صالح" }, 400);
    const ok = await deleteAdRequestCompletely(env, id);
    if (!ok) return json({ ok: false, error: "الإعلان غير موجود" }, 404);
    return json({ ok: true });
  }

  if (request.method === "POST" && sub === "/maintenance/toggle") {
    const next = (await setting(env, "maintenance_mode", "0")) === "1" ? "0" : "1";
    await putSetting(env, "maintenance_mode", next);
    await log(env, "maintenance_toggle_web", `mode=${next}`);
    return json({ ok: true, maintenance_mode: next });
  }

  if (request.method === "POST" && sub === "/menu/toggle") {
    const next = (await setting(env, "show_menu", "1")) === "1" ? "0" : "1";
    await putSetting(env, "show_menu", next);
    await log(env, "menu_toggle_web", `show_menu=${next}`);
    return json({ ok: true, show_menu: next });
  }

  if (request.method === "POST" && sub === "/sync") {
    const r = await syncSafe(env, true);
    return r.ok ? json(r) : json({ ok: false, error: r.error }, 500);
  }

  if (request.method === "POST" && sub === "/mode") {
    if (!["auto", "manual"].includes(b.mode)) return json({ ok: false, error: "الوضع غير صحيح" }, 400);
    await putSetting(env, "price_mode", b.mode);
    await log(env, "mode_web", b.mode);
    await checkAlerts(env);
    return json({ ok: true });
  }

  if (request.method === "POST" && sub === "/rate") {
    const buy = num(b.buy), sell = num(b.sell);
    if (!CURRENCIES[b.code] || !buy || !sell) return json({ ok: false, error: "بيانات العملة غير صحيحة" }, 400);
    await saveRate(env, b.code, buy, sell);
    return json({ ok: true });
  }

  if (request.method === "POST" && sub === "/gold") {
    const k = Number(b.karat), price = num(b.price_syp);
    const usd = await getRate(env, "USD");
    const usdSell = Number(usd?.sell);
    if (!KARATS.includes(k) || !price) return json({ ok: false, error: "بيانات الذهب غير صحيحة" }, 400);
    const priceUsd = Number.isFinite(usdSell) && usdSell > 0 ? price / usdSell : 0;
    await saveGold(env, k, price, priceUsd);
    return json({ ok: true });
  }

  if (request.method === "POST" && sub === "/broadcast") {
    const t = boundedText(b.text, MAX_BROADCAST_CHARS);
    if (t === null) return json({ ok: false, error: `الحد الأقصى لنص الإذاعة ${MAX_BROADCAST_CHARS} حرف.` }, 400);
    if (!t) return json({ ok: false, error: "نص الإذاعة مطلوب" }, 400);
    return json(await doBroadcast(env, t));
  }

  if (request.method === "POST" && sub === "/broadcast/step") {
    await processBroadcastJobs(env, 6000);
    return json({ ok: true });
  }

  if (request.method === "POST" && sub === "/faq") {
    const question = boundedText(b.question, MAX_FAQ_FIELD_CHARS);
    const answer = boundedText(b.answer, MAX_FAQ_FIELD_CHARS);
    if (question === null || answer === null) return json({ ok: false, error: `الحد الأقصى للسؤال والجواب ${MAX_FAQ_FIELD_CHARS} حرف لكل حقل.` }, 400);
    if (!question || !answer) return json({ ok: false, error: "السؤال والجواب مطلوبان" }, 400);
    await database(env).prepare("INSERT INTO faq(question_ar,answer_ar) VALUES(?,?)").bind(question, answer).run();
    return json({ ok: true });
  }

  if (request.method === "POST" && sub === "/contact") {
    const contact = boundedText(b.contact, 1500);
    if (contact === null) return json({ ok: false, error: "الحد الأقصى لمعلومات التواصل 1500 حرف." }, 400);
    await putSetting(env, "contact_text", contact);
    return json({ ok: true });
  }

  if (request.method === "POST" && sub === "/support/reply") {
    const reply = boundedText(b.message, MAX_SUPPORT_REPLY_CHARS);
    const telegramId = String(b.telegram_id || "");
    const supportId = Number(b.id);
    if (!/^\d+$/.test(telegramId) || !Number.isInteger(supportId) || supportId <= 0 || reply === null || !reply) return json({ ok: false, error: "معرف المستخدم ورقم الطلب والرد مطلوبة." }, 400);
    const updated = await database(env).prepare("UPDATE support_messages SET admin_reply=?,status='replied',replied_at=? WHERE id=? AND telegram_id=? AND status='new'").bind(reply,now(),supportId,telegramId).run();
    if (!updated.meta?.changes) return json({ok:false,error:"طلب الدعم غير موجود أو تمت الإجابة عنه."},404);
    await send(env, telegramId, `📩 <b>رد الإدارة على طلب الدعم #${supportId}</b>\n\n${esc(reply)}`);
    return json({ ok: true });
  }

  return json({ ok: false, error: "Not found" }, 404);
}

export default {
  async fetch(request, env, ctx) {
    try {
      await init(env);
    } catch (e) {
      console.error("init failed", e);
      return json({ ok: false, error: "Database initialization failed" }, 500);
    }

    const url = new URL(request.url);
    const adminPath = getAdminPath(env);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    const receiptMatch=path.match(/^\/receipt\/([a-f0-9]{48})$/);
    const receiptDataMatch=path.match(/^\/receipt-data\/([a-f0-9]{48})$/);
    const receiptDownloadMatch=path.match(/^\/receipt-download\/([a-f0-9]{48})$/);
    const receiptFileMatch=path.match(/^\/receipt-file\/([a-f0-9]{48})$/);
    if(receiptDownloadMatch && request.method==="POST"){
      const token=receiptDownloadMatch[1],type=request.headers.get("content-type")||"";
      const length=Number(request.headers.get("content-length")||0);
      if(!type.toLowerCase().startsWith("image/png")||(length&&length>1500000))return json({ok:false,error:"Invalid image"},400);
      const bytes=new Uint8Array(await request.arrayBuffer());
      if(!bytes.byteLength||bytes.byteLength>1500000)return json({ok:false,error:"Image too large"},413);
      const row=await database(env).prepare("SELECT token FROM receipt_tokens WHERE token=? AND expires_at>?").bind(token,new Date().toISOString()).first();
      if(!row)return json({ok:false,error:"Receipt link expired"},410);
      await database(env).prepare("INSERT INTO receipt_downloads(token,image_png,expires_at) VALUES(?,?,?) ON CONFLICT(token) DO UPDATE SET image_png=excluded.image_png,expires_at=excluded.expires_at")
        .bind(token,bytes,new Date(Date.now()+10*60*1000).toISOString()).run();
      return json({ok:true,url:new URL("/receipt-file/"+token,url.origin).toString()});
    }
    if(receiptFileMatch && request.method==="GET"){
      const row=await database(env).prepare("SELECT image_png FROM receipt_downloads WHERE token=? AND expires_at>?").bind(receiptFileMatch[1],new Date().toISOString()).first();
      if(!row?.image_png)return new Response("Receipt image expired",{status:410,headers:{"cache-control":"no-store"}});
      return new Response(row.image_png,{headers:{"content-type":"image/png","content-disposition":"attachment; filename=syria-cash-receipt.png","cache-control":"private, no-store","x-content-type-options":"nosniff","access-control-allow-origin":"https://web.telegram.org"}});
    }
    if(receiptMatch && request.method==="GET"){
      const token=receiptMatch[1];
      const row=await database(env).prepare("SELECT token FROM receipt_tokens WHERE token=? AND expires_at>?").bind(token,new Date().toISOString()).first();
      if(!row) return new Response("انتهت صلاحية رابط الإيصال أو تم إرسال الصورة بالفعل.",{status:410,headers:{"content-type":"text/plain; charset=utf-8","cache-control":"no-store"}});
      return html(receiptPage(token));
    }
    if(receiptDataMatch && request.method==="GET"){
      const row=await database(env).prepare("SELECT receipt_json FROM receipt_tokens WHERE token=? AND expires_at>?").bind(receiptDataMatch[1],new Date().toISOString()).first();
      if(!row) return json({ok:false,error:"Receipt link expired"},410);
      return new Response(row.receipt_json,{headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
    }
    if(receiptMatch && request.method==="POST"){
      const token=receiptMatch[1];
      const type=request.headers.get("content-type")||"";
      const length=Number(request.headers.get("content-length")||0);
      if(!type.toLowerCase().startsWith("image/png") || (length && length>1500000)) return json({ok:false,error:"Invalid image"},400);
      const bytes=await request.arrayBuffer();
      if(!bytes.byteLength || bytes.byteLength>1500000) return json({ok:false,error:"Image too large"},413);
      const row=await database(env).prepare("SELECT telegram_id FROM receipt_tokens WHERE token=? AND expires_at>? AND sent_at IS NULL").bind(token,new Date().toISOString()).first();
      if(!row) return json({ok:false,error:"Receipt link expired or already used"},410);
      const claimTime=new Date().toISOString();
      const claimed=await database(env).prepare("UPDATE receipt_tokens SET sent_at=? WHERE token=? AND sent_at IS NULL AND expires_at>?").bind("sending:"+claimTime,token,claimTime).run();
      if(!claimed.meta?.changes) return json({ok:false,error:"Receipt already sent or currently sending"},409);
      try{
        const form=new FormData();
        form.append("chat_id",String(row.telegram_id));
        form.append("photo",new Blob([bytes],{type:"image/png"}),"syria-cash-receipt.png");
        form.append("caption","🧾 Syria Cash — إيصال العملية");
        const tgResponse=await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`,{method:"POST",body:form,signal:AbortSignal.timeout(25000)});
        const tgResult=await tgResponse.json().catch(()=>null);
        if(!tgResult?.ok) throw new Error(tgResult?.description||"Telegram sendPhoto failed");
        await database(env).prepare("UPDATE receipt_tokens SET sent_at=? WHERE token=? AND sent_at=?").bind(new Date().toISOString(),token,"sending:"+claimTime).run();
        return json({ok:true});
      }catch(sendError){
        await database(env).prepare("UPDATE receipt_tokens SET sent_at=NULL WHERE token=? AND sent_at=?").bind(token,"sending:"+claimTime).run();
        console.error("receipt sendPhoto failed",sendError?.message||sendError);
        return json({ok:false,error:"Telegram could not send the receipt. You can retry."},502);
      }
    }

    const waMatch = path.match(/^\/w\/([a-f0-9]{32})$/i);
    if (request.method === "GET" && waMatch) {
      const row = await database(env).prepare(
        "SELECT message FROM whatsapp_share_links WHERE token=? AND expires_at>? LIMIT 1"
      ).bind(waMatch[1].toLowerCase(), new Date().toISOString()).first();
      if (!row?.message) {
        return new Response("رابط المشاركة منتهي الصلاحية. ارجع إلى Syria Cash وأنشئ رابطاً جديداً.", {
          status: 410,
          headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" }
        });
      }
      const target = `https://wa.me/?text=${encodeURIComponent(row.message)}`;
      return new Response(null, { status: 302, headers: { location: target, "cache-control": "no-store", "referrer-policy": "no-referrer" } });
    }

    if (request.method === "GET" && path === "/games") {
      const gameFlags=await settingsMany(env,["scratch_enabled","wheel_enabled","golden_tree_enabled"]);
      return html(gamesPageHtml(gameFlags.get("scratch_enabled")==="1",gameFlags.get("wheel_enabled")==="1",gameFlags.get("golden_tree_enabled")==="1"));
    }
    if (request.method === "GET" && path === "/golden-tree") { if ((await setting(env,"golden_tree_enabled","0"))!=="1") return new Response("اللعبة غير متاحة حالياً.",{status:404}); return html(goldenTreePageHtml()); }
    if (request.method === "POST" && path === "/golden-tree/state") return await handleGoldenTreeState(request,env);
    if (request.method === "POST" && path === "/golden-tree/spin") return await handleGoldenTreeSpin(request,env);
    if (request.method === "POST" && path === "/golden-tree/bonus-buy") return await handleGoldenTreeBonusBuy(request,env);
    if (request.method === "POST" && path === "/golden-tree/bonus-spin") return await handleGoldenTreeBonusSpin(request,env);
    if (request.method === "GET" && path === "/scratch") {
      if ((await setting(env,"scratch_enabled","0")) !== "1") return new Response("اللعبة غير متاحة حالياً.",{status:404,headers:{"content-type":"text/plain; charset=utf-8","cache-control":"no-store"}});
      return scratchHtml();
    }
    if (request.method === "POST" && path === "/scratch/state") return await handleScratchState(request,env);
    if (request.method === "POST" && path === "/scratch/start") return await handleScratchStart(request,env);
    if (request.method === "POST" && path === "/scratch/reveal") return await handleScratchReveal(request,env);

    if (request.method === "GET" && path === "/wheel") {
      return wheelHtml();
    }
    if (request.method === "POST" && path === "/wheel/state") {
      return await handleWheelState(request,env);
    }
    if (request.method === "POST" && path === "/wheel/spin") {
      return await handleWheelSpin(request,env);
    }

    if (request.method === "GET" && path === "/") {
      return json({ ok: true, app: APP, version: VERSION });
    }

    if (path === adminPath || path.startsWith(adminPath + "/")) {
      return handleAdmin(env, request);
    }

    if (request.method === "POST" && path === "/telegram/webhook") {
      return handleUpdate(env, request, ctx);
    }

    return json({ ok: false, error: "Not found" }, 404);
  },

  async scheduled(event, env, ctx) {
    const task = (async () => {
      try {
        await init(env);
        await recoverStaleAdApprovals(env);
        await syncSafe(env, false);
        await processBroadcastJobs(env, BROADCAST_MAX_MS);
        await processRaffleDeadlineAnnouncements(env);
      } catch (e) {
        console.error("scheduled error", e);
      }
    })();

    if (ctx && typeof ctx.waitUntil === "function") {
      ctx.waitUntil(task);
    } else {
      await task;
    }
  }
};