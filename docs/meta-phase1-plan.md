# Meta integration, phase 1: working plan

Governing: `meta-integration-builder-spec.md`; order: `meta-phase1-order.md`. Owner's later answers win (CLAUDE.md, 2026-12-30).
Branch `feat/meta`. Nothing goes to main without his go-ahead. Every step ends with tests; tests use a fake Meta, never a real account.

- [x] 1. Foundation (migration 0065): channel types, sign-ins and assets (one asset, one company, enforced by the database), raw signed event
      queue with repeat protection and retries, reply-window rules, platform Meta app settings (sealed), module access (approved / testers).
      `type <> 'email'` filters now name the QR types, so Meta channels can't leak into campaigns or QR-only sends.
- [x] 2. Platform page for the Meta app (id, secret, version, approvals, testers, webhook address and token). Data-deletion page and callback.
- [x] 3. Settings → Integrations → Meta (own entry in the settings menu): official sign-in, asset picker, modules, states, test button, reconnect,
      unlink with typed confirmation, audit. Sign-in is Meta's Unified Login through Facebook Login for Business (Graph v27.0, a login configuration
      per module, business system-user token). Nothing shows to companies until the platform's Meta app is saved (lib/platform/rollout.ts).
      Still to do with it: the worker runs processEvents and checks links from time to time (with step 4).
      To confirm on a real app: assets are listed from debug_token granular_scopes; permission names in links.ts NEEDS; the person's id in Meta's
      deletion callback being the one we stored.
- [x] 3b. (2027-01-01, order `docs/meta-order-2027-01-01.md`, items 1, 2, 4) lib/meta/setup.ts: address self test, log of Meta's checks (never the token), each
      product's subscription read from Meta, Messenger registered from our page (Meta allows that for pages only), what to choose per login configuration.
      `docs/meta-review-pack.md` is the review draft. Our address answered correctly before this too: why Meta refused is still unknown until the log shows it.
      To confirm on a real account: Instagram's per-account subscription (`/<ig id>/subscribed_apps` in links.ts) may have to go through the linked Page.
      Live 2027-01-02 (d76e220): self test passes, app id and secret accepted by Meta, Messenger registered from our page at 00:16 Muscat (Meta's check reached us and
      passed, all nine fields on). So Meta reaches the server; the earlier refusals were most likely a mistyped token. Instagram and official WhatsApp remain.
      **Owner, 2027-01-02: item 3 (steps 4, 5, 7) does not start before Verify and save succeeds for all three channels.**
- [ ] 4. Instagram and Messenger in the inbox: receive, send, media, buttons, reactions, receipts, window countdown, human-agent tag; customer identity
      without a phone (`ig:` / `fb:` address in contact_phone), profile, link and merge.
- [ ] 5. Official WhatsApp: Embedded Signup, sending, templates (create, submit, status, send), fee shown before sending, QR ⇄ official move with comparison.
- [ ] 6. Channel names and badges everywhere: «واتساب QR» / «واتساب Meta الرسمي», filters, reports, alerts, automation, finance, settings, help.
- [ ] 7. Comments: inbox, public reply, hide, delete, close, one private reply, mentions, keyword rules.
- [ ] 8. Flows: events, actions, limits (3 in a row, hourly, daily, hours, stop words, monthly spend), ready-message library, test on own account.
- [ ] 9. Add-on: feature, included amounts, meters, alerts at 80 % and 100 %, "request a pack", stop at the spend limit.
- [ ] 10. API, help, permissions, isolation tests, acceptance list with evidence, then the owner's own trial on «تجريبي 1» or Digiti Tech.

Owner's answers (2026-12-30): trial company Digiti Tech. The 1,000 automatic replies count Instagram and Messenger only; official WhatsApp has no
quota. An official WhatsApp number does not count in the package's numbers. The Meta app and business verification are being made by him.

Where the documents disagree:
- Margin on Meta fees (spec §10, §16; order §6): dropped by the owner. Customers pay Meta directly.
- First trial on الدليل الشامل (spec §15) vs never first (spec §18): §18 is the owner's decision and wins.
- "Visual builder": the existing step builder (owner).
