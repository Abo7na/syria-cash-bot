# Syria Cash — Security Review & Hardening Tracker

> **Status:** Initial static review in progress — not a penetration-test certificate.  
> **Review date:** 2026-12-04  
> **Reviewed ref:** default branch at source blob `src/index.js` SHA `ae1f409434a365eef840e6f67f4cb00f8f2d2679`; `wrangler.toml` SHA `2d0173e992e28df9854e0d905af707e3cde4d7e2`; deployment workflow SHA `3b66961b9eeb13fde2016309910351792d602aa5`.  
> **Change policy:** This document records findings and proposed work only. No application code, configuration, secrets, database data, or deployment settings were changed during this review.

## 1. Objectives

Protect:
- Telegram identities, user accounts, referral attribution, and mandatory-channel checks.
- Points balances, top-ups, redemptions, rewards, games, and all ledger entries.
- Admin panel, admin APIs, sensitive settings, and audit logs.
- Receipt pages, receipt uploads, public share links, and uploaded evidence.
- Cloudflare Worker, D1 database, Telegram webhook, GitHub repository, and deployment pipeline.

Security principles:
1. Server-side authorization on every sensitive action; never trust browser-supplied user IDs, balances, prizes, prices, or status.
2. Every balance mutation must be atomic, bounded, auditable, and idempotent.
3. Deny by default; validate method, content type, size, schema, identity, ownership, and state transitions.
4. Secrets belong only in Cloudflare/GitHub secret stores; never in source, logs, screenshots, or chat.
5. Review and test before applying fixes. Do not deploy unreviewed security changes directly to production.

## 2. Scope and evidence reviewed so far

### Source
- `src/index.js` (large single-file Worker; approximately 1.33 MB / 12,885 lines at the reviewed revision).
- D1 schema definitions embedded in `src/index.js`.
- Telegram webhook authentication and update dispatch.
- Admin route and API authentication.
- Receipt token, receipt JSON, receipt image upload/download routes.
- Wheel, scratch-card, and Golden Tree API handlers and relevant table constraints.
- `wrangler.toml`.
- `.github/workflows/deploy.yml`.

### Not yet verified
- Live Cloudflare Worker settings, secrets, routes, custom domains, WAF/rate-limit rules, D1 production data and indexes, backups, account security, and audit logs.
- GitHub repository visibility, branch protection/rulesets, Actions secret access, organization/team permissions, dependency alerts, and historical secret exposure.
- Telegram BotFather settings, webhook configuration currently active in production, admin Telegram ID list, and whether the bot token has ever leaked.
- Full end-to-end testing, concurrency testing, fuzzing, dependency/SCA scanning, and independent penetration testing.

**Therefore, findings below are evidence-based observations from source/configuration, not a claim that every route or runtime setting has been exhaustively tested.**

## 3. Initial findings

### F-01 — Receipt image upload is a bearer-token operation without image-signature validation
- **Severity:** Medium (integrity / abuse risk; practical exposure depends on token secrecy and expiry).
- **Location:** `src/index.js`, Worker fetch routing for `POST /receipt-download/{token}` and `GET /receipt-file/{token}`.
- **Evidence:** Upload accepts a token that exists and has not expired, checks a client-provided content-type prefix and a 1.5 MB size limit, then stores the bytes. It does not verify PNG magic bytes or decode/re-encode the image. The upload route does not claim/consume the token and can overwrite the stored image while the token remains valid.
- **Impact:** Anyone who obtains a valid receipt token may be able to replace the downloadable image during its validity window, and arbitrary non-PNG bytes can be stored but later served with an image/png content type.
- **Proposed fix:** Validate PNG signature and decode/re-encode using a safe image pipeline where feasible; bind upload to a one-time state transition; prevent overwrites; use strict request method/content-type/body limits; add per-token and per-IP rate limiting; keep private/no-store headers. Consider a separate short-lived upload nonce.
- **Verification:** Test valid PNG, forged MIME type, malformed PNG, oversized body, replay, parallel upload race, expired token, and second upload.

