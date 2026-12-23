# DT-CRM — Specification v1

Status: draft for owner review · 2026-12-23
Source: read-only inventory of the client's GoHighLevel account, plus owner
decisions recorded in `CLAUDE.md`. Every current process is rebuilt; approved
improvements are marked **[improvement]**.

## 1. Goal

Replace GoHighLevel and its QR-linked WhatsApp app for one recruitment office
(Abu Dhabi), without changing how the team works day to day. Arabic-first UI.

Success = the team handles all WhatsApp conversations, requests, VIP orders,
refunds, complaints and ratings in DT-CRM, and GoHighLevel is switched off.

## 1a. Experience first (owner priority)

The client's team must find DT-CRM **easier** than GoHighLevel from day one,
and every setting and function they use today must exist. Rules for every
screen and decision:

- **Familiar:** same stage names, field names, form names and tags as today
  (renamable later). Inbox, contact page and boards sit where a GoHighLevel
  user expects them.
- **Fewer clicks:** the common jobs — reply, assign, move a stage, open a
  complaint, send a template — take one or two clicks from the inbox or the
  contact page, without leaving it.
- **Arabic first:** natural Arabic labels and messages written for this office,
  not machine translation; English available per user.
- **Everything is a setting:** admins change numbers, people, stages, fields,
  menus, templates, forms, automations and limits in the UI. No developer
  needed for day-to-day change. Full list in `docs/parity-checklist.md`.
- **Nothing missing at cut-over:** `docs/parity-checklist.md` maps every
  GoHighLevel workflow, pipeline, field, form and tag to DT-CRM; it is the
  acceptance list, walked through with the client before switching.
- **Guided start:** first-login tour per role, short Arabic videos/how-tos for
  the 10 most common jobs, contextual help on settings screens.
- **Safe change:** pilot with one employee and one number, then a parallel
  run, then cut-over by number; training session per role; a support channel
  and daily check-ins in the first two weeks.

## 2. Users and visibility

### Roles

| Role | Sees | Can |
|---|---|---|
| Owner / Admin | Everything | Settings, users, numbers, automations, templates, forms, exports |
| Manager (sales manager, complaint manager) | Everything in their area | Assign, reassign, move stages, see reports for their area |
| Agent (sales, call center, customer service) | Contacts they own or follow | Chat, update their records, create tasks |

Areas are configurable (e.g. Sales, Complaints-Sales, Complaints-Admin,
Complaints-General). A user can hold more than one area.

### Ownership model

- Every contact has **one owner** (a user) and **zero or more followers**.
- An agent sees a contact, its conversations, requests, complaints and files
  only if they are its owner or a follower. Managers see their area; admins see
  all. Enforced in the data layer (see `CLAUDE.md`).
- Every change of owner is logged (who, when) and notifies the new owner and
  the configured supervisor. *(today: "Assigned user log")*
- Bulk reassignment when an employee leaves.

## 3. WhatsApp

### Numbers

- 4 numbers today, up to 5 planned, plus **[improvement]** one dedicated
  promotion number. Each number is linked by QR through GOWA.
- Each number has a type and an owner:
  - **sales** — belongs to one sales agent;
  - **customer service** — shared, handled by CS agents;
  - **promotion** — used only for bulk campaigns.
- Admin screen: link/unlink by QR, status, owner, type.

### Inbox

- Unified inbox; each conversation shows which number it came in on.
- Text, images, documents, voice notes, video, location; send and receive in
  real time; delivery/read status.
- Filters: mine / following / unassigned / by number / unread.
- Quick replies from templates (section 7), with variables.
- Internal notes on a conversation (not sent to the customer).

### Routing rules *(today: "Whatsapp Agent", "Contact with …" workflows)*

1. New customer writes to a **sales** number → owner = that number's agent.
2. New customer writes to the **CS** number → owner = default assignee, chosen
   by admins in settings; intake process runs (section 6.1).
3. Existing customer with an owner writes to a **different** number → the
   person handling that number is added as a **follower**, and the owner gets a
   WhatsApp alert naming the customer. *(today sent via an external webhook
   service; rebuilt in-house)*
4. Replies go out from the number the customer wrote to, unless the agent picks
   another of their numbers.

### Connection monitoring **[improvement]**

- GOWA connection status checked continuously.
- If a number disconnects or logs out: alert admins (in-app + WhatsApp from
  another number) within 1 minute; banner in the inbox.

## 4. Contacts

- Standard fields: name, phone (unique key, E.164), email, language (AR/EN),
  source, tags, owner, followers, created date.
- Custom fields defined by admins; types: text, long text, number, money,
  date, single choice, multi choice, checkbox list, radio, phone, file(s).
  The current ~33 contact fields are migrated (dead ones confirmed first, e.g.
  "Dwelling Type").
