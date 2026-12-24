# GoHighLevel → DT-CRM parity checklist

Acceptance list: every item the client uses today and where it lives in
DT-CRM. v1 is done when every row is ticked and checked with the client.
Source: read-only GoHighLevel API, 2026-12-23. Staff names replaced by roles.

## Workflows (36 published)

| Done | GoHighLevel workflow | DT-CRM (spec) |
|---|---|---|
| [ ] | Assigned user log | §2 assignment log + notify |
| [ ] | Remove assignment from [two users] | §2 bulk reassignment |
| [ ] | Remove The Follower | §2 followers |
| [ ] | remove whatsapp tag | §3 (number relation replaces tags) |
| [ ] | Whatsapp Agent | §3 routing by number |
| [ ] | Contact with [CS agent] | §3 routing rule 3 (follower + owner alert) |
| [ ] | abandoned update | §5.1 abandoned reason |
| [ ] | 6-Lost Reason | §5.1 lost reason |
| [ ] | 2.1-Contact Assigned to Sales Member | §5.2 / §6.3 |
| [ ] | 2-Assigning to Sales Member | §5.2 assignment queue |
| [ ] | 2.1-Complain Manager | §5.3 / §6.4 routing |
| [ ] | Assign to [default assignee] | §6.1 default assignee (setting) |
| [ ] | New Contact -> Create Form Links | §6.1 intake |
| [ ] | New Contact -> create opportunity | §6.1 intake |
| [ ] | SMS auto reply-English | §6.2 menu |
| [ ] | SMS auto reply-Arabic | §6.2 menu |
| [ ] | SMS auto reply-Main Work Flow | §6.2 menu |
| [ ] | 1- Copy -New Leads To Sales Manager | §6.3 / §5.2 assignment queue |
| [ ] | CC VIP | §6.3 VIP form |
| [ ] | CC General Inquiries | §6.3 inquiry form |
| [ ] | CC-Sales Manager | §6.3 sales request form |
| [ ] | Add Abandon Tag To Opportunity | §6.3 status tags |
| [ ] | remove abandoned tag | §6.3 status tags |
| [ ] | temp-solved | §6.4 (temporary; confirm) |
| [ ] | 1-Complain Form Submitted | §6.4 complaint form |
| [ ] | Complain -updated-Un-Solved1 | §6.4 status messages |
| [ ] | Complain -updated-Pending | §6.4 status messages |
| [ ] | Copy - Copy - Complain -updated-solved | §6.4 status messages |
| [ ] | Trigger Link ->Employee Rating | §6.5 employee rating link |
| [x] | Opportunity Won -> Rating Request | §6.5 rating |
| [ ] | Opportunity Won/Lost -> Review Link | §6.5 rating |
| [x] | Send Google Review | §6.5 rating → Google review |
| [ ] | GOOGLE REVIEW VIA FORM | §6.5 review-request form |
| [ ] | 0001-ترويج | §6.6 campaigns |
| — | WorkflowBack to school | deferred: test campaign (owner, 2026-12-24) |
| [ ] | wait 24H to remove form sub Tag | §6.7 housekeeping |

Drafts (22) are not migrated.

## Pipelines → work-item types / queue

| Done | Pipeline | Stages | DT-CRM |
|---|---|---|---|
| [ ] | Admin Complain | New Complain → Pending → Solved → Un-Solved | complaint, category admin |
| [ ] | Call Center | Sales Request → Complains → VIP → General Inquiries | intake → types: sales request / VIP / inquiry (+ complaint) |
| [ ] | Client With Owner and Follower | Client With Owner and Follower | owner/follower relation (§2) |
| [ ] | General Complain | New Complain → Pending → Solved → Un-Solved | complaint, category general |
| [ ] | Notes & Complaints | New Complaints → With Manager → Solved → Un-Solved → Closed | type: complaint |
| [ ] | Refunds from sales ريفندات من السيلز | ريفندات معلقة → paid | type: refund |
| [ ] | Sales Complain | New Complain → Pending → Solved → Un-Solved | complaint, category sales |
| [ ] | Sales Manager | New Orders → My Orders → Pending Orders | assignment queue (§5.2) |
| [ ] | VIP Service flow | New VIP → Fund Transferred → processing → Completed | type: VIP request |

## Custom fields

