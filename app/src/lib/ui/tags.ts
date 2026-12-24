/** Tag colours from the design, picked from the tag name so a tag keeps its colour. */
const PAIRS = [
  ["#EDE9FE", "#5B21B6"],
  ["#DCFCE7", "#166534"],
  ["#E0F2FE", "#075985"],
  ["#FEE2E2", "#991B1B"],
  ["#FEF3C7", "#92400E"],
  ["#FCE7F3", "#9D174D"],
];
export function tagColors(name: string) {
  let h = 0;
  for (const ch of name.toLowerCase()) h = (h * 33 + ch.charCodeAt(0)) >>> 0;
  const [bg, fg] = PAIRS[h % PAIRS.length];
  return { background: bg, color: fg };
}
