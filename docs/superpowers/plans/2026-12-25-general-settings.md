# General Settings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the thin "General" settings page (default assignee + complaint watchers) with a complete company settings area where a company manager changes every company-wide value the system uses, and make each consumer read those values instead of code or env defaults.

**Architecture:** One typed settings module (`lib/settings/company.ts`) owns every key: a zod schema per section, defaults, `getCompanySettings(tx)` and `saveSection(actor, section, input)`. The page is split into sections with an anchored side list (same shell as the rest of settings); each section is its own form and saves on its own. Consumers (archiving worker, forms duplicate rule, template variables, automations working hours, rating rule) read through `getCompanySettings`.

**Tech Stack:** Next.js 16 server components + server actions, Drizzle on Postgres (`setting` table, RLS: company admin/system write), zod 4, next-intl (ar default), Tailwind, Vitest.

**Spec:** `docs/spec.md` (§1a "everything is a setting", §5.3, §6.5, §6.6, §11.1, §12), `docs/parity-checklist.md` → "Settings the admin must be able to change in the UI", `CLAUDE.md` scope line "company settings (legal data, contacts, logo, SMTP)".

## Global Constraints

- Arabic first, full RTL; every label also in `messages/en.json`; message keys contain no `.`.
- Only company admins (role `admin`, which now includes former managers) write settings; RLS already enforces `setting_write` for admin/system.
- Defaults: time zone `Asia/Dubai`, currency `AED`, archive window `90` days, automatic archiving `on`, duplicate rule `phone`, good rating `>= 4`, campaign batch `10` every `5–10` minutes.
- Never store secrets in plain text: a company SMTP password is sealed with `lib/crypto/seal.ts` and never sent back to the browser.
- No client data in tests or seeds.

## Review Focus

- A company with no saved settings at all (every imported company today): every section renders with defaults and nothing throws → test in Task 1.
- Saving one section must not wipe another section's values → test in Task 1.
- Working hours that cross midnight or a day marked closed: automations wait until the next open time, never send at night → test in Task 4.
- An archive window of 0 or a negative number, or a review link that is not https → rejected with a field error, not saved → test in Task 1.
- The logo upload: a non-image or a file over 2 MB is refused; the old logo stays → test in Task 2.

---

## File Structure

- Create `app/src/lib/settings/company.ts` — schemas, defaults, read/save, `isOpenAt(hours, tz, date)`, `nextOpenAt(...)`.
- Create `app/src/app/(app)/settings/general/sections/*.tsx` — one client form per section (company, region, customers, complaints, rating, campaigns, mail).
- Modify `app/src/app/(app)/settings/page.tsx` — the section page with an anchored list.
- Modify `app/src/app/(app)/settings/actions.ts` — `saveSettingsSectionAction(section, formData)`, `uploadLogoAction(formData)`; remove `saveGeneralAction`.
- Modify consumers: `src/worker/index.ts` (archive window/switch), `src/lib/forms/service.ts` (duplicate rule via module), `src/lib/templates/render.ts` (+ `company.phone`, `company.review_link`), `src/lib/automation/engine.ts` (working-hours aware sends), `src/lib/automation/starter.ts` (rating rule uses the threshold + review link variable).
- Tests: `app/tests/company-settings.test.ts`, extend `tests/automation.test.ts`, `tests/templates.test.ts`.

## Sections (what the page holds)

| Section | Keys | Used by |
|---|---|---|
| بيانات الشركة | legalNameAr, legalNameEn, licenseNo, trn, address, phone, email, website, logo | template variables, emails, header |
| المنطقة والدوام | timeZone, currency, defaultLocale, workingHours (7 days: open, from, to) | dates, amounts, automations, campaigns |
| العملاء والتوزيع | defaultAssignee, intakeAlertUsers[], duplicateRule, archiveDays, autoArchive | ingest, forms, worker |
| الشكاوى | complaintWatchers {sales, admin, general} | complaints (existing) |
| التقييم وجوجل | reviewLink (https), goodRating 1–5, lowRatingAlertUsers[] | rating rule, `{{company.review_link}}` |
| الحملات | batchSize, intervalMin, intervalMax, dailyCap, optOutKeywords[] | campaigns (next plan) |
| البريد | mode platform/own, host, port, user, password (sealed), from | system emails for this company |

---

### Task 1: Settings module with defaults and validation

**Files:** Create `app/src/lib/settings/company.ts`; Test `app/tests/company-settings.test.ts`

**Interfaces — Produces:**
- `type CompanySettings = { company: {...}; region: {...}; customers: {...}; complaints: {...}; rating: {...}; campaigns: {...}; mail: {...} }` (fields per the table above; `mail.password` never present on reads, `mail.hasPassword: boolean` instead)
- `SECTIONS = ["company","region","customers","complaints","rating","campaigns","mail"] as const`
- `getCompanySettings(tx: Tx): Promise<CompanySettings>` — merges stored values over defaults
- `saveSection(actor: Actor, section: Section, input: unknown): Promise<void>` — zod-validates, throws `SettingsError(field, message)`, writes one row per section key `settings.<section>`, audits `settings.updated`
- Legacy keys keep working: `default_assignee_user_id`, `complaint_watchers`, `contacts.duplicate_rule` are read as fallbacks and written alongside.

