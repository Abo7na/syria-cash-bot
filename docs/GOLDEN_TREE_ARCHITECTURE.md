# Golden Tree — Game Architecture & Implementation Reference

**Project:** Syria Cash  
**Game ID:** `golden_tree`  
**Document version:** 1.1  
**Status:** Authoritative implementation reference  
**Primary UI reference:** User-provided mobile screenshots of Golden Tree on games.ichancy.com  
**Applies to:** UI, game rules, API, points accounting, administration, QA and future changes

> This document describes the intended product and implementation boundaries. The screenshots are visual/interaction references, not permission to copy proprietary artwork or branding. Use original SVG artwork and the Syria Cash visual identity.

## 1. Non-negotiable project constraints

1. Use the existing Cloudflare Worker and the existing D1 database `syria_cash_v4_db`. Never create a separate database for this game.
2. Do not introduce daily free spins, free rounds, welcome spins or other complimentary spin mechanics.
3. All paid actions and outcomes must be validated and settled on the server. The browser must never decide or submit a winning result.
4. Do not change unrelated Syria Cash features, user balances, points rules or database structures while doing a visual-only task.
5. Avoid unnecessary polling, repeated D1 reads and additional scheduled jobs. Load game state when the game opens or after a user action.
6. Keep the game responsive on Telegram Android WebView and regular mobile browsers.
7. Keep jackpot displays hidden unless a real, funded, server-calculated jackpot feature is implemented and explicitly approved.
8. Keep any control hidden until its exact behavior and accounting are implemented and approved (for example the unresolved x2 control).
9. Never invent payout values, odds, multipliers or jackpot amounts. The admin-configured values and server response are the source of truth.

## 2. Product overview

Golden Tree is a five-reel, three-row fruit-themed slot game. Its visual language is a premium purple casino cabinet with gold borders, glossy symbols, a large central spin control and a dedicated paid Bonus purchase dialog.

The game is reached from the Telegram Games menu and the Games Hub. It has its own WebApp route and its own help/rules content.

## 3. Screen architecture

### 3.1 Main game screen

Build the mobile screen in this order:

1. **Game header:** GOLDEN TREE title/logo centered, with a clear close/back action.
2. **Reel cabinet:** five vertical reels, each showing three symbol cells (5 × 3). Use consistent reel widths, gold outlines, dark-purple cell backgrounds and contained symbol artwork.
3. **Last win/result area:** show the most recent settled win only when relevant. Do not display fabricated jackpot counters.
4. **Bet selector:** render only the bet values returned by the server. Current UI may offer the configured values (for example 30, 40, 50, 75 and 100); never hard-code a value that the server does not authorize.
5. **Spin control:** one prominent central circular button. Disable it while a spin is pending, when the balance is insufficient, or when the game is disabled.
6. **Secondary controls:** sound toggle and other fully implemented controls. Do not show inert or misleading buttons.
7. **Balance/status footer:** show the user's actual points balance and concise status feedback.

The reel cabinet must dominate the first screen. Avoid oversized empty areas, horizontal overflow, clipped controls and excessively tall symbol artwork.

### 3.2 Help / paytable screen

Use a scrollable help screen with the same header and a fixed, accessible bottom navigation/action area. Organize content into readable sections:

- Symbol paytable cards with artwork, name and configured payouts.
- Wild explanation and its multipliers.
- The two distinct Scatter symbols and their different rules.
- Payline diagrams, numbered and explained.
- Paid Bonus purchase explanation.
- A single clear Play/Back action.

Do not put paytable text inside tiny unreadable cards. Use a two-column card layout on mobile where practical, with full-width cards for long explanations.

### 3.3 Bonus purchase dialog

The dialog overlays and dims the main game. It must include:

- A clear **BUY BONUS** title.
- Four distinct purchase choices matching the supplied reference composition: one Wild, two Wilds, three Wilds, and a mystery/hidden-symbol style option.
- Each option shows its configured price and the exact bonus entitlement.
- A bet amount stepper with minus and plus controls.
- A clear purchase/confirm button and close action.
- A final confirmation before points are deducted if the purchase amount is material or easy to mis-tap.

The package price and spin count must come from the server-approved package configuration. The selected bet is stored as the bonus round's bet basis; the browser cannot override package price or spin count. The UI must not invent a multiplier or calculate a different amount from the server.

Bonus rounds are paid purchases only. Do not add free spins.

## 4. Symbols and game rules

### 4.1 Symbol family

Use original, optimized SVG artwork for the symbol set represented in the screenshots:

- Lemon
- Cherries
- Orange
- Plum
- Grapes
- Watermelon
- Bell
- Red seven
- Dollar Scatter
- Star Scatter
- Golden Tree Wild

