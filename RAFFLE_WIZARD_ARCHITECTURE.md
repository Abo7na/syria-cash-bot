# Raffle wizard: date and time input

## Goal

Replace manual ISO-8601 entry for raffle sale start and end times with a guided Telegram inline-keyboard flow. The administrator must not need to type timestamps or know UTC offsets.

## Administrator flow

For both **sale start** and **sale end**, collect the value in separate steps:

1. **Choose date** using an inline calendar with previous/next month controls and selectable day buttons.
2. **Choose hour** using a 24-hour inline keyboard.
3. **Choose minutes** using minute buttons in five-minute increments.
4. **Review** the selected date and time in the configured local timezone, currently `Asia/Damascus`.
5. Allow going back to the calendar/hour/minute step and changing the value before continuing.

The wizard remains stateful and sequential: one value per step, with Back, Cancel, and Keep-current-value behavior where applicable. The review screen must show both start and end values in a human-readable local format.

## Time handling and validation

- Treat administrator selections as local wall-clock time in `Asia/Damascus`.
- Convert the selected local date/time to a UTC ISO-8601 timestamp only at the boundary where the wizard stores its draft.
- Keep the existing database representation (`starts_at` and `ends_at`) as UTC ISO strings. No schema migration is required.
- Reject invalid calendar dates and impossible local times.
- Enforce that sale end is strictly later than sale start. If an end selection is too early, return the administrator to the end-date/time picker without losing the selected start.
- Display the timezone label explicitly (e.g. **توقيت سوريا — Asia/Damascus**) to prevent ambiguity.
- Preserve the existing server-side validation at final confirmation; UI validation is not a substitute for it.

## Compatibility and safety

- Do not change purchase-window comparisons, raffle publication, draw eligibility, or the database schema.
- Existing draft records retain their stored UTC timestamps.
- Editing start/end from the review screen must open the same guided picker and return to review after completion.
- Old or unexpected text input while a date/time picker is active must not be interpreted as an ISO timestamp or silently advance the wizard.
- Keep all other raffle creation fields and their current sequential button-driven flow unchanged.

## Acceptance checks

- An administrator can create a raffle without typing an ISO timestamp.
- Start and end can be selected using Telegram buttons only.
- The review screen shows the correct Syria-local date/time and timezone.
- The stored UTC value round-trips to the same selected local time.
- End-before-start is rejected and the administrator can correct it.
- Back, Cancel, and edit-from-review preserve the draft correctly.
- Existing sales-window and purchase checks continue to use the UTC values unchanged.
