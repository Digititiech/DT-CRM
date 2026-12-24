/** Setting keys shared by several modules (no imports, so anything can use them). */
export const DEFAULT_ASSIGNEE_KEY = "default_assignee_user_id";
export const COMPLAINT_WATCHERS_KEY = "complaint_watchers"; // { sales: userId[], admin: userId[], general: userId[] }
export const DUPLICATE_RULE_KEY = "contacts.duplicate_rule";
/** Built-in routing switches (on unless set to false): owner by sales number; followers when an owned customer writes to another number. */
export const ROUTING_BY_NUMBER_KEY = "routing.by_number";
export const ROUTING_FOLLOW_KEY = "routing.follow_other_number";
