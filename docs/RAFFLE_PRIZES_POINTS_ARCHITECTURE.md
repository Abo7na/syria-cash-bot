# Syria Cash — Raffle Prizes, Points Wallet & Redemption Architecture

**Status:** Approved architecture specification  
**Scope:** Product and technical design only. This document does not implement runtime code or database migrations.

## 1. Goals and boundaries

Provide one auditable prize lifecycle from raffle winner selection through claim and delivery, plus a separate points wallet and cash-redemption workflow.

The system supports:
1. Physical prizes (devices, gifts, merchandise).
2. Digital prizes (unique voucher/recharge/subscription codes or digital entitlements).
3. Direct points prizes (points credited to the winner's points wallet).
4. Cash prizes (a cash amount awarded to a winner and paid through an enabled payout method).

Points may be earned only from:
- Confirmed raffle wins that award points.
- Explicit admin-granted rewards.

Points are a separate accounting unit and must never be silently mixed with the existing cash/wallet balance or raffle ticket purchase balance.

## 2. Raffle prize configuration

When creating or editing a raffle, the admin uses a guided, button-driven sequence:
1. Choose prize type: physical, digital, points, or cash.
2. Enter prize title and description.
3. Enter quantity / winner count where applicable.
4. Enter type-specific details:
   - Physical: fulfillment notes and any required delivery constraints.
   - Digital: entitlement description and secure code/inventory handling.
   - Points: points amount per winner.
   - Cash: amount, currency, and payout instructions.
5. Review a summary and confirm.

The admin may define multiple prize tiers (e.g. first, second, third place), each with its own type, quantity, and value. The prize type and award value are snapshotted when the raffle result is finalized so later edits to the raffle configuration cannot rewrite an existing winner's entitlement.

## 3. Winner lifecycle and claim workflow

After the existing draw is finalized:
1. Create one prize entitlement/claim record per winner and prize.
2. Send the winner a private Telegram notification with raffle, prize, and ticket details.
3. Show a **Claim my prize** action where a claim is required.
4. Collect only the information needed for that prize type, using a guided multi-step Telegram flow.
5. Show the submitted claim summary and require the winner to confirm.
6. Make the claim visible to admins in the prize-delivery queue.
7. Admin processes and updates the fulfillment state.
8. Record the final delivery/payment confirmation and notify the winner.

Suggested claim/fulfillment states:
- `pending_claim`: waiting for winner to claim.
- `claim_submitted`: winner submitted required details.
- `processing`: admin is handling the claim.
- `ready`: prepared and ready for handover / digital delivery.
- `delivered`: physical or digital prize delivered.
- `rejected`: claim rejected, with a recorded reason.
- `cancelled`: claim cancelled, with a recorded reason.

For cash and points awards, use their respective financial states rather than treating a claim as physically delivered. Any manual override must be admin-authorized and audited.

## 4. Physical prize fulfillment

- Winner submits claim and necessary contact/delivery details.
- Admin sees winner identity, Telegram ID, raffle, ticket, prize, and submitted details.
- Admin can mark processing, ready, delivered, rejected, or cancelled.
- Delivery confirmation records admin actor, timestamp, notes, and optional proof/reference.
- Do not collect sensitive delivery details before they are needed; restrict visibility to authorized admins.
- A prize is not considered delivered merely because the winner notification was sent.

## 5. Digital prize fulfillment

- Digital prizes may be delivered automatically only when a safe, unique, unused entitlement/code is available and the delivery operation is idempotent.
- Otherwise, an admin manually assigns and delivers the digital entitlement.
- Store codes as protected secrets (avoid exposing them in ordinary admin lists, logs, analytics, or error messages).
- Enforce uniqueness / single-use assignment so the same code cannot be assigned to multiple winners.
- Record assignment and delivery timestamps, actor/source, and a non-sensitive reference.
- Notify the winner privately after successful delivery; retry failed notifications without reassigning or duplicating the entitlement.

## 6. Points wallet

Each user has a points wallet separate from cash balances.

### Sources
- Raffle win: credit the configured points amount only after the draw/result is finalized and the award is committed.
- Admin reward: admin selects a user, enters points and a mandatory reason, reviews, and confirms.

### Ledger rules
- Every credit, debit, hold, release, reversal, or adjustment creates an immutable ledger entry.
- Entries record user, amount, direction/type, source, source reference, actor, timestamp, and idempotency key.
- Wallet balance is derived from or reconciled against ledger entries; never update a balance without its corresponding ledger record.
- Prevent duplicate award credits for the same winner/prize and duplicate admin submissions.
- Admin corrections use compensating entries; do not rewrite or delete historical ledger entries.
- Points are not cash, are not transferable between users unless a future separately approved feature defines that behavior, and cannot be spent as raffle-ticket cash unless explicitly designed later.

## 7. Points-to-money redemption

The admin controls the conversion rate. The rate and fees are snapshotted on each request.

Admin-configurable settings:
- Points required per monetary unit (and currency).
- Minimum redemption amount / points.
- Optional fee or fee formula.
- Enabled payout methods and their instructions.
- Whether redemption requests are enabled or paused.

User flow:
1. Open points wallet and choose **Convert points to money**.
2. Enter points amount.
3. Backend validates available points and minimum.
4. Display points, gross cash value, fees, net payout, currency, and exact conversion rate.
5. User selects an enabled payout method: Sham Cash or another admin-configured method.
6. Collect only the payout details required for that method.
7. Show a review screen and require confirmation.
8. Create a pending request and place the points on hold atomically.
9. Notify admins and show the request status to the user.

Admin flow:
1. Review request and payout details.
2. Approve or reject with a reason.
3. If approved, mark processing.
4. Execute the real-world payout outside the bot or through a separately integrated provider.
5. Only after payment is actually made, admin confirms **Paid**, recording amount, currency, method, reference/transaction number, actor, and timestamp.
6. On final paid confirmation, consume the held points exactly once.
7. If rejected/cancelled before payment, release held points back to available balance exactly once.

Redemption states:
- `pending`
- `approved`
- `processing`
- `paid`
- `rejected`
- `cancelled`

A request must not be shown as paid merely because it was approved. Approval is not proof of payment.

### Rate and accounting safety
- Snapshot conversion rate, fee, currency, gross value, and net value at request creation.
- Changing the admin rate affects only new requests.
- Use integer minor units for monetary calculations; define and validate rounding rules.
- Validate available points and create the hold in one atomic database transaction/batch.
- Enforce idempotency for request creation, approval, payment confirmation, rejection, and point release.
- A paid request cannot be paid again or have its points released.
- A rejected/cancelled request cannot later be marked paid without a controlled audited reversal/reopen flow.
- Do not automatically credit the user's existing cash wallet unless a future approved payout mode explicitly requires it.

## 8. Payout methods

- Sham Cash is supported.
- Admin may add other payout methods, configure display name, instructions, required user fields, and enabled/disabled status.
- Never hard-code credentials or sensitive provider secrets in source code or user-visible records.
- Store only the minimum payout information required and restrict admin access.
- Payout method changes do not rewrite the method snapshot on existing requests.

## 9. Telegram user interface

Add button-driven sections:
- My prizes / My wins.
- Claim my prize.
- My points wallet.
- Points activity/history.
- Convert points to money.
- My redemption requests and status.

All multi-field input must be collected step by step with Back, Cancel, Retry, Review, and Confirm controls. Do not ask users to enter all prize or payout details in one large message.

## 10. Admin interface

Add button-driven admin sections:
- Prize configuration within raffle creation/editing.
- Prize claims and delivery queue.
- Physical prize fulfillment details and confirmation.
- Digital entitlement inventory/assignment/delivery.
- Points wallet lookup and ledger history.
- Grant points (user, amount, reason, review, confirm).
- Points conversion settings (rate, currency, minimum, fees).
- Payout methods management.
- Redemption requests (review, approve, reject, processing, paid confirmation).
- Audit log and retry of failed winner notifications.

All admin actions must verify admin authorization server-side, not only hide buttons.

## 11. Proposed data model (design only; no migration applied)

Logical tables/entities:
- `raffle_prizes`: prize type, title, description, quantity, configured award, and raffle linkage.
- `winner_prize_entitlements`: immutable winner/prize snapshot, winner, ticket, draw, and fulfillment status.
- `prize_claims`: winner-submitted claim data and claim state.
- `prize_deliveries`: delivery actor, method, timestamps, status, notes, proof/reference.
- `digital_prize_inventory`: protected digital entitlements/codes and availability/assignment state.
- `points_wallets`: per-user points wallet summary/cache if needed.
- `points_ledger`: immutable points accounting journal.
- `points_redemption_settings`: current admin-configured rate, currency, minimum, and fees.
- `payout_methods`: configured payout methods and instructions.
- `points_redemption_requests`: request snapshots, points hold, monetary calculation, payout details, and state.
- `payout_records`: final payment confirmation and transaction reference.
- `admin_reward_grants`: admin-granted points metadata and reason (may also be represented by ledger source metadata).

The exact schema, indexes, foreign keys, migration order, and compatibility with the deployed D1 schema must be reviewed before implementation. These names are logical design names, not a claim that tables already exist.

## 12. Security, audit, and reliability requirements

- Keep points ledger entries immutable; use compensating entries for corrections.
- Use database constraints and atomic D1 batches/transactions for balance holds, releases, credits, and payment finalization.
- Add unique idempotency keys and source-reference constraints to prevent duplicate awards, holds, releases, and payouts.
- Revalidate ownership, raffle status, winner status, and admin authorization on every callback.
- Treat Telegram callbacks as untrusted input.
- Avoid logging private claim details, payout account details, or digital prize codes.
- Use least-privilege admin access and record actor, action, timestamp, target, and reason.
- Notifications are retriable and separate from financial state changes; retrying a message must never repeat a credit, delivery, or payment.
- Preserve existing raffle draw, ticket purchase, winner history, and notification behavior.
- Do not mix test participants/tickets with production prizes, points, or payouts.

## 13. Implementation phases

1. **Schema and compatibility review:** inspect current D1 schema and existing raffle/winner/notification tables; prepare migration plan and backup/rollback strategy.
2. **Prize definitions and winner entitlements:** support prize types and immutable winner award snapshots.
3. **Claims and fulfillment:** physical and digital claim/delivery flows, admin queue, and notifications.
4. **Points wallet and ledger:** winner points awards, admin grants, user history, and reconciliation tests.
5. **Redemption and payouts:** settings, payout methods, holds, approval, payment confirmation, rejection, and release.
6. **End-to-end verification:** concurrency, duplicate callbacks, retries, failure recovery, permissions, financial invariants, and Telegram user/admin testing.
7. **Release:** deploy code and apply migrations only after review and explicit release approval; verify production D1 and Worker after deployment.

## 14. Explicit non-goals until separately approved

- Automatic external money transfer or payment-provider integration.
- Automatic delivery of physical goods.
- User-to-user points transfers.
- Spending points on raffle tickets or other purchases.
- Automatic cash-wallet credit in place of external payout.
- Public disclosure of winners' private claim or payout details.

**Implementation gate:** This specification is approved as architecture. Runtime code, D1 migrations, and production changes remain separate implementation steps and must be reviewed and tested before release.

## 15. User-facing manual instruction formatting

When the assistant asks the project owner to perform a manual action outside the bot or repository (for example, configuring a Cloudflare Worker secret, changing a dashboard setting, or running a command on their device):

- Display the actionable instruction text itself in yellow font so it is easy to notice.
- Do not place the instruction inside a yellow box, colored card, or highlighted container.
- Keep explanations, status updates, and other non-actionable text in the normal text color.
- Provide a direct link to the relevant dashboard or resource whenever a reliable direct URL is available.
- Never ask the owner to disclose secret values, passwords, tokens, or private credentials in chat.

This is a communication and handoff convention for assistant-to-owner instructions; it does not prescribe the visual design of the Telegram bot UI.


## 16. Fast manual raffle date/time entry

- Keep the existing graphical calendar picker as the default option.
- Add a button on both sale-start and sale-end date screens to enter the date/time manually.
- Accept the explicit format `YYYY-MM-DD HH:MM AM/PM`, for example `2026-11-25 04:30 PM`.
- Accept AM/PM case-insensitively; validate the calendar date, 12-hour clock (1–12), and minutes (00–59). Convert 12:00 AM to 00:00 and 12:00 PM to 12:00.
- Interpret entered wall-clock time in the raffle's configured Syria timezone (`Asia/Damascus`), then store the corresponding UTC ISO timestamp. Never interpret it using the server timezone or the administrator's device timezone.
- Require the end time to be strictly later than the start time. On invalid input, preserve the current wizard state and explain the required format.
- After a valid start time, proceed directly to end time; after a valid end time, proceed to channel entry or return to review when editing.
- Preserve the current button-based calendar/hour/minute picker, review/edit flow, draft-only creation behavior, and no-publication/no-sales guarantees.
- This is a code-only usability change: no D1 schema migration and no production data mutation.


### 16.1 RTL-friendly manual date formats

- Because Telegram's right-to-left message rendering can visually reorder the year-first sample, accept all of:
  - `YYYY-MM-DD HH:MM AM/PM`
  - `DD-MM-YYYY HH:MM AM/PM`
  - `AM/PM HH:MM DD-MM-YYYY` (the visual/input order shown in RTL clients)
- The parser must use digit classes such as `[0-9]` and must be covered by tests for each accepted order, including 12 AM, 12 PM, invalid dates, and start/end ordering.
- Show the day-first and AM/PM-first examples in the admin prompt so the administrator can copy the order that appears naturally in Telegram.


### 16.2 Separate manual date and time entry (preferred fallback)

- Manual entry must be a two-message flow to avoid Telegram RTL reordering of mixed date/time strings.
- First prompt requests only the date in `DD-MM-YYYY` (accept `YYYY-MM-DD` too); validate the actual calendar date.
- Second prompt requests only the time in `HH:MM AM/PM` (accept `HH:MM` 24-hour time too); validate hour and minute ranges.
- Convert the combined local wall-clock date/time using `Asia/Damascus` and store UTC ISO timestamps.
- Validate that sale end is strictly after sale start. Invalid input must retain the current wizard stage and allow correction.
- Include an explicit cancel-manual-entry action and preserve the existing calendar picker as fallback.

## 17. Published raffle editing and full announcement controls

### 17.1 Editing published raffles before the draw

- Add an explicit Edit raffle admin section for draft and published raffles, provided no finalized draw exists.
- Use the same step-by-step Telegram wizard pattern as raffle creation: one field per step, with Back, Cancel, Retry, Review, and Confirm.
- Editable fields: title and description; ticket price; total ticket cap and per-user cap; sale start and end timestamps (separate date and time inputs, Syria timezone, AM/PM support); publication channel; winner selection mode; prize definitions, rank/title/type/description, and winner count; announcement template and each announcement visibility toggle.
- Preserve raffle ID, all existing ticket rows, ticket numbers, purchase timestamps, payment/points ledger references, participant identities, and purchase history.
- Never silently delete, renumber, invalidate, or reprice already purchased tickets.
- If the new total ticket cap is below tickets already sold, reject the change and explain the minimum allowed cap.
- If the new per-user cap is below any participant's already purchased quantity, reject the change.
- A ticket-price change applies only to future purchases. Existing purchase records and their paid amounts remain unchanged; pause sales while reviewing and confirming a price change, and clearly show the effective-from time.
- Do not allow a sale end time earlier than now while sales are open, or earlier than the sale start.
- Changing channel or announcement content must not duplicate posts. Store the new announcement preview and require explicit admin confirmation; edit the existing channel post when Telegram permits, otherwise publish one replacement and record the prior message ID as superseded.
- Prize edits must preserve existing inventory and fulfillment references. Do not delete a prize/code already assigned, claimed, delivered, or referenced by a winner. Reject incompatible prize type changes. For digital prizes, require sufficient unassigned inventory for the revised winner count; never reuse an assigned code.
- A published raffle with purchases may change prize count only before draw and only when inventory and ticket/winner constraints validate. Changes must be audited with old/new values and admin actor.
- Once a draw is finalized (drawn or a finalized draw record exists), freeze all outcome-affecting fields. Only non-outcome administrative metadata and announcement visibility/template may be edited through a separate audited path; never rewrite winners or entitlements.
- Require a review screen showing current value, proposed value, affected purchases/tickets, and any sales pause before confirmation.
- Apply a confirmed edit atomically where possible; use optimistic status checks and idempotency keys to prevent stale or duplicate callbacks.

### 17.2 Full per-element announcement visibility controls

- Provide a dedicated Announcement appearance and visibility admin screen for every raffle, not only drafts.
- Every supported announcement element has its own independent enabled/disabled toggle: title; description; prizes heading and prize list; ticket price; total ticket limit; per-user ticket limit; participant count; tickets sold; multiple-ticket buyer count; selection method; sale start date/time; sale end date/time; channel call-to-action / bot link; custom footer / additional text.
- Keep the custom announcement template editor, but validate available placeholders and ensure disabled elements cannot leak into the rendered output through a custom template.
- Add Enable all, Disable all, and Restore defaults controls, while retaining individual toggles.
- Show enabled/disabled state next to every item and provide an accurate preview using the exact current raffle data.
- Changes to announcement visibility must not alter ticket sales, raffle status, prize entitlements, or draw state.
- For already published announcements, require explicit preview and confirmation before updating the channel message. Record update time, actor, message ID, and previous/new rendered content hash.
- Do not expose private participant details, Telegram IDs, payment data, or digital prize codes in public announcements.
- If Telegram cannot edit the original post, clearly report the limitation and ask for confirmation before sending a replacement post; avoid duplicate posts on retries.

### 17.3 Audit, safety, and release

- Record every edit and visibility change with raffle ID, admin ID, timestamp, field, previous value, new value, and reason where relevant.
- Validate all fields server-side on every callback; never rely on hidden buttons for authorization.
- Add tests for preservation of purchased tickets, cap validation, price snapshot behavior, prize/code inventory safety, duplicate callback handling, concurrent edits, announcement preview rendering, and finalized-draw immutability.
- Review D1 schema before creating migrations. Any required migration must be additive and backward-compatible, with a documented rollback/forward-repair plan.
- Never modify production raffle rows or apply production migrations as part of code deployment without explicit approval.
- Release code through a pull request, pass CI, merge, then verify the Worker deployment and runtime compatibility.


## 18. Communication and manual-action instructions

- When the assistant asks the project owner to perform a manual action, highlight the instruction text itself in yellow so it is easy to notice.
- Do not place the instruction inside a yellow box, colored card, or highlighted container. Apply yellow color only to the actual action sentence or steps.
- Keep ordinary explanations and status updates in normal text; do not color the whole response.
- Include a direct link beside the instruction whenever a relevant settings page, repository page, or deployment page exists.
- Give only the minimum manual steps needed, and do not ask the owner to repeat actions already confirmed.

### 17.4 Announcement control implementation notes

- Store the custom template, footer, and independent visibility map in a versioned JSON envelope inside the existing `raffles.announcement_template` TEXT field. This is backward-compatible with existing plain-text templates and does not require a D1 schema migration.
- Visibility keys: title, description, prizes, ticket_price, total_limit, per_user_limit, participants, tickets_sold, multi, selection, starts, ends, cta, footer.
- A visibility change is staged and audited. The administrator must preview the exact rendered announcement and explicitly confirm before editing a published channel post.
- When Telegram cannot edit the original channel post, do not silently publish a replacement; report the failure and leave the original post untouched.
- Editing a published raffle's data or prize details must also stage the public announcement update; never refresh the channel post automatically before preview and confirmation.