- Tags (current 44 migrated; the 8 phone-number tags become the
  "number" relation instead).
- Timeline: messages, notes, stage changes, assignments, form submissions,
  files, ratings.
- Search by name, phone, tag, reference number.
- Duplicate detection on phone; manual merge.

## 5. Work items (tickets), not sales pipelines

The client uses GoHighLevel opportunities and pipelines as a **workflow and
role-distribution system** (closer to tickets/cases) rather than a classic
sales funnel. DT-CRM models this directly.

**[improvement]** One work item per piece of work, moving through its own
stages. No more copying opportunities between pipelines.

### 5.1 Work items

- A **work item** (ticket) belongs to one contact and has: type, reference
  number (auto), stage, status, assignee, watchers, priority, due date, type
  fields, files, linked conversation, full history.
- **Types are configured by admins** (fields + stages + rules per type), so a
  new kind of work needs no developer. Default types = today's work:

| Type | Replaces | Stages (default) | Main fields |
|---|---|---|---|
| Sales request | Call Center → Sales Request | New → In progress → Pending → Won / Lost / Abandoned | profession, worker name, inside/outside country, interest level, required transactions, CC agent, contacting type, documents |
| VIP request | VIP Service flow, Call Center → VIP | New VIP → Fund Transferred → Processing → Completed | amount transferred, transfer slip, documents |
| General inquiry | Call Center → General Inquiries | Open → Answered → Closed | inquiry notes |
| Refund | Refunds from sales | Pending (ريفندات معلقة) → Paid | linked request, amounts (AED), reason, transfer slip, refund paper |
| Complaint | Notes & Complaints, Sales / Admin / General Complain | New → With manager → Pending → Solved / Un-solved → Closed | complaint type (16), category (sales / admin / general), notes, status-update log, linked request |

- Status: open / won / lost / abandoned (per type which ones apply).
  **Lost** needs a lost reason (missing → alert manager); **Abandoned** needs
  one of 4 reasons + note.
- Views: Kanban per type (drag and drop), list, "my work", filters, saved views.
- Currency: **AED**.

### 5.2 Customer assignment (replaces the "Sales Manager" pipeline)

The Sales Manager pipeline only assigns the responsible employee and notifies
them. In DT-CRM this is an **assignment queue**, not a board:

- New or unowned customers appear in the sales manager's queue.
- The manager picks the owner → the owner is notified (in-app + WhatsApp) and
  the customer gets the configured message.
- Reassignment works the same way and is logged.

"Client With Owner and Follower" (one stage) becomes the owner/follower
relation on the contact (section 2) — no board.

### 5.3 Complaint handling

- A complaint is assigned to **the customer's owner** (the responsible
  employee); the managers of its category are watchers and see it.
- Admins can reassign any complaint to any employee (e.g. when it is about the
  owner). Logged like any reassignment.

## 6. Automations (rebuild of the 36 live workflows)

Built on one automation engine: **trigger → conditions → actions**, with waits,
branches and working-hours windows. Admin-editable; people and numbers are
settings, never hard-coded.

### 6.1 New contact intake
- New contact → create intake request; assign default user if unassigned;
  add a note with personal links to the forms (general queries, worker request,
  "خلصها" service, requests & complaints).

### 6.2 Auto-reply menu
- First message of a new conversation (or after inactivity) → language choice
  (Arabic / English) → main menu 1–4 → sub-menus; `*` = back, `#` = main menu;
  wrong input re-prompts; some options alert a user. Waits between steps.
- Stops as soon as an agent replies.
- Menu content editable by admins (tree editor), not code.
- Exact menu texts to be copied from the current workflows during migration.

### 6.3 Sales
- Call-center sales request form → request in "Sales Request" + "New Orders",
  tag "new order", note, notify sales manager, confirmation message to customer.
  New vs. existing customer handled differently (existing keeps owner).
- Sales manager assigns the owner from the assignment queue (5.2) → message to
  customer + notify the owner.
- VIP form → VIP request, tag "vip". General-queries form → inquiry request.
- Status changes update tags (won deal / lost deal / abandoned order) and clear
  them when status moves back.

### 6.4 Complaints
- Complaint form → assign complaint intake owner, set fields, notify, confirm to
  customer, create complaint, tag "complaint".
- Complaint assigned to the customer's owner; category (sales / admin /
  general) sets which managers watch it (5.3).
- Moving to Pending / Solved / Un-solved → message to customer, notify managers,
  update status log; solved → tag "complaint solved".

### 6.5 Ratings and Google reviews
- Sales request won or lost → message with the employee-rating link.
- Rating form submitted: good rating → after a wait, Google review link;
  low rating → alert managers.
- Review-request form → assign reviewer + message.

