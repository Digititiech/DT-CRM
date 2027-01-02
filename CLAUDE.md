# DT-CRM — Project Memory

Read this file first in every session. It records decisions already made; do not
re-open them unless the owner asks.

## What this is

A lightweight, self-hosted CRM built around WhatsApp, made for one client
(Gulf region, Arabic-speaking team) who is leaving GoHighLevel and its in-app
"WhatsApp WebApp" (QR-linked WhatsApp). Goal: the team keeps working the way it
does today, on its own number, without GoHighLevel's subscription.
**Multi-tenant (decision, owner, 2026-12-24):** build it as a platform for many
companies. Every business table carries a company (tenant) id and RLS isolates
companies. Phase 1: the platform admin creates each company's owner account by
hand (no self sign-up).

## Owner's scope decisions (2026-12-24)

Roles: platform admin (everything) · platform staff (by platform permissions) ·
company admin (company-wide, above employee) · employee (by granted permissions).
**(owner, 2026-12-25):** a company manager has ALL company settings (employees,
automation, workflows, everything): the old in-between "manager" role is folded
into company admin (migration 0014); GHL "admin" users import as company admins.
Separate permissions for: see all contacts vs own/followed only (a per-user
switch, e.g. accounts staff), export, delete.
Permissions UI (owner, 2026-12-24): a matrix listing EVERY feature of the app,
each set to hidden / read / write per employee (role presets allowed); the
company admin switches each on or off. New features must be added to this
matrix. Platform admin/staff can switch into any company from inside the app
(clearly bannered, every action audited). A per-company feature matrix
(which features a company has) is built now for future plans.