| Done | Object | Field | Type | Options |
|---|---|---|---|---|
| [ ] | contact | Leads_Interest _Level | RADIO | High / Medium / Low |
| [ ] | contact | Profession | SINGLE_OPTIONS | Driver / سائق / Maid / خادمة / Babysitter / مربية أطفال / Elderly care / رعاية كبار السن / Cooker / طباخة / Nurse / ممرضة / Private Teacher / مدرس خاص |
| [ ] | contact | CC_Sales_Request_Notes | LARGE_TEXT |  |
| [ ] | contact | Maid Name | TEXT |  |
| [ ] | contact | ملاحظات | LARGE_TEXT |  |
| [ ] | contact | Country Status | MULTIPLE_OPTIONS | Inside Country / Outside Country |
| [ ] | contact | Customer Documents | FILE_UPLOAD |  |
| [ ] | contact | Transaction Required | CHECKBOX | E-Visa / Change Status / Medical / Medical & Photo / EID Application / Insurance Daman / Insurance Dhafra / Residency / Biometric / Other Online Service |
| [ ] | contact | CC_Form_Leads_Source | SINGLE_OPTIONS | Call / WhatsApp / Walk-In |
| [ ] | contact | Reference Number | TEXT |  |
| [ ] | contact | Amount Transferred | MONETORY |  |
| [ ] | contact | Refund Reason | LARGE_TEXT |  |
| [ ] | contact | Complaint Type | SINGLE_OPTIONS | عدم تواصل المبيعات / أسلوب موظف / تأخير الإجراءات / عدم إرسال الطلبات / رفض العمل / تأخر وصول العاملة / إسترجاع نقدي / نواقص ملفات التدريب (شهادة التدريب) / راتب العاملة بعد التجربية / هروب العاملة / معاملات الوزارة / معاملات أونلاين / معاملات خلصها / شكاوي عامة / طلب تواصل / طلب عام |
| [ ] | contact | Complaint Note | LARGE_TEXT |  |
| [ ] | contact | Remarks | LARGE_TEXT |  |
| [ ] | contact | Preferred Contact Method | RADIO | Phone / Email / Either |
| [ ] | contact | Maid Documents | FILE_UPLOAD |  |
| [ ] | contact | Best time to contact you | SINGLE_OPTIONS | Morning: 6am to noon / Afternoon: Noon to 6pm / Evening: 6pm to 9pm |
| [ ] | contact | Contract Expiration | DATE |  |
| [ ] | contact | Sponsor Documents | FILE_UPLOAD |  |
| [ ] | contact | Employee Rating 2 | RADIO | 1- ★ / 2- ★★ / 3- ★★★ / 4- ★★★★ / 5- ★★★★★ |
| [ ] | contact | Assigned Sales -Rating Form | TEXT |  |
| [ ] | contact | Dwelling Type | RADIO | Single-Family / Townhome / Duplex / Other |
| [ ] | contact | Transfer Slip | FILE_UPLOAD |  |
| [ ] | contact | Refund Paper | FILE_UPLOAD |  |
| [ ] | contact | Employee Rating hidden Field | TEXT |  |
| [ ] | contact | Tele | PHONE |  |
| [ ] | contact | File Upload | FILE_UPLOAD |  |
| [ ] | contact | transaction-type | MULTIPLE_OPTIONS | وزارة / جوازات / دائرة القضاء / دائرة الصحة / ضمان / عامة |
| [ ] | contact | CC-Agent | RADIO | [staff list → setting] |
| [ ] | contact | Form-Creation-Date | TEXT |  |
| [ ] | contact | Contacting_Type | SINGLE_OPTIONS | Inbound / Outbound |
| [ ] | contact | Abandoned Reasons Updated | SINGLE_OPTIONS | True / False |
| [ ] | opportunity | Reference Number | TEXT |  |
| [ ] | opportunity | Lead Order Type | TEXT |  |
| [ ] | opportunity | Transaction_Type | TEXT |  |
| [ ] | opportunity | Client Notes | LARGE_TEXT |  |
| [ ] | opportunity | Abandoned Reasons | SINGLE_OPTIONS | انتظار اختيار العمالة / انتظار توفير المهنة المطلوبة / انتظار التواصل من قبل العميل / العميل لايرغب بالتحدث بسبب التأخير في الرد |
| [ ] | opportunity | Abandoned Note | LARGE_TEXT |  |
| [ ] | opportunity | Maid Name | TEXT |  |
| [ ] | opportunity | Complaint Type | TEXT |  |
| [ ] | opportunity | Lost Reason Details | LARGE_TEXT |  |
| [ ] | opportunity | ملاحظات | LARGE_TEXT |  |
| [ ] | opportunity | Country Status | MULTIPLE_OPTIONS | Inside Country / Outside Country |
| [ ] | opportunity | Complaint Notes | LARGE_TEXT |  |
| [ ] | opportunity | transaction required | CHECKBOX | E-Visa / Change Status / Medical / Medical & Photo / EID Application / Insurance Daman / Insurance Dhafra / Residency / Biometric / Other Online Service |
| [ ] | opportunity | Complain Manager | SINGLE_OPTIONS | [staff list → setting] |
| [ ] | opportunity | Complain Status Updates | LARGE_TEXT |  |
| [ ] | opportunity | Amount Transferred | MONETORY |  |
| [ ] | opportunity | Amount Refunded | MONETORY |  |
| [ ] | opportunity | Refund Reason | LARGE_TEXT |  |
| [ ] | opportunity | Remarks | LARGE_TEXT |  |
| [ ] | opportunity | Maid Documents | FILE_UPLOAD |  |
| [ ] | opportunity | Sponsor documents | FILE_UPLOAD |  |
| [ ] | opportunity | Transfer Slip | FILE_UPLOAD |  |
| [ ] | opportunity | Refund Paper | FILE_UPLOAD |  |
| [ ] | opportunity | Profession | TEXT |  |
| [ ] | opportunity | Lead interest rate | TEXT |  |
| [ ] | opportunity | CC-Agent | TEXT | [staff list → setting] |
| [ ] | opportunity | Contacting_Type | TEXT |  |

