/** Soft avatar colours from the design, picked from the name so a person keeps their colour. */
const PAIRS = [
  ["#FFEDD5", "#9A3412"],
  ["#DBEAFE", "#1E40AF"],
  ["#DCFCE7", "#166534"],
  ["#FCE7F3", "#9D174D"],
  ["#E0E7FF", "#3730A3"],
  ["#FEF3C7", "#92400E"],
];
export function avatarColors(seed: string) {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [bg, fg] = PAIRS[h % PAIRS.length];
  return { background: bg, color: fg };
}
export const initialOf = (name: string | null | undefined, fallback = "؟") => (name?.trim() ? name.trim().charAt(0) : fallback);
