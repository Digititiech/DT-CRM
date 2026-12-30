import { describe, expect, it } from "vitest";
import { clampView, FIT, MAX_ZOOM, zoomAt } from "../src/lib/zoom";

const pic = { w: 400, h: 300 }, stage = { w: 800, h: 600 };
describe("zooming a photo", () => {
  it("keeps the point under the pointer in place while the photo is larger than the screen", () => {
    const a = zoomAt(FIT, 4, 50, 30, pic, stage);
    // The spot of the photo that was at (50, 30) is still there.
    expect((50 - a.x) / a.s).toBeCloseTo(50);
    expect((30 - a.y) / a.s).toBeCloseTo(30);
  });
  it("stays between fitted and the limit, and returns to the centre when fitted", () => {
    expect(zoomAt(FIT, 100, 0, 0, pic, stage).s).toBe(MAX_ZOOM);
    expect(zoomAt({ s: 3, x: 100, y: 80 }, 0.2, 10, 10, pic, stage)).toEqual(FIT);
  });
  it("cannot be dragged past its edges, nor at all where it is smaller than the screen", () => {
    expect(clampView({ s: 3, x: 9999, y: -9999 }, pic, stage)).toEqual({ s: 3, x: 200, y: -150 });
    expect(clampView({ s: 1.5, x: 40, y: 40 }, pic, stage)).toEqual({ s: 1.5, x: 0, y: 0 });
  });
});