### F-02 — Receipt data and image routes use bearer-token access
- **Severity:** Low–Medium (expected capability-link design, but sensitive data exposure if link leaks).
- **Location:** `GET /receipt/{token}`, `GET /receipt-data/{token}`, `POST /receipt/{token}`, `GET /receipt-file/{token}`.
- **Evidence:** Access is authorized by possession of a random 24-byte token with a 10-minute expiry; receipt JSON is returned to anyone possessing the token.
- **Impact:** A leaked URL (forwarding, browser history, screenshots, analytics, referrer leakage, or support logs) may expose receipt details or allow image submission.
- **Existing positive control:** Token is generated from 24 cryptographically random bytes and has a short expiry; responses generally use no-store/referrer protections.
- **Proposed fix:** Keep tokens out of logs/analytics; ensure every response has no-store and no-referrer; consider binding upload to Telegram WebApp initData or a one-time challenge; ensure token is invalidated atomically after successful upload; minimize receipt PII.
- **Verification:** Confirm token expiry, invalidation, referrer policy, log redaction, and one-time use under concurrent requests.

### F-03 — Admin authentication is a single shared secret
- **Severity:** High impact if the secret leaks; likelihood depends on secret handling.
- **Location:** `handleAdmin()` and admin page JavaScript in `src/index.js`.
- **Evidence:** Admin API requests send `x-admin-key`; server compares it with `env.ADMIN_KEY`. Failed attempts are counted by a hashed `CF-Connecting-IP` value, with eight failures in a 15-minute window.
- **Impact:** Anyone obtaining the shared key can access all admin API actions; no individual admin identity, per-role permission model, or short-lived server-issued session is evident in the reviewed flow.
- **Existing positive controls:** Key is not embedded in the returned admin page; it is held in page memory; comparison uses a timing-safe helper; failed attempts are rate-limited.
- **Proposed fix:** Use Cloudflare Access or another strong identity gate for the admin surface; require MFA; use short-lived, secure, HttpOnly, SameSite sessions rather than repeatedly sending a long-lived master key; add per-admin roles and step-up confirmation for balance, payout, token, and security-setting changes. Keep emergency recovery documented.
- **Verification:** Test unauthenticated access to every admin route, expired/revoked sessions, role boundaries, brute-force behavior, and session fixation/CSRF.

### F-04 — Deployment action references are not pinned to immutable commit SHAs
- **Severity:** Medium (software supply-chain risk).
- **Location:** `.github/workflows/deploy.yml`.
- **Evidence:** Workflow uses `actions/checkout@v4` and `cloudflare/wrangler-action@v3` tags.
- **Impact:** A compromised or moved upstream tag could affect production deployment.
- **Proposed fix:** Pin third-party actions to reviewed full commit SHAs; add Dependabot/Renovate updates with review; keep permissions minimal; use a protected production environment with required reviewers; restrict deployment to protected main and trusted workflow changes.
- **Verification:** Confirm action SHAs, environment protection, branch rules, workflow permissions, and secret exposure to pull requests/forks.

### F-05 — Worker is configured for public workers.dev access
- **Severity:** Informational / exposure-surface review.
- **Location:** `wrangler.toml`: `workers_dev = true`.
- **Evidence:** The workers.dev endpoint is enabled.
- **Impact:** The Worker may be reachable through both workers.dev and any custom route. This is not a vulnerability by itself, but every public route must be hardened regardless of URL obscurity.
- **Proposed fix:** Confirm whether workers.dev is required. If not, disable it after validating custom-domain routing and webhook configuration. Never rely on a secret URL as the only protection.
- **Verification:** Enumerate deployed hostnames/routes and test that all exposed hostnames enforce the same controls.

