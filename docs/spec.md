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
2. New customer writes to the **CS** number → owner = default assignee
   (configurable); intake process runs (section 6.1).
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

## 5. Requests and complaints (pipelines)

**[improvement]** One record per request and one per complaint, moving through
stages. No more copying opportunities between pipelines. The team still sees the
same boards and stage names.

### 5.1 Records

| Record | Replaces pipelines | Key fields |
|---|---|---|
| **Request** (sales order) | Call Center, Sales Manager, VIP Service flow, Client With Owner and Follower* | type (sales / VIP / general inquiry), profession, worker name, inside/outside country, interest level, required transactions, CC agent, contacting type, reference number, notes, documents |
| **Refund** | Refunds from sales | linked request, amount transferred, amount refunded, reason, transfer slip, refund paper, status |
| **Complaint** | Notes & Complaints, Sales / Admin / General Complain | linked contact (+ request if any), complaint type (16 types), category (sales / admin / general), responsible manager, notes, status-update log |

\* "Client With Owner and Follower" has one stage; confirm whether it is a
board or just the owner/follower relation (open question).

### 5.2 Boards and stages (configurable; defaults = today's)

| Board | Stages |
|---|---|
| Call center intake | Sales Request → Complaints → VIP → General Inquiries |
| Sales manager | New Orders → My Orders → Pending Orders |
| VIP | New VIP → Fund Transferred → Processing → Completed |
| Refunds | Pending (ريفندات معلقة) → Paid |
| Complaints | New → With Manager → Pending → Solved / Un-solved → Closed |

Each record has a status: open / won / lost / abandoned.
- **Lost** requires a lost reason; missing reason → alert manager.
  *(today: "6-Lost Reason")*
- **Abandoned** requires one of 4 reasons + note *(today: "abandoned update")*.
- Kanban with drag and drop, list view, filters, saved views.
- Money fields in AED (confirm).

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
- Sales manager assigns to a sales member → message to customer + notify agent.
- VIP form → VIP request, tag "vip". General-queries form → inquiry request.
- Status changes update tags (won deal / lost deal / abandoned order) and clear
  them when status moves back.

### 6.4 Complaints
- Complaint form → assign complaint intake owner, set fields, notify, confirm to
  customer, create complaint, tag "complaint".
- Manager chosen → complaint routed to Sales / Admin / General board and that
  manager notified.
- Moving to Pending / Solved / Un-solved → message to customer, notify managers,
  update status log; solved → tag "complaint solved".

### 6.5 Ratings and Google reviews
- Request won or lost → message with the employee-rating link.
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
- Requests from opportunities (~58k): open records fully; closed records
  archived (read-only, searchable). Archive cut-off date: owner decides.
- Notes, tasks, files where the API provides them.
- Conversations: re-sync from phones via GOWA history sync; GoHighLevel export
  kept as an archive.
- Templates and menu texts copied from workflows.
- Parallel run on a test number before cut-over; then unlink each number from
  the GoHighLevel app and link it to GOWA.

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

1. Currency: AED only?
2. "Client With Owner and Follower" pipeline: a real board or only the
   owner/follower relation?
3. Archive cut-off: which closed records stay "live"?
4. Default assignee for new CS-number contacts, and who receives intake alerts.
5. Which user(s) are the complaint managers per category (as settings).
6. Is the external WhatsApp alert service (notifywebhook) used for anything
   else?
7. Any GoHighLevel feature outside this list in daily use (calendar, email,
   invoices, Google Business messages)?
