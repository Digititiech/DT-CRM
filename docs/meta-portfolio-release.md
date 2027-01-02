# Meta portfolio fix: conditional release and rollback (Mi'mar's verdict, 2027-01-02 13:33)

Not a confirmed fix. Cause 1 (missing target_ids read as "none") is accepted. `business_management` and the real link are unproven.
Order of steps; nothing is skipped:

1. Owner, in the Meta app: make a NEW login configuration (a copy of the messages one plus `business_management`). The old one stays untouched.
2. Owner's yes to publish. Push the approved commit to `publish`.
3. Check /api/health version, migrate exit 0, worker log, privacy check 0 differences.
4. Owner puts the new configuration's id in Platform -> Settings -> Meta (messages), and keeps only the trial company in the trial list.
5. At once, on "Tajribi 1": link with portfolio Yousef Ahmad, page Digiti Tech, @digititech1. Then "test link" on both.
6. Proof that events arrive: the owner writes to the page and the account from a personal account; "last event" on the platform's Meta page must move.
   Messages do not show in the inbox yet (order 2027-01-01, item 3). DT-CRM sends nothing.

Pass: both assets linked, both tests green, last event moved for page and instagram.
Fail: "copy the record", send it, stop. One attempt, then a decision.

Rollback, smallest first:
- A. Put the old configuration id back (one field, no release).
- B. Take the trial company out of the trial list: the module closes to everyone.
- C. (Later commits were published since: do not push `rollback/meta-portfolio`; `git revert 2125823` on top of main instead, test, then publish.) No migration in this release, so nothing in the
  database has to go back. Assets linked meanwhile: unlink them in the program BEFORE C (the old code unsubscribes Instagram at the wrong address).
- At Meta: remove DT-CRM from the portfolio's connected apps.

Who is affected while it is a trial: only companies in the trial list. WhatsApp QR, finance, campaigns are not touched.