### F-06 — Admin brute-force control depends on the platform-provided client IP header
- **Severity:** Medium (defense-in-depth concern).
- **Location:** `adminIpFingerprint()`, `checkAdminAuthLimit()`, `recordAdminAuthFailure()`.
- **Evidence:** Rate-limit identity is derived from `CF-Connecting-IP` and stored as a SHA-256 digest; the code allows eight failures in a 15-minute window.
- **Impact:** IP-based throttling alone does not stop distributed guessing, and it does not provide account-wide throttling or alerting.
- **Proposed fix:** Add Cloudflare edge rate limits/WAF rules, a global/account-level failure budget, alerting, and a strong identity gate. Preserve privacy by avoiding raw IP storage where possible.
- **Verification:** Test distributed attempts, missing IP header behavior, and edge rules.

### F-07 — Security-sensitive game/accounting logic requires concurrency and ledger-invariant tests
- **Severity:** High priority for verification; no confirmed exploitable race established from static inspection alone.
- **Location:** Wheel, scratch, Golden Tree handlers and `points_accounts` / `points_ledger` schema.
- **Evidence:** The source uses conditional SQL updates, request keys, unique constraints, and batched statements in several game flows. These are positive controls. However, the accounting invariants have not yet been proven with concurrent requests and failure injection.
- **Impact:** A race or partial state transition in a reward/debit path could cause duplicate awards, uncharged rewards, or inconsistent balances.
- **Proposed fix:** Add automated tests that assert: cached balance equals ledger sum (or documented opening balance plus ledger); no negative balance; each request key produces at most one debit and one award; every completed game has a corresponding ledger effect; retry after timeout is safe; concurrent free-spin and bonus claims cannot exceed policy.
- **Verification:** Parallel requests using same and different request keys, forced failures between each batch statement, and D1 production-like integration tests.


### F-08 — Destructive database reset has no separate step-up authorization or backup gate
- **Severity:** High impact if the admin key/session is compromised or an operator makes a mistake.
- **Location:** `handleAdmin()` route `POST /db/reset` and `resetOperationalDatabase()`.
- **Evidence:** The route invokes the destructive reset after the shared admin-key check. The reset clears multiple operational tables, including users, activity, receipt records, and `admin_logs`; no separate confirmation token, second administrator approval, or verified pre-reset backup is enforced in this server-side path.
- **Impact:** A stolen admin key or accidental request can cause broad operational data loss and erase much of the local audit trail.
- **Proposed fix:** Require step-up MFA/re-authentication and explicit server-validated confirmation for destructive actions; require a recent successful backup marker; use a staged reset preview and a second approval for production; retain security audit records outside the tables being reset.
- **Verification:** Confirm the route refuses requests without step-up proof and a fresh backup; test rollback/restore on staging.

### F-09 — Admin audit records can be erased by the operational reset
- **Severity:** Medium (forensic/accountability weakness).
- **Location:** `resetOperationalDatabase()`.
- **Evidence:** `admin_logs` is included in `tablesToClear`, then a new reset log entry is written after clearing.
- **Impact:** Previous administrator actions are lost during reset, reducing the ability to investigate abuse or disputes.
- **Proposed fix:** Keep security audit events in a separate append-only store or export them to an external log sink before reset; never delete security events as part of routine operational reset.
- **Verification:** Run reset in staging and confirm prior security events remain queryable outside the operational database.


### F-10 — Receipt upload endpoints buffer the request body before validating the bearer token
- **Severity:** Medium (availability / resource-exhaustion risk; subject to Cloudflare platform limits).
- **Location:** Worker fetch handler, `POST /receipt-download/{token}` and `POST /receipt/{token}` (near lines 12750–12790 in the reviewed revision).
- **Evidence:** Both routes call `request.arrayBuffer()` before checking whether the token exists and is valid. They rely first on the optional `Content-Length` header and only check the actual byte length after the complete body has been buffered.
- **Impact:** An unauthenticated caller can send a large body with a syntactically valid but nonexistent token (or omit/understate Content-Length), forcing unnecessary body buffering before the request is rejected. Platform request limits reduce but do not eliminate avoidable resource consumption.
- **Proposed fix:** Validate token existence/expiry and request method before reading the body; enforce a streaming byte limit that cancels immediately once 1.5 MB is exceeded; reject unexpected transfer/content encodings; apply edge rate limits to receipt routes.
- **Verification:** Send missing/invalid/expired tokens with absent, false, and oversized Content-Length headers; confirm the body is not consumed for invalid tokens and streaming stops immediately over the limit.