Keep the artwork visually consistent in lighting, outline, scale and rendering quality. Use SVG or optimized local assets; do not download remote images during each spin.

### 4.2 Golden Tree Wild

- The Golden Tree is the Wild symbol.
- It substitutes for eligible regular symbols to complete a winning combination.
- It does not substitute for Scatter symbols.
- Multipliers such as ×2, ×3 and ×5 must be applied only according to the active server-side game configuration and the documented rule set.
- A Wild multiplier must not be applied twice to the same winning combination.

### 4.3 Scatter symbols

There are two distinct Scatter symbols and their behavior must remain separate:

- **Star Scatter:** the help screen describes its eligible reel positions as reels 1, 3 and 5. Preserve this rule only if it matches the active server implementation/configuration.
- **Dollar Scatter:** it has its own scatter payout/trigger rule and must not be treated as the star Scatter.

Scatter symbols are excluded from Wild substitution. Do not merge the two Scatter types into one symbol or one payout rule.

### 4.4 Paylines and wins

- The reference shows numbered payline diagrams (at least lines 1–10). Each diagram must accurately represent the corresponding server-defined row positions across the five reels.
- A win is evaluated from the server's payline definitions and symbol rules.
- The UI highlights the actual winning line(s) and the symbols participating in the win.
- Payouts are read from the current configured paytable. Screenshots contain illustrative FUN amounts; they are not production payout settings.
- Define and test how multiple simultaneous winning lines are accumulated. Do not double-count the same line or apply a multiplier more than once.

## 5. Bet and Bonus configuration

- The server provides the allowed bet values.
- The selected bet must be one of those values.
- The spin cost is exactly the selected bet unless a separately approved, explicit fee exists.
- Four Bonus packages (`wild1`, `wild2`, `wild3`, `mystery`) are configured and validated server-side; each package has its own price and paid-spin count.
- Bonus purchase must check balance, deduct points once, create a durable bonus session and return the resulting state.
- Bonus spins consume the purchased entitlement only. They are not free daily spins.
- Reject stale, duplicated or replayed requests using an idempotency/unique operation key.

## 6. Server and API architecture

The browser is an untrusted presentation layer. The Worker owns authentication, configuration, randomness, game evaluation and accounting.

Expected route responsibilities:

| Route | Responsibility |
|---|---|
| `GET /golden-tree` | Serve the game only when enabled |
| `POST /golden-tree/state` | Authenticate Telegram WebApp data and return balance, allowed bets, game config and current bonus state |
| `POST /golden-tree/spin` | Validate bet, debit points, generate reels, evaluate paylines and settle payout atomically/idempotently |
| `POST /golden-tree/bonus-buy` | Validate package ID and bet, debit that package's configured price and create the configured paid bonus-spin entitlement |
| `POST /golden-tree/bonus-spin` | Consume one purchased bonus spin and settle its result |

All POST routes must:
- Verify Telegram WebApp `initData` server-side using the bot token.
- Resolve the authenticated Telegram user from the verified data; never trust a client-supplied user ID.
- Validate numeric inputs, allowed bets, game enabled state and balance.
- Return structured errors without exposing secrets or internal SQL.
- Prevent replay/double settlement.
- Avoid trusting client-supplied reels, winning lines, payouts or balance values.

### 6.1 Spin settlement sequence

1. Verify Telegram identity and user eligibility.
2. Read the enabled flag and authoritative game configuration.
3. Validate the selected bet and sufficient points.
4. Claim an idempotency key / create a pending operation.
5. Generate the reel outcome on the Worker using a secure server-side random source.
6. Evaluate Wild, Scatter and paylines on the Worker.
7. Calculate the payout from the configured paytable.
8. Debit the bet and credit any payout using the existing points ledger/accounting mechanism, with atomic or recoverable idempotent semantics.
9. Persist the spin result and final balance.
10. Return the settled result for animation and display.

A failed request must not leave the user charged without a recoverable operation record. A retried request must not charge or pay twice.

## 7. Existing D1 data boundary

Use the existing game tables already present in the project:

- `golden_tree_spins`
- `golden_tree_bonus_sessions`

Use the existing Syria Cash points account and ledger infrastructure for all point movements. Do not create a second balance system.

Before any schema change:
1. Inspect the live schema and current migration history.
2. Explain why the change is necessary.
3. Prefer additive, backward-compatible changes.
4. Do not run destructive migrations or recreate the database.

Recommended data responsibilities:

- Spin record: user, bet, outcome/result payload, payout, status, idempotency reference and timestamp.
- Bonus session: user, purchased package, bet basis, remaining paid spins, status and timestamps.
- Points ledger: authoritative debit/credit record with a unique source/idempotency reference.