### 6.6 Promotion campaigns (bulk)
- Audience = filter on contacts/tags; message from template; optional media.
- Sent only from the **promotion number [improvement]**, in drip batches
  (default 10 messages every 5–10 minutes, randomised), inside a working-hours
  window (default 09:00–21:00), with a daily cap per number.
- Opt-out keyword (e.g. "إيقاف" / "STOP") → contact marked do-not-promote.
- Campaign report: sent, delivered, read, replied, opted out, failed.

### 6.7 Housekeeping automations
- Remove "form submitted" tag after 24 h; remove WhatsApp-number tags;
  remove followers; remove abandoned tag when status leaves abandoned.
  Most become unnecessary with the new data model; keep the behaviour, not the
  mechanism.

## 7. Templates

- Message templates with variables (`{{contact.name}}`, `{{user.name}}`,
  `{{request.reference}}`, …), Arabic and English versions, optional
  attachment.
- Shared by all, editable by admins/managers.
- Current SMS templates used by workflows are migrated.

## 8. Forms

- Public form builder: fields map to contact/request/complaint fields; file
  uploads; Arabic/English; spam protection.
- On submit → runs the linked automation (section 6).
- Personal links per contact (pre-filled, attributable).
- The 9 non-duplicate current forms are rebuilt.

## 9. Files

- Uploads on contacts, requests, refunds, complaints (sponsor documents, worker
  documents, transfer slips, refund papers, others).
- Stored on the server's disk (S3-compatible later), included in backups,
  access follows the record's visibility.

## 10. Tasks and notifications

- Tasks on any record: title, assignee, due date, done.
- In-app notifications; optional WhatsApp alert to the user's own number from
  a system number.

## 11. Migration from GoHighLevel

- Contacts (~29.5k), custom fields, tags, owners/followers.
- Work items from opportunities (~58k) — **nothing is deleted**; see 11.1.
- Notes, tasks, files where the API provides them.
- Conversations: re-sync from phones via GOWA history sync; GoHighLevel export
  kept as an archive.
- Templates and menu texts copied from workflows.
- Parallel run on a test number before cut-over; then unlink each number from
  the GoHighLevel app and link it to GOWA.

### 11.1 Archiving old records

Facts (GoHighLevel, 2026-12-23): 57,970 opportunities since 2024-04; 53,810
(93%) are still "open", only 4,160 were ever closed (274 won, 357 lost,
3,529 abandoned). 11,562 were created in the last 6 months. Status is not used
to close work, so "open" does not mean "active"; archiving goes by activity.

- **Active** (imported to the boards): open items with activity (stage change,
  update or customer message) in the last N days. N = 90 (approved).
- **Archived** (imported, off the boards): older open items, plus all
  won/lost/abandoned items. Read-only by default, shown in the customer's
  timeline and in search, excluded from boards, counters and automations.
  Any user who can see the customer can reopen an archived item.
- Customer writes again about an archived item → the conversation lands as
  usual; the agent reopens the old item or opens a new one.
- **Pre-cutover review:** one week before cut-over, each employee gets the list
  of their items about to be archived and can mark any to keep active.
- Contacts are never archived (29.5k is small); all stay searchable.
- **Ongoing [improvement, approved]:** items with no activity for N days are
  archived automatically (setting, on, N = 90), so boards stay clean.


## 12. Non-functional

- Arabic-first, full RTL; English secondary.
- Scale: 50k contacts, 150k records, 5–6 numbers, ~20 users without tuning.
- Inbox latency: incoming message visible in < 3 s.
- Daily off-server backups (database + files); monthly restore test.
- Audit log of assignments, stage/status changes, deletions.
- Responsive web (works on mobile browsers); native app out of scope.

## 13. Phase 2 (approved, not v1)

- Government-transaction tracking per request (E-Visa, medical, EID,
  insurance, residency…) with status, date and document.
- Slow-reply alerts (agent after X minutes, manager after Y).
- Contract-expiry reminders (and insurance renewal).
- Manager reports: complaints by type/employee, response times, close rates,
  ratings per employee.

## 14. Out of scope

Email marketing, SMS gateway, calendars/booking, websites/funnels, payments,
calls, social channels other than WhatsApp, native mobile app, multi-tenancy.
(Confirm none of these is used today.)

## 15. Open questions

Answered 2026-12-23: currency AED; complaints go to the customer's owner and
admins can reassign to anyone; Sales Manager pipeline = assignment only;
pipelines are a work-item system; default assignee is a setting; archive
window 90 days with automatic archiving on.

1. Is the external WhatsApp alert service (notifywebhook) used for anything
   else?
2. Any GoHighLevel feature outside this list in daily use (calendar, email,
   invoices, Google Business messages)?
3. Two forms and two campaign workflows look unused or test-only ("Sales Form",
   "Community Application", "Back to school" with text "test100"): keep?
