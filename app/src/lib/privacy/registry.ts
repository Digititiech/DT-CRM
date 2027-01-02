/**
 * Who may read each table. Every table must be listed here: tests/privacy.test.ts fails for a table that is
 * missing, or whose database rule does not do what its class says. Adding a table = deciding who reads it.
 *
 * customer  a customer's data: only whoever may see that customer (or the thread, or the document)
 * own       the person's own rows
 * admin     managers and the system
 * config    the company's set-up, readable by all its staff: must hold nothing about a customer or an employee's chats
 * ledger    accounting entries: written by whoever issues a document, read only through services that check the reports permission
 * staff     the company's staff list (names, roles), readable by colleagues
 * platform  outside any company: sign-in and platform tables, never reached with a company's identity from a screen
 */
export type TableClass = "customer" | "own" | "admin" | "config" | "ledger" | "staff" | "platform";

export const TABLES: Record<string, TableClass> = {
  contact: "customer", contact_phone: "customer", contact_follower: "customer", contact_tag: "customer",
  conversation: "customer", message: "customer", work_item: "customer", work_item_note: "customer", work_item_watcher: "customer",
  form_submission: "customer", fin_doc: "customer", fin_doc_line: "customer", fin_payment: "customer", fin_sent: "customer",
  task: "own", notification: "own", notification_pref: "own", push_subscription: "own", conversation_star: "own", contact_list: "own",
  api_key: "admin", audit_log: "admin", automation_job: "admin", automation_rule: "admin", campaign: "admin", campaign_recipient: "admin",
  email_account: "admin", flow: "admin", flow_run: "admin", flow_step_log: "admin", flow_version: "admin", import_map: "admin",
  meta_asset: "admin", meta_connection: "admin", webhook_delivery: "admin", webhook_endpoint: "admin", whatsapp_lid: "admin",
  fin_expense: "admin", fin_supplier: "admin",
  fin_account: "config", fin_counter: "config", fin_item: "config", form: "config", integration_request: "config", message_template: "config",
  number_handler: "config", setting: "config", tag: "config", whatsapp_number: "config", work_item_type: "config",
  fin_journal: "ledger", fin_journal_line: "ledger",
  user: "staff",
  account: "platform", company: "platform", import_job: "platform", mail_log: "platform", meta_deletion: "platform", meta_event: "platform",
  password_token: "platform", platform_api_key: "platform", platform_api_log: "platform", platform_setting: "platform",
  platform_webhook: "platform", platform_webhook_delivery: "platform", session: "platform", two_factor: "platform", verification: "platform",
};

/** What each class's read rule must contain (one of the patterns). */
export const RULE: Record<Exclude<TableClass, "platform">, RegExp> = {
  customer: /can_see_contact|can_see_work_item|can_see_fin|agent_owner_or_follower|FROM (conversation cv|work_item w|fin_doc d)\b/,
  own: /app\.uid\(\)/,
  admin: /app\.role\(\)|app\.privileged\(\)/,
  config: /company_id = app\.cid\(\)/,
  ledger: /company_id = app\.cid\(\)/,
  staff: /company_id = app\.cid\(\)/,
};

/**
 * Database functions that run with more rights than their caller. Each one was read and is safe for the reason
 * given; a new one fails the tests until it is reviewed and listed.
 */
export const TRUSTED_FUNCTIONS: Record<string, string> = {
  agent_owner_or_follower: "yes/no about the caller", agent_owns_contact: "yes/no about the caller", agent_sees_contact: "yes/no about the caller",
  new_chat_usage: "two figures about one number of the caller's own company: how many new people today, and when last",
  claim_phone: "gives a phone to a number of the caller's own company, or says it is in use, never where",
  first_view_today: "yes/no about one entry in the log",
  agent_uses_number: "yes/no about the caller, live numbers only", agent_works_thread: "yes/no about the caller, live numbers only",
  is_group_contact: "says only whether a record is a group", can_see_work_item: "yes/no about the caller",
  api_key_lookup: "needs the hash of a 256-bit key", company_of_meta: "returns a company id for a signed event", company_of_number: "returns a company id for a signed event",
  fin_doc_by_token: "needs a 144-bit token", fin_payment_by_token: "needs a 144-bit token",
  integration_demand: "platform only (app.platform)", platform_audit: "platform only (app.platform)", platform_company_stats: "platform only, counts", platform_events: "platform only (app.platform)",
  meta_forget: "deletes one person's data on Meta's signed request", release_push_endpoint: "deletes one browser's alert address",
  new_card_responsible: "trigger", sync_cards_to_owner: "trigger", sync_owner_to_card: "trigger", touch_contact_from_conversation: "trigger", touch_contact_from_work_item: "trigger",
};

/** Addresses that open without signing in, and why. Any other page, route or action must check who is asking. */
export const PUBLIC: [RegExp, string][] = [
  [/^src\/app\/api\/auth\//, "sign-in itself"],
  [/^src\/app\/(login|forgot|setup|password\/\[token\])\//, "sign-in, first set-up (set-up code) and password links (one-time token)"],
  [/^src\/app\/(d|r)\/\[token\]\/|^src\/app\/api\/(d|r)\/\[token\]\//, "a customer's own document, by its secret link"],
  [/^src\/app\/f\/\[company\]\/\[form\]\//, "a public form: takes answers, shows none"],
  [/^src\/app\/demo\/\[token\]\//, "the demo account's visitor link: invented data"],
  [/^src\/app\/(developers|legal|site|help)\//, "public reading"],
  [/^src\/app\/(layout|page)\.tsx$|^src\/app\/(favicon\.ico|brand-icon|og|indexnow|llms\.txt|llms-full\.txt|robots\.txt|sitemap\.xml)/, "public files"],
  [/^src\/app\/api\/(health|platform\/logo|site\/request)\//, "health, the platform's logo, the sales page's request form"],
  [/^src\/app\/api\/(whatsapp\/webhook|meta\/(webhook|deauthorize|deletion))\//, "signed events (HMAC)"],
];