## 4.1. Additional static scan notes

- No literal Telegram bot token pattern or obvious long hard-coded API-key/secret assignment was found in the scanned `src/index.js` text. This does **not** scan Git history, Actions logs, account settings, or Cloudflare secrets.
- No `eval()` or `new Function()` use was found in the source scan.
- No wildcard `Access-Control-Allow-Origin: *` declaration was found in the scan.
- The three template-literal SQL statements containing interpolation were inspected: two interpolate placeholder counts for bound `IN (...)` values; the reset statement interpolates table names from a fixed internal list. Continue to treat this as a regression-sensitive area.
- Two binary `request.arrayBuffer()` reads were found in the receipt routes and are covered by F-10.

## 5. Positive controls observed

- Telegram webhook checks `X-Telegram-Bot-Api-Secret-Token` against `WEBHOOK_SECRET` using timing-safe comparison before processing updates.
- Webhook JSON body is read with an explicit size limit.
- SQL statements inspected use parameter binding in the reviewed routes.
- Telegram Mini App identity is validated using Telegram's HMAC-based `initData` verification and an `auth_date` age check (currently up to 24 hours).
- Game endpoints check the authenticated Telegram user and banned status.
- Points balances have a non-negative database CHECK constraint.
- Points ledger has a unique `idempotency_key` and non-zero amount constraint.
- Scratch rounds have a unique request key and a partial unique index limiting one open round per user.
- Golden Tree bonus sessions have a partial unique index limiting one active bonus session per user.
- Admin API has a shared-secret check and IP-based failure throttling.
- Admin actions have an `admin_logs` table.
- Deployment workflow has `contents: read` and serializes production deployments.

These controls are useful but do not replace runtime configuration checks or adversarial tests.

## 6. Full audit checklist

### A. Identity and access
- [ ] Verify Telegram webhook secret is configured, rotated, and never logged.
- [ ] Verify every Telegram callback/message derives user identity only from Telegram update payload.
- [ ] Verify every Mini App endpoint validates fresh Telegram initData, user ID, banned state, and request schema.
- [ ] Review replay window and decide whether 24-hour initData validity is acceptable for every financial action.
- [ ] Verify mandatory channel subscription cannot be bypassed by old users, callback replay, or direct API requests.
- [ ] Verify no user can access another user's operations, receipts, uploads, referrals, or wallet.
- [ ] Review admin ID allowlist and every admin-only command/callback/API action.
- [ ] Review admin roles, MFA, sessions, revocation, and emergency recovery.

### B. Wallet, points, and payouts
- [ ] Map every code path that changes `cached_balance`.
- [ ] Prove every balance mutation and ledger entry are atomic.
- [ ] Verify unique idempotency keys for every grant, debit, refund, top-up, referral, promo, game, and redemption.
- [ ] Verify no user-controlled value can set balance, payout amount, conversion rate, status, admin ID, or ledger type.
- [ ] Verify top-up approval and redemption payment are one-time state transitions.
- [ ] Verify reject/cancel/refund paths cannot double-refund.
- [ ] Verify admin manual adjustments require reason, admin identity, and immutable audit trail.
- [ ] Reconcile D1 balances against ledger and investigate mismatches.