Fields that look unused (confirm before dropping): Dwelling Type, Preferred Contact Method, Best time to contact you, Employee Rating 2.

## Forms (7 to rebuild; 2 deferred; 4 "Copy" duplicates dropped)

| Done | Form | DT-CRM |
|---|---|---|
| [ ] | CC-Sales Request | §6.3 |
| [ ] | CC-Sales Request - VIP | §6.3 VIP |
| [ ] | CC-general queries | §6.3 inquiry |
| [ ] | Complaint Form | §6.4 |
| — | Sales Form | deferred (owner, 2026-12-24) |
| [ ] | REVIEW REQUEST FORM | §6.5 |
| [x] | Sales Rep Rating | §6.5 |
| — | Community Application | deferred (owner, 2026-12-24) |
| [ ] | File Upload | §8 / §9 |

## Tags

Status-style tags become record status or stage; the 8 phone-number tags become the
WhatsApp-number relation. Remaining tags migrate as tags:

abandoned, abandoned order, by sales, complaint, complaint attitude, complaint solved, complaint to sales, complaint transtactions, discovery, discovery abandoned, discovery close, discovery open, form submitted, in community, in conversation, indonesian, invoice, lost deal, move from sales stage to waiting, negotiation, negotiation close, negotiation open, negotiation waiting, new client, new order, non whatsapp number, old waiting 29-04, pending, unsolved, vip, whatsapp, won deal

Plus 4 tags named after staff members (become owner/follower data, not tags).

## Settings the admin must be able to change in the UI

- [x] WhatsApp numbers: link by QR, type (sales / customer service / promotion), owner — phone recorded on link
- [x] Users, roles, areas, active/inactive, bulk reassignment — hand-over card on the user page
- [x] Default assignee for new contacts; intake alert recipients
- [x] Complaint categories and their manager watchers
- [x] Work-item types: fields, stages, statuses, required reasons (lost / abandoned)
- [x] Custom contact fields and tags
- [ ] Auto-reply menu (tree, AR/EN texts, waits) — NOT BUILT (owner: "not now"), GHL menu stays off
- [x] Message templates (AR/EN, variables, attachments)
- [x] Forms (fields, mapping, linked automation)
- [x] Automations (triggers, conditions, actions, waits, working hours); built-in routing rules switchable
- [x] Campaign limits: batch size, interval, daily cap, hours, opt-out keywords
- [x] Rating: link, "good rating" threshold, Google review link, alert recipients — review link must be entered by the client
- [x] Archiving: active window (90 days), automatic archiving on/off
- [ ] Notifications: in-app / WhatsApp per user — in-app + phone push with per-user choice built; WhatsApp-to-employee alerts not built
- [x] Working hours and time zone (Asia/Dubai)
- [x] Currency (AED) and number formats
