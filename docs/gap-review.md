# Gap review — 2026-12-25

What exists, what is missing, against `CLAUDE.md` scope, `docs/spec.md` and
`docs/parity-checklist.md`. Each gap gets its own plan in
`docs/superpowers/plans/` before code (lesson: screens were built one by one
without a whole-function map; settings came out thin).

## Working on production

Inbox (live, LID-safe, history sync), numbers by QR (phone filled
automatically), contacts list/profile, boards and request page, assignment
queue, tasks, templates + picker, forms + public page, automation engine +
editor + starter pack (off), permission matrix (bulk + copy), multi-tenancy,
platform (companies, import, mail), GHL import done (29k contacts, 58k
requests, 1.23M messages).

## Gaps, in cut-over order (GHL ends 2026-12-31)

| # | Gap | Why it blocks cut-over | Plan |
|---|---|---|---|
| 1 | **General settings** incomplete (company data, region/hours, customers & archiving, rating, campaign limits, mail) | "Everything is a setting" (§1a); rating, archiving, hours hard-coded | `2026-12-25-general-settings.md` |
| 2 | **Request types editor** (fields, stages, required reasons, statuses) | Types are seeded in code; office can't rename a stage | next |
| 3 | **Custom contact fields + tags editor** | ~60 fields imported, no screen to manage them | next |
| 4 | **The 6 GHL forms as ready forms** (sales request, VIP, general queries, complaint, review request, file upload) | Only the rating form is pre-built | next |
| 5 | **Promotion campaigns** (promotion number, batches, daily cap, opt-out, hours) | Two live GHL drip workflows | after 1 (uses its limits) |
| 6 | **Bulk reassignment** when an employee leaves; assignment log view | Two live GHL workflows | |
| 7 | **Template attachments** (image/PDF) | Used in current messages | |
| 8 | **Contacts:** merge, import by template, smart lists — verify, then build what is missing | In scope list | |
| 9 | **Notification preferences** (in-app / WhatsApp per user), push on phones | Settings checklist | |
| 10 | **Reports** (basic counts by type/stage/employee) | In scope; manager reports are phase 2 | |

## After cut-over

2FA, device sign-out, login log · API + outgoing webhooks · monthly restore
test of backups · first-login tour and how-to videos (§1a) · phase-2 items
(§13).

## Deferred by decision

Numbered auto-reply menu (CLAUDE.md "Not now"), calendar/appointments.