### C. Referrals, promos, and abuse
- [ ] Verify self-referrals, duplicate Telegram IDs, multiple accounts, and referral loops are blocked according to policy.
- [ ] Verify reward eligibility and qualification are server-side and idempotent.
- [ ] Verify promo usage limits are enforced atomically under concurrency.
- [ ] Add abuse detection for device/IP patterns where lawful and proportionate; avoid treating IP as identity.
- [ ] Verify rate limits for expensive or reward-bearing endpoints.

### D. Telegram and public endpoints
- [ ] Verify webhook secret and method/path handling.
- [ ] Verify request body size, content type, JSON schema, and malformed payload handling.
- [ ] Verify no stack traces, secrets, SQL details, or personal data appear in responses/logs.
- [ ] Verify public pages use CSP, frame restrictions, no-store where appropriate, and safe output encoding.
- [ ] Review CORS for every endpoint; allow only necessary origins and headers.
- [ ] Verify receipt and WhatsApp share tokens are high entropy, short-lived, single-use where intended, and excluded from logs.
- [ ] Validate file signatures, not just client MIME type; limit dimensions and decompressed size.

### E. Database and Cloudflare
- [ ] Review all D1 schema constraints, unique indexes, foreign keys, and migrations.
- [ ] Check that D1 foreign-key enforcement is enabled where required.
- [ ] Check backup/restore procedure and perform a restore test.
- [ ] Review Cloudflare routes, workers.dev exposure, WAF, rate limiting, bot protection, and account MFA.
- [ ] Verify Worker environment variables and secrets; rotate any potentially exposed value.
- [ ] Confirm scheduled job work is bounded and cannot be triggered by public requests.
- [ ] Review retention/deletion for personal data and uploaded evidence.

### F. GitHub and deployment
- [ ] Confirm repository visibility and collaborator/team permissions.
- [ ] Enable branch protection/rulesets for `main`, require PR review and status checks.
- [ ] Pin third-party Actions to full commit SHAs.
- [ ] Restrict workflow permissions and protect production environment secrets.
- [ ] Ensure fork pull requests cannot access deployment secrets.
- [ ] Enable secret scanning, push protection, Dependabot alerts, and dependency review.
- [ ] Scan full Git history for accidentally committed secrets; rotate any exposed credentials.
- [ ] Require review for changes to `.github/workflows/**`, `wrangler.toml`, and security-critical code.

### G. Testing and incident response
- [ ] Run static analysis, dependency scanning, and secret scanning.
- [ ] Add unit/integration tests for authorization, ownership, input validation, and accounting invariants.
- [ ] Run concurrency and replay tests against a staging D1 database.
- [ ] Test backup restore and incident recovery.
- [ ] Prepare a response plan for bot-token leak, admin-key leak, GitHub compromise, D1 corruption, and fraudulent payouts.
- [ ] Document emergency disable switches for payouts, games, referrals, and admin access.

## 7. Remediation workflow

For every finding:
1. Record exact file/function/line and a minimal reproduction.
2. Explain exploit prerequisites, impact, and severity.
3. Propose the smallest safe change.
4. Wait for explicit approval before editing application code.
5. Implement on a dedicated security branch, not directly on production.
6. Run syntax checks, tests, diff checks, and review.
7. Deploy to staging first; verify behavior and D1 invariants.
8. Obtain approval before production deployment.
9. Record commit, test evidence, deployment version, and rollback plan here.

## 8. Current status

- [x] Create central security review tracker.
- [x] Initial static review of key source/configuration areas.
- [ ] Complete route-by-route authorization review.
- [ ] Complete full financial state-transition and ledger review.
- [ ] Review every admin API action and role boundary.
- [ ] Review referral, promo, upload, broadcast, and subscription enforcement.
- [ ] Review full Git history and repository/account settings.
- [ ] Verify live Cloudflare and Telegram configuration.
- [ ] Build and run automated security/concurrency tests.
- [ ] Present prioritized findings and proposed patches for approval.

**Important:** Do not treat this tracker as proof the bot is secure until all pending checks have evidence and all accepted fixes have been tested and deployed.
