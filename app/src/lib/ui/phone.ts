/** Readable phone: +971 50 123 4567 for UAE mobiles, light grouping otherwise. Input: digits without "+". */
export function formatPhone(digits: string) {
  if (digits.startsWith("tenant-")) return "—"; // platform CRM record with no known phone
  if (digits.startsWith("email:")) return digits.slice(6); // reached by email only
  const d = digits.replace(/\D/g, "");
  if (/^971\d{9}$/.test(d)) return `+971 ${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8)}`;
  if (/^968\d{8}$/.test(d)) return `+968 ${d.slice(3, 7)} ${d.slice(7)}`;
  if (/^966\d{9}$/.test(d)) return `+966 ${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8)}`;
  return `+${d.replace(/(\d{3})(?=\d{4,})/g, "$1 ")}`;
}
