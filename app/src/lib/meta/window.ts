/**
 * When a reply is allowed (spec §2, §4; owner's answers 2026-12-30). Decided before anything is sent.
 * Instagram and Messenger:
 *  - free for 24 h after the customer's last message;
 *  - a customer who came from an ad: an EMPLOYEE may answer freely for 7 days from that first message;
 *  - after that, an employee may still answer until 7 days after the last message with the human-agent tag, if Meta approved it;
 *  - anything automatic: the 24 hours only, never the tag, also when the customer came from an ad.
 * Official WhatsApp: free for 24 h; after that only a template Meta approved.
 * No imports: the composer shows the same answer the server enforces.
 */
const H = 3600e3;
export const DAY_MS = 24 * H;
export const WEEK_MS = 7 * DAY_MS;

export type MetaChannel = "instagram" | "messenger" | "whatsapp_meta";
export type WindowInput = {
  channel: MetaChannel;
  /** The customer's last message on this channel; null = they never wrote. */
  lastInboundAt: Date | null;
  /** Their first message after pressing an ad, when they came from one. */
  adStartedAt?: Date | null;
  /** Meta approved the Human Agent feature for our app. */
  humanAgent: boolean;
};
export type ReplyWindow = {
  /** open: write freely; human: an employee only, tagged; template: an approved template only; closed: nothing. */
  state: "open" | "human" | "template" | "closed";
  /** When the current state ends; null when nothing is counting down. */
  until: Date | null;
  /** Automatic replies stop here; null when they are already stopped. */
  autoUntil: Date | null;
};

export function replyWindow(i: WindowInput, now = new Date()): ReplyWindow {
  const t = now.getTime();
  const last = i.lastInboundAt?.getTime();
  const shut = i.channel === "whatsapp_meta" ? "template" : "closed";
  if (last === undefined) return { state: shut, until: null, autoUntil: null };
  const day = last + DAY_MS;
  const autoUntil = t < day ? new Date(day) : null;
  if (i.channel === "whatsapp_meta") return t < day ? { state: "open", until: new Date(day), autoUntil } : { state: "template", until: null, autoUntil };
  const free = Math.max(day, i.adStartedAt ? i.adStartedAt.getTime() + WEEK_MS : 0);
  if (t < free) return { state: "open", until: new Date(free), autoUntil };
  if (i.humanAgent && t < last + WEEK_MS) return { state: "human", until: new Date(last + WEEK_MS), autoUntil };
  return { state: "closed", until: null, autoUntil };
}

export type SendCheck = { ok: true; tag: "HUMAN_AGENT" | null } | { ok: false; reason: "never_wrote" | "window_closed" | "auto_window_closed" | "template_needed" };

/** May this message go now? `by`: an employee typing, or anything automatic (flows, rules, API, agents). */
export function maySend(i: WindowInput, by: "human" | "auto", opts: { template?: boolean } = {}, now = new Date()): SendCheck {
  if (i.channel === "whatsapp_meta" && opts.template) return { ok: true, tag: null };
  const w = replyWindow(i, now);
  if (w.state === "template") return { ok: false, reason: "template_needed" };
  if (!i.lastInboundAt) return { ok: false, reason: "never_wrote" };
  if (by === "auto") return w.autoUntil ? { ok: true, tag: null } : { ok: false, reason: "auto_window_closed" };
  if (w.state === "open") return { ok: true, tag: null };
  if (w.state === "human") return { ok: true, tag: "HUMAN_AGENT" };
  return { ok: false, reason: "window_closed" };
}
