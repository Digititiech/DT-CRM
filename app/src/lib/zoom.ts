/** Zoom and pan of a picture centred in a stage. x and y move its centre; s is its scale. */
export type View = { s: number; x: number; y: number };
export type Size = { w: number; h: number };
export const FIT: View = { s: 1, x: 0, y: 0 };
export const MAX_ZOOM = 6;

/** Never past the picture's edges, never smaller than fitted. */
export function clampView(v: View, pic: Size, stage: Size): View {
  const s = Math.min(MAX_ZOOM, Math.max(1, v.s));
  if (s === 1) return FIT;
  const mx = Math.max(0, (pic.w * s - stage.w) / 2), my = Math.max(0, (pic.h * s - stage.h) / 2);
  return { s, x: Math.min(mx, Math.max(-mx, v.x)), y: Math.min(my, Math.max(-my, v.y)) };
}

/** Scales around a point (measured from the stage's centre), so what is under the finger or the mouse stays there. */
export function zoomAt(v: View, s: number, px: number, py: number, pic: Size, stage: Size): View {
  const to = Math.min(MAX_ZOOM, Math.max(1, s)), k = to / v.s;
  return clampView({ s: to, x: px - (px - v.x) * k, y: py - (py - v.y) * k }, pic, stage);
}