- [ ] **Step 1: Write failing tests**
  - `defaults for a company with nothing saved` → `region.timeZone === "Asia/Dubai"`, `currency === "AED"`, `customers.archiveDays === 90`, `autoArchive === true`, `rating.goodRating === 4`, `campaigns.batchSize === 10`.
  - `saving one section keeps the others` → save `rating`, then `customers`; `rating.reviewLink` unchanged.
  - `rejects bad values` → `archiveDays: 0` → `SettingsError` field `archiveDays`; `reviewLink: "http://x"` → field `reviewLink`; `workingHours.sat.from: "25:00"` → field `workingHours`.
  - `agents can't save` → agent actor rejected.
  - `legacy keys are read` → insert `default_assignee_user_id = "ali"` only → `customers.defaultAssignee === "ali"`.
  - `mail password is sealed and never returned` → save with password → stored value ≠ plain text; read has `hasPassword: true`, no `password`.
- [ ] **Step 2:** `npx vitest run tests/company-settings.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement the module (zod `safeParse`, first issue → `SettingsError`).
- [ ] **Step 4:** Tests pass.
- [ ] **Step 5:** Commit `Company settings module: sections, defaults, validation`.

### Task 2: The settings page on the design

**Files:** Modify `settings/page.tsx`, `settings/actions.ts`, `messages/ar.json`, `messages/en.json`; Create `settings/general/sections/*.tsx`.

**Interfaces — Consumes:** `getCompanySettings`, `saveSection`, `SettingsError`. **Produces:** `saveSettingsSectionAction(section: Section, f: FormData): Promise<{ok:true}|{ok:false; field: string|null; error: string}>`, `uploadLogoAction(f: FormData)` (image/png|jpeg|webp|svg+xml, ≤ 2 MB, via `saveFile`, stores the file id in `company.logo`).

- Layout: page title + one line of help; anchored list of the 7 sections on the start side (sticky on desktop, a select on mobile); each section is a card with title, one-line explanation, fields in a two-column grid, its own Save button and a "saved" / field-error line. People pickers are searchable checklists of active users. Working hours: 7 rows (day, open switch, from, to), "copy Sunday to all".
- [ ] **Step 1:** Test `uploadLogo` refusal (pdf, 3 MB) in `company-settings.test.ts` → keeps previous logo.
- [ ] **Step 2:** Build sections and actions; field errors map to `settings.errors_<field>` texts.
- [ ] **Step 3:** Browser check (Playwright script) at 1440 and 400 px: save each section, reload, values kept; screenshot both widths.
- [ ] **Step 4:** Commit `General settings page: seven sections on the design`.

### Task 3: Consumers read the settings

**Files:** Modify `worker/index.ts`, `forms/service.ts`, `templates/render.ts`, `inbox/ingest.ts` (intake alert users), `lib/home.ts` / amount formatting (currency).

- `nightly()` uses `customers.autoArchive` and `customers.archiveDays` per company (env var only as fallback).
- New contact from WhatsApp or a form notifies `customers.intakeAlertUsers`.
- `render` gains `company.phone`, `company.email`, `company.review_link`, `company.legal_name`; listed in `VARIABLES`.
- [ ] **Step 1:** Tests: archive with `autoArchive=false` archives nothing; `archiveDays=30` archives a 40-day-old item; template renders `{{company.review_link}}`; intake alert reaches the chosen user.
- [ ] **Step 2–4:** implement, run, pass. **Step 5:** commit `Settings drive archiving, intake alerts and template variables`.

### Task 4: Working hours for automated sends

**Files:** Modify `lib/settings/company.ts` (`isOpenAt`, `nextOpenAt`), `lib/automation/engine.ts`; Test `tests/automation.test.ts`.

- `nextOpenAt(hours, tz, from: Date): Date` returns `from` when open, else the next opening time (handles closed days and Friday).
- Rule option `onlyInWorkingHours` (default on for `send_template`/`send_text`): a send due outside hours is scheduled for `nextOpenAt` (+ the usual 20–60 s spacing).
- [ ] **Step 1:** Tests: Thursday 23:00 Asia/Dubai with hours 08–20 and Friday closed → Saturday 08:00; inside hours → unchanged.
- [ ] **Step 2–4:** implement, run, pass. **Step 5:** commit `Automations send only in working hours`.

### Task 5: Rating settings drive the rating rule

**Files:** Modify `lib/automation/starter.ts`, `lib/automation/engine.ts` (condition value `setting:goodRating`); Test `tests/starter.test.ts`.

- Starter rule condition `form.score gte setting:goodRating`; Google template text uses `{{company.review_link}}`; low rating notifies `rating.lowRatingAlertUsers` (fallback: managers).
- [ ] **Step 1:** Tests: goodRating 5 → a 4 goes to the "otherwise" branch; review link rendered from settings.
- [ ] **Step 2–4:** implement, run, pass. **Step 5:** commit `Rating flow reads threshold, link and alert people from settings`.

### Task 6: Verify and ship

- [ ] Full `vitest`, `tsc`, `eslint` clean; screenshots of the page (desktop, mobile) checked against the design canvas.
- [ ] Tick the matching lines in `docs/parity-checklist.md` (default assignee, intake alerts, complaint watchers, rating, archiving, working hours, currency) only after the browser check.
- [ ] Push; check `/api/health` version and the worker log on the server.
