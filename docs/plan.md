# DT-CRM — Implementation plan v1

Status: draft for owner review · 2026-12-24
Inputs: `docs/spec.md`, `docs/parity-checklist.md`, `CLAUDE.md`.

Each phase ends with something the owner can open and try on the dev server.
Every task ships with tests; a parity-checklist item is ticked only when built
and checked. Estimates are working days for one developer working with Claude
Code, and include tests.

## Cut-over sprint (owner decision, 2026-12-24)

GoHighLevel ends on **2026-12-31** and cannot be extended. The full plan below
stays the target; this sprint delivers what the team needs to keep working on
day one without GoHighLevel. Stack: the recommendations below, adopted to save
time (can be revisited).

| Day | Date | Deliver |
|---|---|---|
| 1 | Dec 24 | Phase 0 core: app, compose stack, auth + roles, RTL shell, visibility layer |
| 2 | Dec 25 | WhatsApp: numbers by QR, webhook ingest, inbox (text/media), routing by number, owner alert, connection alert |
| 3 | Dec 26 | Contacts + owner/followers + custom fields; work items (5 types, today's stages), Kanban, assignment queue, complaint assignment |
| 4 | Dec 27 | Templates (quick replies), complaint + sales-request + VIP + inquiry forms, intake + assignment notifications; importer for contacts and active (90-day) items from GoHighLevel CSV exports |
| 5 | Dec 28 | Deploy on the production VPS, backups on, full import dry run, fixes |
| 6 | Dec 29 | Pilot: one employee, one number |
| 7 | Dec 30–31 | Cut-over number by number; training; GoHighLevel read-only until it ends |

**After cut-over (January, in this order):** auto-reply menu, ratings and Google
review, campaigns from the promotion number, automation editor UI (sprint
automations are code-defined but use settings for people/numbers), archive
import of older records, remaining settings screens, Phase 7 hardening.

**Data backup:** structure + 20 workflow definitions saved to the owner's Drive
(2026-12-24). Contacts and opportunities via GoHighLevel's own CSV export (owner).
Messages (~1.23M) are not exported through the API; history stays on the phones
and is re-synced by GOWA.

## Proposed stack choices (confirm before Phase 0)

The open choices in `CLAUDE.md`, with a recommendation each:

| Choice | Recommendation | Why |
|---|---|---|
| ORM / migrations | Drizzle ORM | Typed SQL close to Postgres; easy to add Row-Level Security policies and raw SQL where needed |
| Auth | Better Auth (email + password, sessions in Postgres) | Self-hosted, no external service, roles stored in our own tables |
| UI components | shadcn/ui (Radix) + Tailwind, `dir="rtl"` | Owned code we can adapt for RTL and Arabic typography |
| i18n | next-intl, Arabic default | Per-user locale, ICU plurals for Arabic |
| Queue / jobs | BullMQ on Redis | Delayed jobs, rate limits per number, retries, repeatable jobs |
| Realtime inbox | Server-Sent Events from the app | One-way push is enough; simpler than WebSockets behind Caddy |
| File storage | Local disk volume behind an interface (S3-compatible later) | Included in the same backup job |
| Tests | Vitest (unit/integration against a real Postgres in Docker), Playwright (end-to-end, RTL) | |

## Phase 0 — Foundations · 5 days

- Next.js + TypeScript app skeleton; lint, format, Vitest, Playwright, CI.
- `docker-compose.yml`: app, worker, Postgres, Redis, GOWA, Caddy;
  arm64 + amd64; `.env.example`; no public ports except Caddy.
- Auth, users, roles (admin / manager / agent), areas; audit log table.
- Arabic-first RTL shell: navigation, layout, typography, English toggle.
- Visibility foundation: scoped data-access layer + Postgres RLS policies, with
  tests proving an agent cannot read another agent's contact.
- Backups: nightly `pg_dump` + files to off-server storage; restore script.

**Demo:** log in as admin and as agent on the dev server; RTL shell; backup and
restore run.

## Phase 1 — WhatsApp core · 9 days

- Messaging abstraction (`lib/messaging`) + GOWA adapter; contract tests with
  recorded GOWA payloads.
- Numbers admin: add number, show QR, link/unlink, type (sales / CS /
  promotion), owner.
- Webhook ingest per device with HMAC check, idempotent, stored messages and
  media; delivery/read status.
- Inbox: conversation list (mine / following / unassigned / by number),
  thread view, send text/media/voice, internal notes, realtime updates (< 3 s).
- Routing rules 1–4 (spec §3) and the owner alert.
- Connection monitoring + alerts (spec §3) **[improvement]**.

**Demo:** link a test number, chat both ways, routing to owner, disconnect alert.

## Phase 2 — Contacts and ownership · 6 days

- Contacts with standard fields, custom-field engine (all types incl. files),
  tags, owner + followers.
- Contact page: timeline (messages, notes, changes, files), quick actions.
- Search (name, phone, tag, reference), duplicate detection + merge.
- Assignment log + notifications; bulk reassignment.

**Demo:** contact page with custom fields, follower visibility, reassignment.

## Phase 3 — Work items · 9 days

- Work-item types configured in admin: fields, stages, statuses, required
  reasons (lost / abandoned).
- Default types seeded: sales request, VIP, inquiry, refund, complaint
  (spec §5.1) with today's names.
- Kanban per type (drag and drop), list view, "my work", filters, saved views.
- Assignment queue (spec §5.2); complaint assignment and watchers (§5.3).
- Files on work items, tasks, in-app notifications.
- Archive state, archive rules, reopen (spec §11.1).

**Demo:** run a sales request and a complaint end to end by hand.

## Phase 4 — Templates and forms · 6 days

- Templates AR/EN with variables and attachments; quick-insert in the inbox.
- Public form builder: field mapping, file upload, AR/EN, spam protection,
  personal pre-filled links; submissions create/update contact and work item.
- Rebuild the 7 forms.

**Demo:** fill the complaint form from a phone; complaint appears assigned.

## Phase 5 — Automation engine and processes · 12 days

- Engine: triggers (contact created, message received, form submitted, stage /
  status / owner changed, tag added, link clicked, schedule), conditions,
  actions (send template, assign, add follower, tag, create/move work item,
  set field, note, notify, wait, go to, webhook), working-hours windows,
  re-entry rules; run log per contact.
- Sending queue: per-number rate limits, random delays, daily caps.
- Auto-reply menu as an editable tree (AR/EN, `*` / `#`, waits, stop on agent
  reply).
- Rebuild the six processes (spec §6.1–6.5, §6.7) as default automations,
  mapped row by row to the parity checklist.
- Campaigns (spec §6.6) from the promotion number, opt-out, report.

**Demo:** the full parity list of workflows runs on the dev server.

## Phase 6 — Migration · 6 days

- Importer from the GoHighLevel API: users, contacts, custom fields, tags,
  owners/followers, opportunities → work items (active vs. archived, 90 days),
  notes, tasks, files where available.
- Dry run on a copy, with a reconciliation report (counts per type and status).
- Pre-cutover review lists per employee.
- Template and menu texts imported from the current workflows.

**Demo:** full import on the dev server; numbers reconcile with GoHighLevel.

## Phase 7 — Experience and hardening · 6 days

- Arabic copy pass with the owner; first-login tour per role; how-tos for the
  10 most common jobs.
- Performance at 50k contacts / 150k work items; inbox latency check.
- Security review (visibility, uploads, webhooks, rate limits); restore test.
- Walk the whole parity checklist with the owner.

**Demo:** owner signs off the parity checklist on the dev server.

## Phase 8 — Production, pilot and cut-over · ~3 weeks calendar

1. Production server (Hostinger KVM 2), hardened, backups verified.
2. Final import; pilot: one employee, one number, one week.
3. Parallel run, then cut-over number by number (unlink from GoHighLevel app,
   link to GOWA, history sync).
4. Training per role; daily check-ins for two weeks; fix list.
5. GoHighLevel kept read-only for one month, then cancelled after a final
   export.

## Totals

| | Days |
|---|---|
| Phases 0–7 (build) | ~59 working days ≈ 12 weeks |
| Phase 8 (rollout) | ~3 weeks calendar |

The earlier "3–5 weeks" estimate assumed a much simpler CRM; the inventory
(36 workflows, 9 pipelines, 60 fields, 4–5 numbers, 58k records) sets this one.
Phase 2 items in the spec (§13) are not included.

## Dependencies on the owner

- Before Phase 0: confirm the stack choices above; Oracle account + allowed
  domain for the dev server.
- Phase 1: a spare WhatsApp number for testing (not a client number).
- Phase 7: time for the Arabic copy pass and the checklist walkthrough.
- Phase 8: client availability for pilot, training and cut-over dates.

## Risks

| Risk | Effect | Mitigation |
|---|---|---|
| WhatsApp ban (esp. campaigns) | Number lost | Separate promotion number, caps, opt-out; client accepted the risk |
| WhatsApp protocol change breaks GOWA | Messages stop until update | Connection monitoring, pinned GOWA version, quick upgrade path, adapter layer |
| GoHighLevel API limits during import | Slow migration | Paged import with resume; start dry runs early |
| Scope growth | Delay | Parity checklist is the scope; new requests go to Phase 2 list |
| Free dev server limits | Slow dev env | Production-sized test before cut-over on the paid server |
