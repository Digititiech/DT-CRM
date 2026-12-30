# Meta integration, phase 1: working plan

Governing: `meta-integration-builder-spec.md`; order: `meta-phase1-order.md`. Owner's later answers win (CLAUDE.md, 2026-12-30).
Branch `feat/meta`. Nothing goes to main without his go-ahead. Every step ends with tests; tests use a fake Meta, never a real account.

- [x] 1. Foundation (migration 0065): channel types, sign-ins and assets (one asset, one company, enforced by the database), raw signed event
      queue with repeat protection and retries, reply-window rules, platform Meta app settings (sealed), module access (approved / testers).
      `type <> 'email'` filters now name the QR types, so Meta channels can't leak into campaigns or QR-only sends.
- [ ] 2. Platform page for the Meta app (id, secret, version, approvals, testers, webhook address and token). Data-deletion page and callback.
- [ ] 3. Settings → Integrations → Meta: official sign-in, asset picker, modules, states, test button, reconnect, unlink with typed confirmation, audit.
- [ ] 4. Instagram and Messenger in the inbox: receive, send, media, buttons, reactions, receipts, window countdown, human-agent tag; customer identity
      without a phone (`ig:` / `fb:` address in contact_phone), profile, link and merge.
- [ ] 5. Official WhatsApp: Embedded Signup, sending, templates (create, submit, status, send), fee shown before sending, QR ⇄ official move with comparison.
- [ ] 6. Channel names and badges everywhere: «واتساب QR» / «واتساب Meta الرسمي», filters, reports, alerts, automation, finance, settings, help.
- [ ] 7. Comments: inbox, public reply, hide, delete, close, one private reply, mentions, keyword rules.
- [ ] 8. Flows: events, actions, limits (3 in a row, hourly, daily, hours, stop words, monthly spend), ready-message library, test on own account.
- [ ] 9. Add-on: feature, included amounts, meters, alerts at 80 % and 100 %, "request a pack", stop at the spend limit.
- [ ] 10. API, help, permissions, isolation tests, acceptance list with evidence, then the owner's own trial on «تجريبي 1» or Digiti Tech.

Where the documents disagree:
- Margin on Meta fees (spec §10, §16; order §6): dropped by the owner. Customers pay Meta directly.
- First trial on الدليل الشامل (spec §15) vs never first (spec §18): §18 is the owner's decision and wins.
- "Visual builder": the existing step builder (owner).
