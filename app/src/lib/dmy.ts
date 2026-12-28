/** Dates people read and type as dd/mm/yyyy; addresses and forms carry yyyy-mm-dd. */
export const isoToDmy = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split("-").reverse().join("/") : "");

/** "5/1/2027", "05-01-2027", "05012027", Arabic digits too. Null when it is not a real day. */
export function dmyToIso(text: string): string | null {
  const s = text.trim().replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660));
  const m = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/.exec(s) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(s);
  if (!m) return null;
  const iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
}