In scope: number ↔ several employees (routing by number is a built-in rule,
shown and switchable on the automation page); three-pane inbox with reply,
forward, star, scheduled messages; team inbox (unassigned queue, transfer,
collision warning); internal notes with @mentions; DND/opt-out (respected by
every bulk send); contacts with smart lists, tags, custom fields, merge,
delete, archive, import by template, export, history (archived tickets are
reached from the contact's history); tasks + a tasks page (core); form
builder with public links (submission attaches to existing contact or creates
one, by the company's duplicate rule: phone / email / both / allow); simple
automation rules (Trigger → When: one or more conditions, all/any → Then:
actions in order; plus an optional Otherwise branch with its own actions,
decided by owner 2026-12-24; not a visual canvas yet); pipelines with
stages and required reasons on close; rating flow (send request → score →
rating pipeline); message templates; reports; company settings (legal data,
contacts, logo, SMTP); custom fields; API + outgoing webhooks; audit log;
2FA, device sign-out, login log; daily backups with restore tests; UAE PDPL
(consent, delete on request); readable request numbers; AED amounts; web app
for phones with push notifications.

Not now: numbered auto-reply menu, calendar/appointments.

## Required features (v1)

1. WhatsApp linked by QR code (no Meta approval) — view chats, send/receive
   text and media, in real time.
2. Contacts (customers) with tags and custom fields.
3. Team members with roles. **Each agent sees only the contacts assigned to
   them**; admins/owner see everything. Enforced on the server/database, never
   only in the UI.
4. Work items (tickets) by type: configurable fields and stages, Kanban board,
   drag and drop.
5. Message templates (our own, with variables — not Meta-approved templates).
6. Automated messages (triggered and scheduled), sent slowly to avoid bans.
7. Simple task automation (e.g. stage change → send template + create task).
8. Public intake forms → create contact (+ opportunity) and auto-assign.
9. Arabic-first UI, full RTL. English as a secondary locale.

Exact scope is set by the GoHighLevel inventory with the client
(see `docs/spec.md` once written). Do not add features beyond it without asking.

## What the client actually runs (read from GoHighLevel, 2026-12-23)

The client is a domestic-workers recruitment office in Abu Dhabi (UAE).
Scale and shape, not "simple": ~29.5k contacts, ~58k opportunities.

- **WhatsApp:** 4 numbers today, may grow to 5. Each number belongs to a sales
  person; a shared customer-service number also exists. A customer is routed to
  the owner of the number they wrote to; if an owned customer writes to the
  shared number, the CS agent is added as a follower and the owner is notified.
  → Model numbers as first-class (number ↔ owner), plus "owner + followers"
  on contacts. Visibility = owner, followers, managers.
- **9 pipelines, all in use; old records may be archived:** Call Center, Sales
  Manager, VIP Service flow, Refunds, Notes & Complaints, Sales/Admin/General
  Complain, Client With Owner and Follower.
- **~60 custom fields**, incl. 6 file-upload fields (sponsor/worker documents,
  transfer slips, refund papers) → file storage + backups are core, not extra.
- **13 forms** (4 are duplicates): sales request, VIP, general queries,
  complaint, sales-rep rating, review request, file upload, etc.
- **36 live workflows** = 6 processes: new-contact intake; numbered auto-reply
  menu (AR/EN, 1–4, `*` back, `#` main); routing by WhatsApp number; sales
  assignment and won/lost/abandoned handling with required reasons; complaints
  routed by manager to Sales/Admin/General with customer + manager updates;
  post-sale rating → Google review link if good, alert managers if bad.
- Two promotional drip workflows send bulk messages (10 per 5–10 min). This is
  the main ban risk with QR-linked WhatsApp.
- **Decision (owner, 2026-12-23): rebuild ALL current processes and
  automations, including bulk promotion.** The client knows the ban risk and
  accepts it. Improvements are proposed separately and only added when approved.
- **Approved improvements (owner, 2026-12-23):**
  - v1: (a) a dedicated promotion number, separate from sales/CS numbers, with
    daily caps, opt-out keyword and working-hours window; (b) one record per
    request and per complaint moving through stages, instead of copying
    opportunities between pipelines; (c) WhatsApp connection monitoring with
    instant alerts when a number disconnects.
  - Phase 2: per-request government-transaction tracking, slow-reply alerts,
    contract-expiry reminders, manager reports.
- People named inside workflows (assignees, complaint managers) must become
  admin-editable settings, not code.
- Currency: AED (confirmed).
- Pipelines are used as a work-item (ticket) system, not a sales funnel: model
  admin-configurable work-item types with their own fields and stages. The
  "Sales Manager" pipeline is only owner assignment + notification → an
  assignment queue. Complaints are assigned to the customer's owner; admins
  can reassign any complaint. Default assignee for new contacts is a setting.
- 93% of the 58k opportunities are still "open": archive by inactivity, never
  delete (spec §11.1). Active window 90 days; automatic archiving on.
- **Owner priority: the client's experience.** The team must find DT-CRM easier
  than GoHighLevel, and every setting and function they use today must exist
  (spec §1a). `docs/parity-checklist.md` is the acceptance list: keep it
  updated, tick items only when built and checked.

## Architecture decisions

- **WhatsApp layer:** GOWA (`aldinokemal/go-whatsapp-web-multidevice`, MIT,
  Go, built on whatsmeow). Run it unmodified in Docker.
  - Store its sessions in Postgres via `DB_URI` (not the default SQLite), so
    sessions are included in backups and survive moves.
  - Use **per-device webhooks** with an HMAC secret for integration. Do not use
    GOWA's `/ws` hub for agent-facing events: it does not isolate by device.
  - Enable Basic Auth; never expose GOWA publicly without it.
- **Messaging abstraction:** the CRM talks to WhatsApp only through one internal
  module (e.g. `lib/messaging/`) exposing `sendMessage`, `onMessage`, status
  events, etc. GOWA is one adapter. This keeps the option to swap in WuzAPI or
  the official Meta Cloud API later by changing one adapter.
- **App:** Next.js (TypeScript) — UI + API routes.
- **Database:** PostgreSQL on the same server (Docker), internal network only.
- **Per-agent visibility:** enforce in the data layer (scoped queries and/or
  Postgres Row-Level Security). Every query touching contacts, conversations,
  opportunities or tasks must be scoped by the current user's role/assignment.
- **Background jobs:** a queue for automated/scheduled sends with rate limiting
  and random delays (Redis-backed if needed).
- **Reverse proxy:** Caddy with automatic HTTPS.
- **Everything runs with one `docker-compose.yml`** so the stack can move
  between servers with no code changes.

- **Stack (adopted 2026-12-24 for the cut-over sprint):** Drizzle ORM,
  Better Auth, shadcn/ui + Tailwind (RTL), next-intl (Arabic default), BullMQ
  on Redis, Server-Sent Events for the inbox, local-disk file storage behind an
  interface, Vitest + Playwright.
- **GoHighLevel cut-over finished** (owner, 2026-12-30: every customer imported; Google Drive backups linked). Was the deadline: 2026-12-31, no extension. Follow the cut-over
  sprint in `docs/plan.md`; defer anything not in it.

## Hosting

- **Production (2026-12-24): Hostinger KVM 2, Mumbai, Ubuntu 24.04 with Docker,
  VM 2305447, IPv4 189.31.97.95, https://app.dtcrm.cloud** (owner, 2026-12-27; A/AAAA records on
  Hostinger DNS). The old address dtcrm.deshalbm.com only redirects there (deploy/Caddyfile). Installed by `deploy/install.sh` as a Hostinger post-install script;
  `dtcrm-update.timer` pulls main every 5 min and redeploys. Domain lives in
  `deploy/site.env`. No SSH from the agent workspace: manage via git, the Hostinger
  API (Docker Manager lists the `dtcrm` project and its logs) and `/api/health`.
- Oracle: Ampere A1 was out of capacity (2026-12-24); not used.
- Development/staging (old plan): Oracle Cloud Always Free, Ampere A1 (ARM64). Stay within
  the Always Free limits (currently about 2 OCPU / 12 GB total); check the
  tenancy's real limits before creating anything. Oracle now bills overage.
- Production for the client: a paid VPS (Hostinger KVM 2 recommended for 5–6 numbers). Do not run a
  paying client's production on the free tier.
- All images must work on both arm64 and amd64.

## Data and security rules

- **Never commit client data** (GoHighLevel exports, contact lists, chats,
  screenshots of real customers). Those live in a private Google Drive folder.
- Never commit secrets. Use environment variables; keep `.env.example` with
  placeholder values only.
- Postgres and GOWA ports are never exposed to the internet.
- Daily `pg_dump` backup to off-server storage; test restores monthly.
- Snapshot the server before major upgrades.

## WhatsApp risk (tell the client plainly)

QR-linked WhatsApp is unofficial. Numbers can be banned, especially for bulk
messages to people who never wrote first. The client already carries this risk
with their current GoHighLevel app. Mitigate: slow, rate-limited automations;
only message contacts who started a conversation; no cold broadcasts.
Protocol changes can break the connection until GOWA/whatsmeow update.

## Migration from GoHighLevel

- Export contacts and opportunities (CSV) and conversations (third-party export
  tool) **before** the client cancels; GoHighLevel may delete data 90 days after
  termination.
- Workflows, forms and templates do not export: document and rebuild them.
- Chat history can be re-synced from the phone when linking GOWA
  (`WHATSAPP_FULL_HISTORY_SYNC`).
- Unlink the number from the GoHighLevel app before linking it to GOWA.

## How we work

- **Talk to the owner in Arabic** (owner, 2026-12-24), unless he asks otherwise. Code, commits and this file stay in English.

- Plan before code: spec → plan → small tested tasks.
- **Definition of done (owner, 2026-12-28): every new feature or change also updates, in the same work,
  (1) automation: its events, actions and variables; (2) the public API: endpoints, scopes and reference
  (`lib/integrations/reference.ts`); (3) the knowledge base / help center: an Arabic and English explanation;**
  plus the permission and package matrices and tests. Help articles live in `app/src/lib/help/articles/*.ts` (one object per
  article, Arabic + English); `tests/help.test.ts` fails when a feature or a page has no article.
- Write tests with each feature; run them before calling anything done.
- Small, focused commits with clear messages.
- Use the repository's own patterns once they exist; keep this file updated
  when a decision is made or changed.

## Status

- [x] Repository created, project memory written
- [x] GoHighLevel inventory → `docs/spec.md` (draft, open questions in §15)
- [x] Implementation plan → `docs/plan.md` (draft; stack choices to confirm)
- [ ] Oracle Cloud account + dev server (cloud-init: Docker, GOWA, Postgres)
- [x] Day 1: app, auth, RTL shell, RLS visibility, compose stack, CI
- [x] Day 2: messaging abstraction + GOWA adapter, signed webhook ingest with routing rules 1–3, inbox (live), send text/media/notes, numbers by QR, users, default assignee, connection monitor
- [x] Day 3: contacts list/page with custom fields, owner + followers, tickets (5 default types from GHL), Kanban boards, ticket page with required reasons, assignment queue, complaints to owner + category watchers, notifications, nightly archiving
- [x] Day 4: templates, forms; importer built (`app/src/import/ghl.ts`, users/contacts/opportunities/messages, idempotent, resumable); running on production via Platform → Import (started 2026-12-24)
- [x] Multi-tenancy (2026-12-24): company table, company_id + RLS on every table (users too), per-company uniqueness, platform admin/staff, switch company (audited), company feature matrix, per-user permission matrix (lib/permissions/features.ts), importer scoped with --company. 66 tests.
- [ ] Rebuild screens on the approved design (canvas "DT-CRM screens redesign")
  - [x] App shell (rail, platform banner, permission-aware menu)
  - [x] Inbox: three panes, reply, forward, star, scheduled send, team claim/transfer, notes with @mentions, typing warning
  - [x] Tasks: task table + RLS (own/created; managers and the tasks.team permission see all), page with views and day groups, reminders in the worker, tasks box on customer and request pages. 87 tests.
  - [x] Contacts list/profile (DND, archive, delete on request, export), boards, request page (notes, stages, required reasons), home, login, settings, users table
  - [x] Templates (variables, signed personal form links), forms (builder, public page /f/<company>/<form>, duplicate rule), automation engine + editor, template picker in the inbox, starter pack of rebuilt GHL processes (installed off). 140 tests.
  - [x] General settings (7 sections), request types editor, customer fields/tags editor, permissions tools (select all, copy), employee hand-over, board reassign, variable picker, speed work (indexes, inlined visibility), phone "More" menu
  - [x] Campaigns (promotion number only, caps, hours, opt-out), template attachments, customer merge, CSV import, saved lists, reports, audit log page, switchable routing rules, phone push notifications (worker every 5 s; VAPID keys on the files volume). 186 tests.
  - [x] (owner, 2026-12-25) Mail: a company never chooses the platform's mail; it is used automatically until the company saves its own server (Gmail or SMTP); platform mail is Gmail or own SMTP. Every delete needs the typed word «حذف» (checked on the server); companies are archived and purged after 48 h (restorable). Wording: «سير العمل» for workflows, «بطاقة» for cards. Card title templates per workflow. Country-code phone picker. Customer page and board side panel redesigned. Report CSV export.
  - [x] Platform console (owner, 2026-12-25): packages basic/pro/full (editable matrix + limits), service status/trial/paid-until with auto-suspend after 7-day grace, platform staff with permissions, overview, reports, platform log, bin. Cross-company figures only via SECURITY DEFINER functions guarded by app.platform = '1'. 204 tests.
  - [x] (owner, 2026-12-25) Deleting a number never deletes its chats: it becomes a past-number record that can NOT be deleted; linking the same phone again brings its chats back (former_phone). Every foreign key indexed; app statement_timeout 5 min.
  - [x] (owner, 2026-12-26) Campaigns may send from ANY linked number (the builder warns when it is not a promotion number; replaces "promotion number only"). Each campaign has its own message (AR/EN + photo/video/PDF), frozen at creation, and its own schedule: mode now / scheduled / drip, start, stop time, batch size, wait between batches, gap between messages, days and hours (or company hours), daily cap per number. Live phone preview for a real customer. Inbox: mark read/unread, server-side customer search, add customer when not found; the open chat stands out. Green chat button on every card.
  - [x] (owner, 2026-12-26) Automations live in settings (/settings/automations; /automations redirects). A team Forms page (/forms) to open or copy forms; building stays in settings. Customers page: filters apply as you type (no apply button), add customer when nothing matches, bulk actions on picked customers (campaign, owner, tag, archive, DND, delete with «حذف»). Campaigns: from picked customers or a customers filter, test send to a phone, sending days shown openly (untick Friday → nothing on Fridays).
  - [x] (owner, 2026-12-26) Draft campaigns can be edited (/campaigns/<id>/edit, recipients recomputed) and launched; picked customers can be added to a saved draft from the customers page (audience.extraIds). Lost cards are shown in red on the board, list and card panel.
  - [x] (owner, 2026-12-26) Campaign list buttons are Enable/Disable only (running ⇄ paused); sending starts ONLY from the builder's preview («إطلاق الحملة»), a draft cannot be started from the list (server refuses). Lost/abandoned reasons: one pick from the list, or «أخرى» with a written reason.
  - [x] (owner, 2026-12-26) Workflow board: status filter (each status, all closed, all), date from–to (created or last activity), archived view, applies as you type; bulk card actions (assign, stage, close with reason, reopen, archive, export CSV, delete). Reports rebuilt (lib/reports/analytics.ts): tabs overview / workflows / customers / conversations / team; filters period presets or from–to (Dubai days), employee, workflow, number; KPIs vs previous period; first-reply time (median, buckets, per employee); work_item.closed_at. Desktop top bar holds notifications and the account menu.
  - [x] (owner, 2026-12-26) "Pick all N results" on customers and cards (Gmail-style): actions run set-based on the whole filter (bulkContactsByQuery / bulkCardsByFilter; deletes in batches of 200; mass card changes do not run automations); drafts may start with no customers and take whole customers-page filters (audience.extraQueries). Clicking anywhere on a card or a list row opens it.
  - [x] (owner, 2026-12-26) Customers advanced filter (lib/contacts/rules.ts, `rules=` base64url in the address, all/any): customer data, custom fields (by type), cards (workflow, status, stage, assignee, created), conversations (number, last in/out, waiting, unread, count), forms, tasks, campaigns; savable as smart lists. Smart lists page /contacts/lists (rename, order, tab on/off, share, copy, delete). The assignment page is gone: the customers "No owner" tab assigns in the row (/assign redirects).
  - [x] (owner, 2026-12-26) Platform settings page (/platform/settings, tabs): general (name, support email/WhatsApp shown on the sign-in page), new-company defaults (package, trial, time zone, currency, language, archive days, campaign limits; applied at creation only), subscriptions (renewal notice days, grace days before auto-suspend), archived-company purge hours, a platform-wide announcement bar (tone, audience, end time in UAE time), mail, system health. Stored in platform_setting "config" (lib/platform/config.ts).
  - [x] (owner, 2026-12-26) SaaS lifecycle (lib/platform/lifecycle.ts, migration 0033): only active/trial companies sign in or send; pause (clock frozen, optional auto-resume date, extends paid/trial dates by the paused time, back to the previous status), full stop = status cancelled (data kept, reactivate any time), delete = archive → bin → purge. Blocked staff see /unavailable with support contacts. Partner plan: billing "free" (no end date, never auto-suspended, no renewal notice); billing is editable per plan. Platform settings also hold the logo (/api/platform/logo, PNG/JPG/WEBP only), the operator's legal data and AR/EN privacy policy + terms (public /legal/privacy and /legal/terms, starter texts for UAE PDPL, last-updated date set automatically), linked from sign-in and public forms.
  - [x] (owner, 2026-12-26) Platform CRM ("house", lib/platform/house.ts, migration 0034): the operator's own company (company.is_operator, at most one), created on the platform admin's first visit to Platform → «CRM المنصة» (/platform/house, entered like any company, audited) and named from the operator's legal name. Protected: never paused, stopped, suspended, re-planned or deleted; hidden from tenant lists and totals. Every subscriber is mirrored as a customer (external_id "tenant:<id>", live fields: status, package, paid-until, trial end, staff, numbers, their customers, last sign-in) with one «حسابات المشتركين» card whose stage follows the status and a note for each change (plan, service, pause, resume, stop, reactivate, auto-suspend, delete, restore). Workflows: prospects (lost reasons; a won prospect becomes a company from its card: invite, card won, onboarding card, same record), onboarding, accounts, renewals (worker opens one card per due date, not for free plans; fields refreshed every 6 h), support. The house sees only commercial facts, never a subscriber's customers or chats. Records without a phone get a non-dialable placeholder (DND).
  - [x] (owner, 2026-12-26) Platform CRM team: employees are ordinary users of the house company (Settings → Employees, same roles and permission matrix), with three extra presets shown only there (platform sales, customer success & support, finance & renewals). The platform admin can give a house employee platform-console access (platformRole staff + chosen platform permissions, never staff/mail) from that employee's page: one account lands in the platform CRM and also sees the console; listed in Platform → Team as «موظف في CRM المنصة». Subscriber staff can never get it.
  - [x] (owner, 2026-12-26) Demo account (lib/platform/demo.ts, migration 0035 company.is_demo): created from Platform → Companies with invented sample data (generic trading company: 4 staff, 3 numbers, 64 customers in the never-assigned 97150000xxxx block, 40 chats, 46 cards over sales/complaints/after-sale, tasks, templates, tags). Nothing leaves it: deliver() records messages as sent without calling WhatsApp, linking a number, launching/test-sending campaigns, adding staff and setting passwords are refused, mail is skipped, the worker and the platform CRM skip it, hidden from subscriber lists. Reset rebuilds it. Optional visitor link /demo/<token> (off by default, admin only, renewable) signs anyone holding it into the demo admin for 8 h; while it is on the demo resets itself daily. A violet banner marks it.
  - [x] (owner, 2026-12-26) Integrations hub (Settings → «الربط والتكاملات», lib/integrations/, migration 0036). Catalog in lib/integrations/catalog.ts (status live / builtin / soon; add new integrations there). Live now: outgoing webhooks (events = automation triggers, queued by the automation worker for top-level events, JSON with contact/card snapshot, HMAC-SHA256 "X-DTCRM-Signature: t=,v1=", public-https-only with DNS re-check before each send, 6 retries with backoff, auto-off after 50 failures, 30-day log) and REST API v1 (/api/v1: me, contacts, cards, messages; Bearer dtk_ keys stored as SHA-256, per-key scopes, 120/min, looked up via SECURITY DEFINER app.api_key_lookup; never for demo or blocked companies; messages are queued like automations, DND refused). "Soon" items (official WhatsApp Cloud API, Google Workspace, Claude, accounting apps, UAE/Oman e-invoicing, Odoo/monday/HubSpot/Salesforce, Thawani/Stripe) can be requested; demand per integration in Platform → Settings → «الربط».
  - [x] (owner, 2026-12-26) Bookkeeping («المالية», lib/finance/, migration 0037, docs/accounting-spec.md): quotes → invoices → delivery → payments, credit notes, expenses with receipts and input VAT, products/services catalog. Double entry underneath (every change posts a balanced journal in the same transaction; seeded chart of accounts per company), money as integer minor units per currency (OMR/KWD/BHD 3 decimals). Issued documents are immutable; numbers gapless per year, given at issue (QT-/INV-/CN-YYYY-NNNN, prefixes in Settings → «المالية والضريبة»); an invoice is cancelled only by a credit note, payments/expenses are voided with a reason (audited). VAT setting (UAE 15-digit TRN or Oman OM+10) makes invoices «فاتورة ضريبية». Customer link /d/<token> (view, print/PDF, accept/decline a quote), sent on WhatsApp through the automation queue. Events quote.accepted and invoice.paid (automations + webhooks). Reports from the journal: P&L, VAT summary, receivables aging, cash/bank, top customers, CSV. Feature "finance" (extras expenses/reports/void), in the PRO plan; tab on card and customer pages. Later: subscription invoices for the platform CRM, Thawani links, e-invoicing provider adapter.
  - [x] (owner, 2026-12-26) Number-scoped visibility (migration 0038): an employee sees ONLY the customers they are responsible for: owner, follower or assignee of one of the customer's cards (card watchers no longer open a customer, migration 0039: watchers who must see them need the manager role), plus unowned customers who wrote to their numbers (the queue to take from) and ONLY chats on numbers they own or are assigned to (imported history / past numbers stay readable). Only managers transfer a customer (service + DB trigger). Employee page: WhatsApp numbers + default send number (user.default_number_id); the composer has a «إرسال من» picker (switching opens the customer's chat on that number). Up to 10 attachments per send, each removable (one WhatsApp message per file, text as the first caption).
  - [x] (owner, 2026-12-26, migration 0040) Chats are strictly the responsible employee's: an agent sees a chat only when they OWN the customer AND the chat is on a number they own or are assigned to (archive history included). Followers and card assignees see the customer record, not its chats; unowned customers are visible to managers only (set a default assignee for shared numbers). Group chats are the exception: open to everyone on the group's number. Groups show only in the «المجموعات» tab.
  - [x] (owner, 2026-12-26, migration 0041) Workflow cards: an employee sees and edits only the cards assigned to them (not the other cards of a customer they own or follow); managers see all; the "see all customers" switch also opens those customers' cards.
  - [x] (owner, 2026-12-26, migrations 0042–0044) ONE responsible per customer: a customer has an owner and followers, nothing else. Assigning a card = making that employee the owner; changing the owner moves the customer's open cards (DB triggers card_assignee_moves_owner / contact_owner_moves_cards / card_new_responsible; existing data aligned in 0044). Employees see customers they own or follow and ALL their cards (replaces 0041's assignee-only cards); chats as 0040 (owner + their numbers). Permission inbox.all_chats (on in the customer-service preset): every chat on the numbers they work on, and reply, like a manager there. Under each sent message: «أُرسلت من رقم … · employee» (message.origin for phone / automation / campaign / api / finance). New automation trigger item.assigned; card-event workflow filters fixed.
  - [x] (owner, 2026-12-26) API v1 covers every feature: one source lib/integrations/reference.ts (scope groups + endpoints, AR/EN) drives the public reference /developers (no sign-in), the grouped key permission picker and the scope check. 24 scopes: contacts read/write/delete, fields, tags, workflows, cards, notes, tasks, conversations, messages:send (text or template_id), templates, numbers, campaigns, users, forms, reports, finance read/write. Endpoints in lib/integrations/api-more.ts; a key is refused (403 not_in_plan) for features the company's plan lacks. Fixed /platform/house and /demo redirects to 0.0.0.0:3000 (lib/public-url.ts).
  - [x] (owner, 2026-12-26) WhatsApp groups: a group is a contact with is_group (phone = …@g.us, no owner, dnd so bulk sends skip it), shown in the inbox «المجموعات» tab to the number's team, never in customers lists, reports, campaigns or automations; incoming messages keep sender_name/sender_phone. «تحديث المجموعات» pulls the list from WhatsApp; the side pane manages a group through GOWA (members add/remove/promote/demote, rename, invite link, leave; audited) when the number is a group admin. Group history sync is not done yet.
  - [x] (owner, 2026-12-27, migration 0045) No built-in message wording: the GoHighLevel starter pack (button + lib/automation/starter.ts) is removed; every text a company sends comes from its own templates/settings (finance WhatsApp text is a finance setting; empty = link only). Strict isolation of WhatsApp events: app.company_of_number matches only LIVE number rows by device id; past-number rows never match, a known device never falls back to phone, a phone held by two companies matches none.
  - [x] (owner, 2026-12-27, migration 0046; replaces the 2026-12-25 past-number rule) Deleting a WhatsApp number removes it from the company for good (app.fold_number): its chats move to the company's one history record (whatsapp_number.is_history, «سجل المحادثات السابقة»; the GHL record is one), read by each customer's responsible employee and managers; former_phone and chat revival are gone, so linking the same phone again (any company) brings nothing back. Existing past-number rows were folded and deleted.
  - [x] (owner, 2026-12-27, migration 0048) Finance documents: design settings (lib/finance/design.ts, key settings.fin_design: layouts classic/modern/minimal/formal, accent, font plex/cairo/tajawal/naskh via @fontsource, show logo/stamp/signature boxes/line numbers/bank/English title, footer, stamp image), applied at render to every document; live preview /finance-preview in Settings → Finance. Payment receipts (fin_payment.number RC-, public /r/<token>, WhatsApp). Delivery notes (kind "delivery", DN-, from an issued invoice, partial quantities via fin_doc_line.source_line_id, no journal, void frees quantity, invoice delivered_at when full; tab «التسليم»). Customer accepts a quote / confirms a delivery from the link by drawn signature or link button (setting quoteAcceptance / deliveryConfirm: any | signature | link); accepted_method + signature printed on the document; staff can record it (method staff). Event delivery.confirmed.
  - [x] (owner, 2026-12-27, migration 0049) Job profitability: an expense can be tied to an invoice (fin_expense.doc_id; at entry or later, tie/untie never posts). Profit = invoice revenue before VAT (0 if cancelled) − net of tied, non-voided expenses (jobProfit); shown on the invoice page and as «ربحية المشاريع» in finance reports.
  - [x] (owner, 2026-12-27) New companies start generic: workflows general inquiry, complaint (generic types), refund, ratings, and customer fields company, job title, other phone, website, country, city, address, lead source, birth date, reference, documents, remarks (lib/work/defaults.ts defaultTypes/defaultContactFields). The GoHighLevel client's set (sales request, VIP, profession/worker fields…) is ghlTypes/ghlContactFields, added only by the GoHighLevel importer to the company it imports into. Post-migration seeding only touches companies with no workflow at all, so deleted workflows never come back. Forms have an embed code (lib/forms/embed.ts: iframe ?embed=1 + height script trusting only this platform's origin and form).
  - [x] (owner, 2026-12-27) Settings menu redesigned (settings/layout.tsx + settings-nav.tsx): six groups with icons (company, team & numbers, customers & workflows, messages & automation, finance, system), deep links to sections inside pages (#region, #mail, #customers, #complaints, #rating, #campaigns, finance #design), Arabic-aware search over labels, descriptions and keywords (messages settings.menu.*_k), "/" or Ctrl+K to search, Enter opens the first hit; on phones a bar that opens the menu. New menu entries need a label, _d and _k text.
  - [x] (owner, 2026-12-27) Company settings pages use the platform settings' tab style (components/settings-tabs.tsx: since 2026-12-31 (owner) one bar ON TOP of the page, never a second list beside the settings menu, lib/ui/tab-bar.ts; icon, title, warning dot; one panel at a time; open tab in ?tab=, old #section links still work). General settings: 7 tabs (company, region, customers, complaints, rating, campaigns, mail). Finance settings: design, tax, numbering, texts, acceptance, accounts; each tab saves only its own fields (financeSettingsAction keeps the rest; vatRegistered__shown marker for the checkbox). Menu deep links use ?tab=.
  - [x] (owner, 2026-12-27, migration 0050) Campaigns «من رقم مسؤول كل عميل» (campaign.send_from = owner; managers only, as all campaigns): each customer gets the message from the connected number of their responsible employee (owned or worked on) that the customer already wrote to (latest chat first); otherwise from the campaign's number = the manager's own fallback number (default: the manager's default number). Daily cap and pacing per number (campaign_recipient.number_id); when every possible number is full the rest waits for the next day. Migration 0051: the manager ticks which employees' numbers carry it (campaign.owner_numbers, empty = all) and may choose «لعملاء هذه الأرقام فقط» (owner_only: the audience keeps only customers who wrote to one of their responsible's ticked numbers; no fallback for them).
  - [x] (owner, 2026-12-27) Chat buttons on board cards, the card panel and the customer page open the conversation in a side drawer on the same page (components/chat-drawer.tsx: iframe of /chat/<conversationId>, a shell-less route rendering ThreadView embed; /inbox/start/<contactId>?embed=1 resolves the chat), widen, open in inbox, close/Esc. Same visibility rules as the inbox.
  - [x] (owner, 2026-12-27, migration 0052; changes the 2026-12-25 rule) A company admin's permission matrix really limits them: levelOf/hasExtra apply an admin's saved matrix (no matrix = everything; "users" always write so a company is never locked out; platform admins are never limited). Settings pages guard by feature (lib/guard.ts requireSettings) and settings actions by requireAdmin(feature); the settings menu shows only what the admin may open. The editor starts admins from full access. Older admin matrices (inert, saved from an editor that showed all hidden) were cleared (owner approved).
  - [x] (owner, 2026-12-27) Missed-message catch-up (lib/inbox/history.ts catchUpNumber, worker catchUp): GOWA's webhook gives up after ~3 s, so messages arriving during a deploy were lost. 20 s after the worker starts (last 30 min) and every 5 min (last 15 min) it reads chats that moved and stores missing messages as live ones (unread, routing, automations), matched by WhatsApp id. Campaign and automatic sends no longer lift a chat in the inbox (only incoming and staff messages do).
  - [x] (owner, 2026-12-27, migration 0053) Deleting an employee: blocked only while they still own customers, open cards or numbers (hand over first). Their sent messages keep the name in message.sender_name and closed cards in work_item.former_assignee_name, shown as «موظف سابق: الاسم».
  - [x] (owner, 2026-12-27, migration 0054) Email channel, platform CRM only (lib/email/service.ts, Settings → «صناديق البريد» /settings/email): an email account is a whatsapp_number row with type "email" + email_account (IMAP/SMTP, sealed password), so chats, visibility, handlers and "send from" work as numbers; kept out of WhatsApp-only places (numbers page, campaigns, plan limits, automation fallback number). Worker reads INBOX every minute (first link: last 7 days); each sender is matched by email or saved as a customer (phone "email:<addr>", DND); replies from the inbox go out over SMTP threaded (Re:, In-Reply-To/References) with a copy in Sent. Campaign batches now go most-recently-active first (fixed order).
  - [x] (owner, 2026-12-28, migration 0055) GoHighLevel importer takes several locations into one company: location name typed or read from GHL, saved in the field "ghl_company" on customers (multiselect: all the companies they came from) and cards, and as message.origin "ghl:<locationId>". Pipelines without the hand-made mapping become workflows of their own (key ghl_<pipelineId>); message progress is per location; the history record has no phone; users whose email signs in elsewhere come in as <ghlId>@import.invalid; contacts with an email only are kept.
  - Decision (owner, 2026-12-28): do NOT copy WhatsApp media to our storage (space).
  - [x] (owner, 2026-12-28, migration 0056) Packages have prices (monthly, yearly, extra number, extra user, one currency) and an offer price with on/off, name and last day (lib/platform/plans.ts Pricing, subscriptionPrice). Top package capped at 5 numbers and 20 users; extras bought on top live in company.limits extraNumbers/extraUsers and survive package changes. Two-step sign-in (Better Auth twoFactor, authenticator app + backup codes) at /platform/security; optional, with a banner until it is on.
  - [x] (owner, 2026-12-28) Setup checklist on a company admin's home page (lib/getting-started.ts): six steps read from real data (company details, hours, connected number, team, customers, template), gone when done or hidden.
  - [x] (owner, 2026-12-28) Google Drive for the platform (Platform → Settings → «الربط», lib/google/drive.ts): the operator's own OAuth client typed into the page (sealed), scope drive.file, folder DT-CRM. General purpose: openDrive() gives folder/list/upload/remove/rename for any feature. First use: backups (lib/backup/service.ts, docs/ops.md): each daily set encrypted with a recovery key (openssl format), uploaded by the worker, newest N kept, «انسخ الآن», one alert email a day on failure or no set for 27 h. Settings in platform_setting google_drive / backup / backup_state. The owner wants other files saved there too: which ones is still to be decided.
  - Decision (owner, 2026-12-28): import NOTHING related to files from GoHighLevel (no documents, no links, no counting). The documents step and counter built that night were removed. Do not bring it up again.
  - File storage plan (owner agreed, 2026-12-28): important files (customer, card, form, receipt) stay on our server; WhatsApp media deleted after 90 days once «احفظ في ملف العميل» exists; files backed up once each instead of a full copy daily; storage limit per package; companies may link their own Google Drive (optional, later). Backblaze B2 is postponed (5 companies, Drive nearly full, or server disk at 70%). January, after the GoHighLevel cut-over.
  - Next (owner, 2026-12-28): automatic subscription invoices, payment collection and receipts built as automation elements every company can use; outside monitoring shown in the platform. Marketing never says "on your own server".
  - Decisions (owner, 2026-12-28): advanced automation built inside the program (not n8n), covering every feature, with an
    API and an assistant that drafts a flow from plain words. Integrations (webhook, Drive, Zoho, payments) appear as steps.
    Spec for his review: https://claude.ai/artifact/BDFE12JnqubdKThio9WBgf . Build in January after the GoHighLevel import and
    the simple monitoring page (services, resources, traffic, numbers, last backup); on a separate branch and a staging copy,
    never straight on main. Uptime is watched from outside by UptimeRobot (health keyword "db":true, and /login).
  - [x] (owner said "start now", 2026-12-28; deployed the same day with his approval; migration 0057) Advanced automation phase 1: "flows" («الأتمتة المتقدمة», /settings/flows, lib/flows/). **lib/flows/registry.ts
    is THE single list** of events, actions and variables (AR/EN); the engine, builder, webhook events, GET /automation-registry and
    the help article "flow-reference" follow it, and tests/flows.test.ts fails when an entry lacks words, an executor, an API route or help text.
    A flow = draft + published versions; a run keeps its version and place (cursor in the step tree); each step, its log line and the new
    place are one transaction (db/client.ts insideStep: system withActor calls join it). Starts: events (new finance events incl.
    invoice.overdue via worker markOverdue), schedules, dates (field/due date ± days, monthly/yearly), by hand/API. Steps: messages, tags,
    owner, cards, tasks, alerts, all finance steps, if/wait/wait_until/stop. Guards: no deletes/permissions/campaign launch/voids as actions,
    posting to the books only when the flow allows it, daily message cap per customer, 1000 customers per scheduled start, loop switch-off
    (20 runs/hour/customer), chain depth 3, stop-all switch, stop goals (stopOn). Feature "flows" (extras publish/runs/run), open in every
    package (owner, 2026-12-28); he takes it out of packages himself. The old rules (lib/automation) keep running unchanged. Next: phase 2 (remaining events/actions, wait for an event,
    approval, calculations, company variables, copying old rules), then the canvas, integrations, plain-words drafting.
  - [x] (owner, 2026-12-28) Packages choose automation piece by piece: "automations" = simple rules, "flows" = advanced, and
    its parts (features with `partOf`, package/company only, never in the employee matrix): flows_time, flows_branches, flows_finance,
    flows_api. Add a part for every later automation function (integrations, plain-words drafting…). config.rollout.flows
    "plans" (default) or "house" (closed trial: only the platform CRM, whatever the packages say); switched in Platform → Packages. Read a company's real
    features with lib/platform/rollout.ts featuresOf(), not company.features. Saving packages also applies the changed features to
    companies already on them (tick box, on by default).
  - [x] (owner, 2026-12-28) Help center (/help, public like /developers; lib/help/): 53 articles in Arabic and English in ten
    categories; platform articles only for people with a platform role (lists, search and address). [[messages.key]] in an article prints the
    program's own wording, so renaming a button renames it in help; the flow reference (@flow-events, @flow-actions, @flow-variables) is
    written from lib/flows/registry.ts. Search runs in the browser (lib/help/search.ts + lib/text-search.ts, shared with the settings menu):
    Arabic spelling variants, plurals, dialect words in `keywords`, one wrong letter; opens the section that answers. "?" in the top bar
    (phones: More) opens the article of the page you are on via /help?from=<path>. docs/help/ is gone.
  - [x] (owner, 2026-12-28, migration 0059) All users in one place, and one person in several companies. Platform → «المستخدمون»
    (/platform/staff, platform admin only, lib/platform/people.ts) lists everyone who signs in (platform team + every company, demo left out)
    with filters; a person's page manages details, password, links, sessions, two-step, companies and platform access; /[id]/[companyId]
    manages role, numbers, permissions, hand-over and removal there with the same services and components (components/employee/sections.tsx)
    the company uses. **Model:** a person in one company is one "user" row; in a second company the sign-in part becomes its own row
    (company_id null) and each company has its own employee row with login_user_id. So user.id is always one company's employee and RLS is
    unchanged. SessionUser.id = the employee in the open company, SessionUser.loginId = the account: use loginId for sign-in and platform
    matters. Look up sign-ins by email only among rows with login_user_id null (Better Auth reads the view login_user). Leaving down to one
    company folds back to one row (settleLogin). A company admin cannot change the email or password of a shared or platform account.
    Switching: the company name at the top (phones: a bar on top); always a full page load, and other tabs reload (CompanyWatch).
    Phone alerts come from all their companies, named, through /switch/<company>?to=. Subscriber staff still never get platform access.
  - [x] (owner, 2026-12-28, migration 0060) Cards keep where they came from (work_item.source: staff, form_staff, form_link, form_embed, form = older
    and unknown, automation, api, import, platform) and, only for staff and form_staff, who made them (created_by_user_id, created_by_name:
    the name survives deleting the employee). Shown as «أنشأها» on the card panel and page (work/card-origin.tsx). A form counts as opened
    inside only when its address has ?in=1 (the "open" buttons) AND a signed-in user is working in that company (lib/forms/staff.ts), so a
    copied address stays the customer's. Every new place that inserts a card must set source. Reports: "yesterday" period; dates in the
    reports filter and heading are always dd/mm/yyyy (components/date-input.tsx, lib/dmy.ts), not the browser's own format.
  - [x] (owner, 2026-12-28) SEO. Every page is noindex by default (root layout); a public page opens itself with publicMeta() (lib/seo.ts: title,
    description, canonical, hreflang, share picture) and must be listed in lib/seo-paths.ts PUBLIC_ROOTS (login, help, developers, legal).
    English has its own addresses under /en (src/proxy.ts rewrites and sets x-dt-lang, which wins over the locale cookie); links inside public
    pages use langPrefix(). robots.txt and sitemap.xml are written from the help list; only https sites are offered. Icons (/favicon.ico,
    /brand-icon/<n>.png) and share pictures (/og/ar|en.png) are made with sharp from the logo in Platform → Settings over public/brand/og-*.png.
    Words, Google/Bing codes and the on/off switch: Platform → Settings → «الظهور في البحث» (config.seo). A company's form link previews with the
    form's and company's names. 
  - [x] (owner, 2026-12-28, migration 0061 form.duplicate_rule) Forms and customer fields through API v1 (lib/integrations/api-forms.ts): any form, on its
    own or for a workflow. Scopes forms:write, fields:write and submissions:read (answers are not covered by forms:read). Outside names: textarea = longtext,
    checkbox = multiselect (no options = one box, value "yes"). A question whose field doesn't exist is refused by name unless create_missing_fields
    is true; never made silently. A form's link never changes with its name. Each form may have its own duplicate rule. New types: checkboxes in
    forms, email in customer fields.
  - [x] (owner, 2026-12-28) Sales page at https://dtcrm.cloud (src/app/site; words in content.ts, AR + EN). The page is one WhatsApp conversation,
    from an unanswered message to a paid invoice; it must never look like a template or AI-made, and never says "on your own server". Prices and
    limits come from the packages; a package without a price says so. Screens in public/site are the demo company (desktop and -m for phones).
    Requests go to POST /api/site/request → lib/platform/leads.ts → a prospect card in the platform CRM (which must have been opened once).
    Two addresses, one app: SITE_URL (docker-compose) and deploy/Caddyfile; raise CADDYFILE in docker-compose.yml whenever the Caddyfile changes.
    robots.txt names the AI crawlers, /llms.txt and /llms-full.txt are written from the page, packages and help; the worker tells IndexNow
    (lib/indexnow.ts) when public words change. Lists of public pages live in lib/seo-urls.ts.
  - [x] (owner, 2026-12-28) Demo account: names of the company, manager and three employees, and "reset every day" on/off, are set on its card
    (customizeDemo; kept in platform_setting "demo", so resets keep them). Share button for the visitor link.
  - [x] (owner, 2026-12-28, migration 0062) Platform API (/api/platform/v1, lib/platform-api/): manages the platform from other programs.
    **reference.ts is the single list** of scopes, events and endpoints (AR/EN): the dispatcher (router.ts), handlers.ts, the console page
    /platform/api (+ /docs), openapi.json and tests/platform-api.test.ts follow it. Keys (dtp_, hash only, optional end date and IP list,
    120/min) are made in the console by the platform admin and stop working when their maker is no longer an active platform admin.
    Handlers call the same services as the console, so rules, the log and the house CRM behave the same. PATCH sends only what changes;
    unknown fields are refused. Covers companies (create, renew, package, features, extras, pause/stop/delete/restore), their numbers,
    settings, imports and dtk_ keys (scope company_keys, logged, visible to the company's admin), users and seats, packages, platform
    settings, reports, log, system, backup, demo, webhooks. **Never by a key** (a leaked key must not take over the platform): platform keys,
    accounts with a platform role, platform access, two-step reset, mail/Google/recovery secrets, brand logo, retention. Company customers and chats are
    not in it: use a company key with /api/v1. Outgoing platform events are read from the platform log (audit action platform.*) by the
    worker (app.platform_events + cursor platform_setting "platform_events"), plus company.purged and number.connected/disconnected.
    A new platform feature needs its endpoint in reference.ts and handlers.ts; a new platform.* log action its event in events.ts OF_ACTION.
  - [x] (owner, 2026-12-30, migration 0063) **One conversation per customer.** A `conversation` row is one CHANNEL (customer × our number or
    mailbox × the customer's address, peer_phone); the THREAD is all channels of the contact, and any channel's id opens it. Lists, thread, API,
    profile and reports count threads, never channels; never create a "new conversation". This replaces the number half of 0040: the responsible
    employee sees the whole thread on every number, and still SENDS only from their own (lib/inbox/numbers.ts sendLeg picks: chosen → where the
    customer last wrote → default). "All chats" staff (customer service) see the WHOLE thread of any
    customer who is on a live number they work on (0064); groups stay limited to the numbers one works on. A merge keeps the other phone/email in
    contact_phone; look customers up with contactByPhone (lib/contacts/lookup.ts), never by contact.phone alone.
    Unread (lib/inbox/reads.ts) belongs to the responsible: cleared when they open the thread on a visible page, read on their number's phone, when
    anyone answers, or by the button; a manager looking changes nothing. Read in
    the program = blue ticks for the customer (message.receipt_at, sendReceipts in the worker, retried for a day; owner said yes 2026-12-30). The list's
    «تحديد» marks picked chats read or unread; there is no one-press "mark all". message.delivered_at/read_at/read_by_user_id/read_via.
    Voice notes: recorder in inbox/[id]/voice.tsx, message.voice + duration_sec, GOWA `ptt=true`; GOWA refuses the declared type audio/webm, so the
    adapter declares audio/mp4 and GOWA converts by the file itself. Message steps (rules, flows, API) have `from`: chat | owner | number id.
  - [x] (owner, 2026-12-30) Dates are dd-mm-yyyy everywhere (setting region.dateFormat, two other forms). Show dates only through lib/dates.ts
    (useDates / getDates), ask for them only with components/date-input.tsx; tests/dates.test.ts refuses native date boxes and toLocaleDateString.
  - [x] (owner, 2026-12-30) Photos and videos of a chat open on the whole screen (components/media-viewer.tsx, lib/zoom.ts): zoom (buttons, wheel, pinch,
    double press), move between the chat's media, download, close. In the side drawer it asks the browser for the real full screen. The message box
    starts at 3 lines (2 on phones) and grows. On phones the send button is always shown and stays above the keyboard: screens pinned to the whole
    height use --vvh/--vvt (components/visible-height.tsx), never plain 100vh. A scroll box holding sr-only text must be `relative`, or the page itself grows.
  - [x] (owner, 2026-12-30) Chat messages and files leave through the tab's outbox (lib/client/outbox.ts, POST /api/inbox/send/<conversation>), never
    through a server action (those run one at a time, so an upload held everything). They show in the chat at once (inbox/[id]/outgoing.tsx) with
    progress, cancel and retry; the browser picks the message id, so a repeat is never sent twice; uploads survive changing chat and closing the drawer.
    sendAction keeps only notes and template files. A failed own message has a retry button (resendMessage).
  - [x] (2026-12-31) Automatic messages not sent yet show at the top of Settings → Automation by number and origin, with cancel (lib/automation/waiting.ts;
    API GET/DELETE /messages/waiting). Switching a rule off never cancels what it already wrote. Cause: an outside AI system loaded ~5,500 changes through
    a company API key in one evening and a rule wrote messages for them; the owner revoked that key.
  - (2026-12-31) An employee's insert into contact must NOT use `.returning()`: the visibility rule looks the row up and refuses it. Make the id first,
    insert, then select (createContact, importContactsCsv). Test new writes as an employee, not only as a manager.
    withActor (db/client.ts plainError) replaces a database error's text with DB_ERROR, so queries and values never reach a screen; read `cause` for the reason.
  - [x] (2026-12-31, migration 0067, after a privacy complaint) app.agent_uses_number counts LIVE numbers only. Before, the history record counted as
    everyone's: "all chats" staff could open every customer's old chats by search, and any employee the groups of a deleted number. Old chats: the
    responsible and managers; "all chats" staff only through a customer on their live number. The employees page says whose chats each one reads.
  - [x] **Privacy governance (owner, 2026-12-31: gaps are never acceptable), `docs/privacy-governance.md`: read it before touching access.** Every table has
    a class in lib/privacy/registry.ts, every SECURITY DEFINER function and public address is listed there with a reason; tests/privacy.test.ts fails otherwise
    and must never be loosened. Every page, route and action guards itself (a layout is not a guard; platform pages: requirePlatform(perm)).
    Daily check on real data (lib/privacy/check.ts, worker, 3 min after start), mail on any difference; Platform → Privacy. Viewing log: audit_log entity
    "chat", Settings → Privacy. Finance (0068): an employee sees documents of customers they see or made themselves; all = finance reports extra or see_all
    (Actor.fin). **Publishing: push the approved commit to the branch `publish`, never to main; CI tests it and moves main, which the server follows.**
  - [x] (2027-01-01, migration 0069) Review order `docs/review-order-2027-01-01.md` (by "Mi'mar", binding), **phase 1 (items 1-5) built on branch
    fix/review-2027-01; phase 2 must not start before he accepts phase 1.** Country (settings.region.country, lib/settings/country.ts) sets currency, time zone,
    phone code (useRegion / companyDial; never assume 971 or AED), VAT rate and tax-number form. Nothing is issued until lib/finance/readiness.ts is satisfied
    (/finance/setup); "not registered for VAT" is an explicit choice (vatStatus). Owner: a currency change is allowed; documents keep their own currency,
    fin_journal.currency keeps the books apart, reports show one currency at a time. Campaigns (owner): the audience always starts EMPTY, customers are picked
    on the customers page; no number preselected; the launch confirmation's count is checked on the server (`expected`). Number state is syncState()
    (lib/inbox/sync.ts: ok / late after 15 min / down), from whatsapp_number.last_sync_at; never show a bare "connected". Money that may be negated: `0 - x`, not `-x`.
  - [x] (2027-01-02, migration 0070, branch fix/phase1-complete) Order `docs/review-order-2027-01-02.md`, the rest of phase 1, items 1-10. Phones: a wide table is
    `table.stack` (each cell has data-label), pop-ups are `max-sm:fixed`, nothing scrolls sideways but the board and code samples; dates use our own calendar.
    Opt-out line (settings optOutLineAr/En) is added under each campaign message and frozen at creation. Counting numbers: lib/inbox/number-summary.ts only.
    First sign-in of an untouched company opens /start. Discounts (lib/finance/discount.ts): line, then total, then VAT on the net; employee cap
    (finance discountCap, user.max_discount_pct), above it a reason and an admin's approval, logged; events discount.requested/decided. Documents and payment
    reminders leave only through the send panel (lib/finance/sending.ts, table fin_sent): written, reviewed, agreed. Customer statement /finance/statement/<contact>.
    Global search lib/search.ts (Ctrl+K, GET /api/v1/search): each group needs its feature, rows come through RLS. Customer import reads xlsx and CSV
    (lib/contacts/sheet.ts): columns, a trial run, a REQUIRED decision about existing customers (skip/fill/overwrite), an error report.
    Help: pictures `![caption](name)` from lib/help/pictures.ts + public/help-img (sample account only); synonyms in lib/help/search.ts; "open this page" shows only to
    those who can open it (lib/help/may-open.ts must follow a new page's guard); not-found pages in components/not-found.tsx. There is no MCP server; help says so.
    After Mi'mar's verdict (2027-01-02): an unset discount cap counts as 0 (every employee discount needs approval; 100 = no limit); campaigns made before the
    opt-out line get it on what is still unsent; a refusal redirects with ?denied=<feature> (components/shell/denied-notice.tsx), never silently; the Arabic
    interface says «الرقم الضريبي» without TRN. Only the workflow board may scroll sideways on phones.
    Owner (2027-01-02): the board's sideways scroll is his explicit exception. The local sending test is enough before publishing, on condition that the first
    test after it is on «تجريبي 1», to his own number only, and sending stops at once if it fails. Publish only after Mi'mar's verdict and the owner's yes.
  - [x] (owner, 2027-01-02, migration 0071, branch feat/new-chat) **«محادثة جديدة»** on the customer's page and in the customers list (order `docs/order-2027-01-02-new-chat.md`,
    lib/inbox/start.ts): pick the sending number, an empty chat opens or the customer's existing thread does (never a second one), nothing is sent. Permission
    inbox.start_chat (kept by whoever could write in the inbox), only the responsible employee or an admin; audit + event conversation.started; POST /api/v1/conversations.
    **Every message an employee sends passes assertMayWrite (lib/inbox/first-contact.ts)**: official channels outside 24 h need an approved template (sending those
    templates comes with the Meta order); WhatsApp QR has limits for people who NEVER wrote (settings campaigns: newChatsPerDay 30, newChatGapSec 30, newChatMaxUnanswered 3
    a week), counted per number; whoever has written is never held back. Scheduled messages are checked again when due (recheckScheduled).
  - [x] (owner, 2027-01-02, migration 0072) **A phone is linked in one company at a time** (order `docs/order-2027-01-02-shared-phone.md`). whatsapp_number.phone is unique per
    company, no longer platform-wide, and is written ONLY through app.claim_phone (ok / in_use / own; never says which company). settleLink (lib/admin/numbers.ts) runs before a
    number is called connected, from the page and the worker: a fresh link whose phone works elsewhere is cut before any chat comes in (link_refused shown on the card); while a
    link is unconfirmed ingest stores nothing. Free again when the other company unlinks it, or 15 minutes after it drops. Links that worked before the rule are only logged.
  - Decision confirmed (owner, 2026-12-31): the responsible employee reads the customer's WHOLE thread, on every number and with every colleague. Followers
    read the customer's file and cards, never the chats (even what the customer wrote to the follower's own number).
  - Help center, later (owner, 2026-12-28): an article on exporting and deleting a company's data when it leaves; update "subscription"
    when Thawani is connected; an AI-agents article when they exist. The avoid-ban title must not say «حظر»; its frank text stays.
    Its section «واتساب المعتمد: قريباً» (owner's choice) changes when the official Cloud API is really built (catalog key whatsapp_cloud).
  - Decision (owner, 2026-12-28): payment gateways come later, e.g. Thawani and Stripe, and subscriptions will be collected through them.
    To be discussed with him first.
  - [ ] Later (owner, 2026-12-28: "remember this to build it later"): AI agents (digital employees), spec in
    `docs/ai-agents-build-spec.md` (owner's document, kept as given). Do not start before the owner says so. Read it in full first.
    Its phases 0-6 go in order, each behind its measured gate. Core rules: agents start at "suggest"; no payment, campaign launch,
    delete or permission tools exist for an agent; hard stop at 100% credit; prices of extra agents come from settings.
    Facts it leaves open: the system is TypeScript (Next.js) on PostgreSQL 16 with Drizzle, tenant key is `company_id` (not `tenant_id`),
    RLS exists. pgvector needs another Postgres image than the plain `postgres:16` we run; customer AI keys need a master key
    separate from BETTER_AUTH_SECRET, which seals secrets today.
    Ask the owner before building: (1) the spec keeps agents out of the public API unless he approves, while the definition of done
    says every feature is in the API; (2) appointments are "not now", so the bookings agent has nothing to book in;
    (3) the five reference documents it names are not in this repository. Share one model-provider layer with the automation assistant.
  - [ ] Meta integration (Instagram, Messenger, official WhatsApp), phase 1 in progress on branch feat/meta, never straight on main. Governing spec
    `docs/meta-integration-builder-spec.md`, order `docs/meta-phase1-order.md`, steps and progress `docs/meta-phase1-plan.md`. A channel is still a
    whatsapp_number row (types instagram, messenger, whatsapp_meta; lib/channels.ts): filter QR numbers with QR_TYPES, never with "not email".
    Newest order `docs/meta-order-2027-01-01.md`: items 1, 2 and 4 built (lib/meta/setup.ts, Platform → Settings → Meta); item 3 (receive and answer on
    Instagram, Messenger, comments, official WhatsApp) = plan steps 4, 5, 7, still to build. Never ask for or accept the App Secret in a chat.
    Linking (order `docs/order-2027-01-02-meta-portfolio.md`, 2027-01-02, branch fix/meta-portfolio; lib/meta/discover.ts): assets of ANY portfolio. In debug_token a
    permission without target_ids means ALL assets, never none; pages are read from /me/accounts plus the ids named. **The login configuration must ask for
    business_management**, or Meta hides every page a portfolio owns. Instagram is subscribed, read and answered through its PAGE with the page's token
    (meta_asset.parent_external_id); listen() sends one field list for the page and its account together. Every sign-in leaves audit action meta.sign_in_checked
    (portfolio, received, rejected + Meta's code, missing permissions; never a token or Meta's words), shown on the Meta page with the reason and next step.
    Every send on a Meta channel must pass maySend (lib/meta/window.ts) first. First trial only on Digiti Tech.
    Decision (owner, 2026-12-30): no billing of Meta's message fees through us and no service margin on them; do not add it, nor a place for it.
    Each customer pays Meta directly (Tech Provider model).
    The 1,000 automatic replies count Instagram and Messenger only, never official WhatsApp; an official WhatsApp number is not counted in the package's numbers.
    The integration shows to no company until the platform's Meta app is saved (Platform → Settings → «تطبيق Meta»; rollout.ts).
    More decisions (owner, 2026-12-30): (1) Instagram/Messenger automatic replies only within 24 h, also when the customer came from an ad; an employee
    may answer up to 7 days. (2) Extra packs: a "request a pack" button the platform admin activates by hand until a payment gateway exists.
    (3) Meta automation is built on the existing flows (lib/flows), no drag-and-drop canvas. (4) Instagram and Messenger are channels inside the
    customer's ONE thread, each with its own badge and reply-window countdown.
  - [ ] Auto-reply menu tree (owner: not now); WhatsApp alerts to employees; push for each new customer message and slow-reply alerts (owner, 2026-12-31: not needed for now)
- [ ] v1 features
