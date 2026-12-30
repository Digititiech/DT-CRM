import { kindOf } from "@/lib/files/kind";

/**
 * Messages and files on their way out. They show in the chat at once and go out behind it, so the message box is free for the next
 * message. The outbox belongs to the browser tab, not to a chat: moving to another chat or closing the side drawer (an
 * iframe) does not stop an upload; only leaving the program does, and the browser asks first.
 */
export type OutItem = {
  /** Also the message's id on the server: a second try is the same message. */
  id: string;
  conversationId: string;
  kind: "text" | "image" | "video" | "audio" | "document";
  name: string;
  size: number;
  url: string;
  /** The file's caption, or the written message itself. */
  caption: string | null;
  voice: boolean;
  seconds: number;
  scheduled: boolean;
  at: string;
  /** queued → uploading → sending (ours has it, WhatsApp not yet) → done. waiting: the connection dropped, tries again by itself. */
  state: "queued" | "uploading" | "sending" | "waiting" | "failed" | "done";
  /** 0 to 1 */
  progress: number;
  error: string | null;
};
export type OutFile = { file: File; caption?: string | null; voice?: boolean; seconds?: number };
export type OutOptions = { replyTo?: string | null; fromNumber?: string | null; scheduleAt?: string | null };
type Answer = { status: number; ok?: boolean; error?: string };
/** Sends one form and tells how far it is. abort() stops it. */
export type Transport = (url: string, body: FormData, progress: (part: number) => void) => { done: Promise<Answer>; abort: () => void };

const AT_ONCE = 3;
const WAITS = [2_000, 5_000, 15_000, 30_000, 60_000];

export const xhr: Transport = (url, body, progress) => {
  const x = new XMLHttpRequest();
  const done = new Promise<Answer>((resolve) => {
    x.open("POST", url);
    x.upload.onprogress = (e) => { if (e.lengthComputable && e.total) progress(e.loaded / e.total); };
    x.upload.onload = () => progress(1);
    x.onload = () => {
      let a: { ok?: boolean; error?: string } = {};
      try { a = JSON.parse(x.responseText) as typeof a; } catch {}
      resolve({ status: x.status, ok: a.ok, error: a.error });
    };
    x.onerror = x.onabort = x.ontimeout = () => resolve({ status: 0 });
  });
  x.send(body);
  return { done, abort: () => x.abort() };
};

type Job = { item: OutItem; body: FormData; tries: number; abort?: () => void; wake?: () => void; gone?: boolean };

