import { describe, expect, it } from "vitest";
import { Outbox, type Transport } from "../src/lib/client/outbox";

const file = (name: string, type = "video/mp4") => new File(["x".repeat(100)], name, { type });
const tick = () => new Promise((r) => setTimeout(r, 5));
/** A line whose answers the test gives. */
function wire() {
  const calls: { url: string; body: FormData; progress: (n: number) => void; answer: (a: { status: number; ok?: boolean; error?: string }) => void; aborted: boolean }[] = [];
  const send: Transport = (url, body, progress) => {
    let answer!: (a: { status: number }) => void;
    const done = new Promise<{ status: number }>((r) => { answer = r; });
    const c = { url, body, progress, answer, aborted: false };
    calls.push(c);
    return { done, abort: () => { c.aborted = true; answer({ status: 0 }); } };
  };
  return { calls, send };
}

describe("the outbox", () => {
  it("shows a file at once, tells how far it is, and lets the next one go beside it", async () => {
    const w = wire(), o = new Outbox(w.send);
    o.add("c1", [{ file: file("long.mp4"), caption: "أ" }]);
    o.add("c1", [{ file: file("photo.jpg", "image/jpeg") }]);
    expect(o.items().map((x) => [x.name, x.kind, x.caption])).toEqual([["long.mp4", "video", "أ"], ["photo.jpg", "image", null]]);
    expect(w.calls).toHaveLength(2);
    w.calls[0].progress(0.4);
    expect(o.items()[0]).toMatchObject({ state: "uploading", progress: 0.4 });
    w.calls[1].answer({ status: 200, ok: true });
    await tick();
    expect(o.items().map((x) => x.state)).toEqual(["uploading", "done"]);
    w.calls[0].progress(1);
    expect(o.items()[0].state).toBe("sending");
    expect(o.busy()).toBe(true);
  });
  it("keeps the order of files picked together, quoting only with the first", async () => {
    const w = wire(), o = new Outbox(w.send);
    o.add("c1", [{ file: file("1.mp4") }, { file: file("2.mp4") }], { replyTo: "m9", fromNumber: "n1" });
    expect(w.calls).toHaveLength(1);
    w.calls[0].answer({ status: 200, ok: true });
    await tick();
    expect(w.calls.map((c) => [c.body.get("replyTo"), c.body.get("fromNumber")])).toEqual([["m9", "n1"], [null, "n1"]]);
  });
  it("offers the same message again after a lost connection, then says it failed; a press tries once more", async () => {
    const w = wire(), o = new Outbox(w.send, [1]);
    o.add("c1", [{ file: file("a.mp4") }]);
    w.calls[0].answer({ status: 0 });
    await new Promise((r) => setTimeout(r, 15));
    expect(w.calls).toHaveLength(2);
    expect(w.calls[1].body.get("id")).toBe(w.calls[0].body.get("id"));
    w.calls[1].answer({ status: 502 });
    await tick();
    expect(o.items()[0]).toMatchObject({ state: "failed", error: "network" });
    expect(o.busy()).toBe(false);
    o.retry(o.items()[0].id);
    expect(w.calls).toHaveLength(3);
  });
  it("does not repeat what the server refused, and carries on with the rest", async () => {
    const w = wire(), o = new Outbox(w.send);
    o.add("c1", [{ file: file("a.mp4") }, { file: file("b.mp4") }]);
    w.calls[0].answer({ status: 200, ok: false, error: "number is not linked" });
    await tick();
    expect(o.items()[0]).toMatchObject({ state: "failed", error: "number is not linked" });
    expect(w.calls).toHaveLength(2);
  });
  it("written messages leave at once beside a long upload, one after the other", async () => {
    const w = wire(), o = new Outbox(w.send);
    for (const n of ["a", "b", "c", "d"]) o.add("c1", [{ file: file(`${n}.mp4`) }]); // the line is full
    o.addText("c1", "أولاً");
    o.addText("c1", "ثانياً");
    await tick();
    const texts = () => w.calls.filter((c) => c.body.get("text")).map((c) => c.body.get("text"));
    expect(texts()).toEqual(["أولاً"]);
    w.calls.find((c) => c.body.get("text"))!.answer({ status: 200, ok: true });
    await tick();
    expect(texts()).toEqual(["أولاً", "ثانياً"]);
  });
  it("cancelling stops the upload and takes it away", async () => {
    const w = wire(), o = new Outbox(w.send);
    o.add("c1", [{ file: file("a.mp4") }]);
    o.drop(o.items()[0].id);
    await tick();
    expect(w.calls[0].aborted).toBe(true);
    expect(o.items()).toEqual([]);
    expect(w.calls).toHaveLength(1);
  });
  it("wakes at once when the connection is back", async () => {
    const w = wire(), o = new Outbox(w.send, [60_000]);
    o.add("c1", [{ file: file("a.mp4") }]);
    w.calls[0].answer({ status: 0 });
    await tick();
    expect(o.items()[0].state).toBe("waiting");
    o.wake();
    await tick();
    expect(w.calls).toHaveLength(2);
  });
});