Do not store redundant balance snapshots as a second source of truth.

## 8. Admin panel

The admin panel must provide controls for:

- Enable/disable Golden Tree.
- Configure allowed bet values.
- Manage symbol paytable values.
- Manage Wild multiplier settings.
- Configure the two Scatter rules separately.
- Configure payline patterns and validate their shape.
- Manage all four Bonus packages (`wild1`, `wild2`, `wild3`, `mystery`), each with an independent price and paid-spin entitlement.
- View recent spins and bonus purchases.
- View point debits, payouts and net game movement using the existing ledger.
- View errors/failed settlements and safely reconcile pending operations.

Every configuration write must be validated, authenticated, logged and applied to server-side game logic. The player must never see internal probability weights or administrative notes unless explicitly intended.

Do not add a probability editor or alter odds casually. Any odds/RTP change requires a documented review, explicit admin authorization and tests demonstrating the configured behavior. A visual change must never silently change probabilities or payout economics.

## 9. Animation, sound and performance

- Animate reels only after the server has accepted the spin; reveal the exact server-returned outcome.
- Use a short stagger between reels, a restrained win highlight and a clear bonus transition.
- Provide a sound toggle and respect browser/Telegram audio restrictions.
- Never delay balance settlement until an animation finishes.
- Avoid continuous polling. Refresh state after a completed action and when the page is opened/resumed where necessary.
- Keep assets local and compressed; avoid large base64 images in the main JavaScript.
- Prevent duplicate taps during network requests and provide retry-safe feedback.

## 10. Accessibility and responsive behavior

- Design mobile-first for a 360–430 px viewport.
- Keep all primary controls reachable without horizontal scrolling.
- Ensure buttons have touch-friendly hit areas and visible disabled/loading states.
- Maintain readable contrast for white/gold text on purple backgrounds.
- Support reduced-motion preferences where possible.
- Keep the help/paytable scrollable without hiding the Play/Back action.

## 11. Security and fairness

- Server-side randomness and settlement are mandatory.
- Never accept client-generated outcomes or client-computed payouts.
- Enforce game enable/disable on every relevant API route, not only in the page route.
- Apply per-user and global abuse controls appropriate to the existing Worker architecture.
- Use prepared D1 statements and strict input validation.
- Log game operations without logging bot tokens, Telegram initData or other secrets.
- Keep all point movements auditable and idempotent.
- Do not claim a particular RTP, win rate or fairness certification unless it has been calculated, tested and documented.

## 12. Acceptance checklist for every change

A change is not complete until the relevant items below are verified:

### Visual
- [ ] Five reels and three rows render correctly on a small Android screen.
- [ ] Symbol artwork is consistent and not stretched or clipped.
- [ ] Bet selector, spin button, balance and result are visible and usable.
- [ ] Help/paytable explains Wild, both Scatter symbols and paylines.
- [ ] Bonus dialog shows all four configured packages, prices and exact paid-spin entitlements.\n- [ ] Admin can independently configure the price and spin count for each package.\n- [ ] Buying a package deducts its configured price exactly once and creates exactly its configured number of paid bonus spins.
- [ ] No placeholder jackpot values or inert controls are visible.

### Functional
- [ ] Disabled game cannot be opened or played through direct API calls.
- [ ] Only server-provided bets can be selected.
- [ ] Insufficient balance is rejected without deduction.
- [ ] A paid spin debits exactly once.
- [ ] Winning payout is calculated and credited exactly once.
- [ ] Wild and both Scatter rules match the configured server logic.
- [ ] Bonus purchase debits exactly once and creates the correct entitlement.
- [ ] Bonus spin consumes exactly one purchased spin.
- [ ] Repeated/replayed requests cannot duplicate a debit or payout.
- [ ] Balance and history agree with the existing points ledger.

### Operations
- [ ] Existing D1 database is used; no duplicate database is created.
- [ ] No free-spin mechanic has been introduced.
- [ ] No unrelated feature, balance or points rule was changed.
- [ ] No new polling loop or scheduled job was added without need.
- [ ] JavaScript/static checks pass.
- [ ] Telegram WebApp and deployed Cloudflare runtime are tested before claiming live success.

## 13. Change control

For every future Golden Tree task:

1. Read this document first.
2. Identify the exact section affected.
3. Inspect the current implementation before editing.
4. State whether the change is visual-only, logic, accounting, schema or admin.
5. Preserve all unrelated behavior.
6. Update this document whenever an approved feature/rule changes.
7. Run static checks and focused tests.
8. Report clearly what was changed, merged, deployed and actually tested. Never describe a merge as a verified production deployment.