export class Outbox {
  private jobs = new Map<string, Job>();
  private list: OutItem[] = [];
  private listeners = new Set<() => void>();
  private line: Job[][] = [];
  private running = 0;
  /** Written messages of one chat go one after the other, in the order they were written, and never wait for a file. */
  private written = new Map<string, Promise<void>>();
  constructor(private send: Transport = xhr, private waits: number[] = WAITS) {}

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };
  items = () => this.list;
  /** Files only: a written message is gone in a moment, and nobody should be asked about it. */
  busy = () => this.list.some((x) => x.kind !== "text" && x.state !== "done" && x.state !== "failed");

  addText(conversationId: string, text: string, o: OutOptions = {}) {
    const id = crypto.randomUUID();
    const body = new FormData();
    body.set("id", id);
    body.set("text", text);
    if (o.replyTo) body.set("replyTo", o.replyTo);
    if (o.fromNumber) body.set("fromNumber", o.fromNumber);
    if (o.scheduleAt) body.set("scheduleAt", o.scheduleAt);
    const j: Job = { body, tries: 0, item: { id, conversationId, kind: "text", name: "", size: 0, url: "", caption: text, voice: false, seconds: 0, scheduled: !!o.scheduleAt, at: new Date().toISOString(), state: "queued", progress: 0, error: null } };
    this.jobs.set(id, j);
    this.list = [...this.list, j.item];
    this.tell();
    this.say(j);
  }
  private say(j: Job) {
    const c = j.item.conversationId;
    this.written.set(c, (this.written.get(c) ?? Promise.resolve()).then(() => this.one(j)));
  }

  /** One message per file, in order. Another batch, and written messages, do not wait for this one. */
  add(conversationId: string, files: OutFile[], o: OutOptions = {}) {
    const batch = files.map((f, i): Job => {
      const id = crypto.randomUUID();
      const body = new FormData();
      const put = (k: string, v?: string | null) => { if (v) body.set(k, v); };
      put("id", id);
      put("caption", f.caption);
      put("replyTo", i === 0 ? o.replyTo : null);
      put("fromNumber", o.fromNumber);
      put("scheduleAt", o.scheduleAt);
      if (f.voice) { body.set("voice", "1"); body.set("seconds", String(f.seconds ?? 1)); }
      body.set("file", f.file, f.file.name);
      return {
        body, tries: 0,
        item: {
          id, conversationId, kind: f.voice ? "audio" : kindOf(f.file.type), name: f.file.name, size: f.file.size, url: URL.createObjectURL(f.file), caption: f.caption || null,
          voice: !!f.voice, seconds: f.seconds ?? 0, scheduled: !!o.scheduleAt, at: new Date().toISOString(), state: "queued", progress: 0, error: null,
        },
      };
    });
    for (const j of batch) this.jobs.set(j.item.id, j);
    this.list = [...this.list, ...batch.map((j) => j.item)];
    this.tell();
    this.line.push(batch);
    this.next();
  }

  retry(id: string) {
    const j = this.jobs.get(id);
    if (!j || j.item.state !== "failed") return;
    j.tries = 0;
    this.set(j, { state: "queued", progress: 0, error: null });
    if (j.item.kind === "text") return this.say(j);
    this.line.push([j]);
    this.next();
  }

  /** Stops and forgets a file (also one that is done or whose message the chat already shows). */
  drop(id: string) {
    const j = this.jobs.get(id);
    if (!j) return;
    j.gone = true;
    this.jobs.delete(id);
    this.list = this.list.filter((x) => x.id !== id);
    j.abort?.();
    j.wake?.();
    // A moment later: the picture may still be on the screen.
    if (j.item.url) setTimeout(() => URL.revokeObjectURL(j.item.url), 5_000);
    this.tell();
  }

  /** The connection is back: do not sit out the wait. */
  wake = () => { for (const j of this.jobs.values()) j.wake?.(); };

  private tell() { for (const fn of [...this.listeners]) fn(); }
  private set(j: Job, v: Partial<OutItem>) {
    if (j.gone) return;
    j.item = { ...j.item, ...v };
    this.list = this.list.map((x) => (x.id === j.item.id ? j.item : x));
    this.tell();
  }
  private next() {
    while (this.running < AT_ONCE && this.line.length) {
      const batch = this.line.shift()!;
      this.running++;
      void (async () => {
        for (const j of batch) await this.one(j);
        this.running--;
        this.next();
      })();
    }
  }
  private async one(j: Job) {
    while (!j.gone) {
      this.set(j, { state: "uploading", progress: 0 });
      const { done, abort } = this.send(`/api/inbox/send/${j.item.conversationId}`, j.body, (p) => {
        // Not for every byte: the chat would redraw all the time.
        if (p >= 1) this.set(j, { state: "sending", progress: 1 });
        else if (p - j.item.progress >= 0.01) this.set(j, { progress: p });
      });
      j.abort = abort;
      const a = await done;
      j.abort = undefined;
      if (j.gone) return;
      if (a.ok) {
        this.set(j, { state: "done", progress: 1 });
        // An open chat takes it off as soon as it shows the message itself; this is for a chat nobody has open.
        const tidy = setTimeout(() => this.drop(j.item.id), 60_000) as unknown as { unref?: () => void };
        tidy.unref?.();
        return;
      }
      // No answer, or the program is restarting: the same message is offered again, and the server knows it by its id.
      if (a.status === 0 || (a.status >= 502 && a.status <= 504)) {
        const wait = this.waits[j.tries++];
        if (wait !== undefined) {
          this.set(j, { state: "waiting" });
          await new Promise<void>((r) => {
            const timer = setTimeout(r, wait);
            j.wake = () => { clearTimeout(timer); r(); };
          });
          j.wake = undefined;
          continue;
        }
        return this.set(j, { state: "failed", error: "network" });
      }
      return this.set(j, { state: "failed", error: a.error ?? (a.status === 413 ? "16 MB" : a.status === 401 ? "unauthorized" : "send failed") });
    }
  }
}

type Host = Window & { __dtOutbox?: Outbox };
/** The tab's outbox. The side drawer's page uses the one of the page around it, which outlives the drawer. */
export function getOutbox(): Outbox {
  try {
    const top = window.top as Host | null;
    if (top?.__dtOutbox) return top.__dtOutbox;
  } catch {} // another site around us
  const me = window as Host;
  if (!me.__dtOutbox) {
    const o = new Outbox();
    me.__dtOutbox = o;
    window.addEventListener("online", o.wake);
    window.addEventListener("beforeunload", (e) => { if (o.busy()) e.preventDefault(); });
  }
  return me.__dtOutbox;
}
const NONE: OutItem[] = [];
export const outboxStore = {
  subscribe: (fn: () => void) => getOutbox().subscribe(fn),
  get: () => getOutbox().items(),
  server: () => NONE,
};
