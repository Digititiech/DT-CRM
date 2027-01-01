/** The draft campaign customers are being picked for, remembered in this tab while the customers page is filtered and paged. */
export type CampaignTarget = { id: string; name: string };
const KEY = "dt.campaign-target";
const EVENT = "campaign-target";

export function startPicking(c: CampaignTarget | null) {
  try {
    if (c) sessionStorage.setItem(KEY, JSON.stringify(c));
    else sessionStorage.removeItem(KEY);
  } catch {
    // Private windows may refuse storage: the "add to a saved campaign" menu still works.
  }
  window.dispatchEvent(new Event(EVENT));
}
export const readTarget = () => {
  try {
    return sessionStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
};
export const onTarget = (fn: () => void) => {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
};
