import { useMessages } from "next-intl";

/** The company's currency and phone code in components. src/i18n/request.ts brings them with the texts. */
export function useRegion() {
  const m = useMessages() as { _currency?: string; _dial?: string };
  return { currency: m._currency ?? "AED", dial: m._dial ?? "971" };
}
