import type { MessagingProvider } from "./types";
import { gowaFromEnv } from "./gowa";

let provider: MessagingProvider | null = null;

/** The configured provider. Swap adapters here (WuzAPI, Meta Cloud API). */
export function messaging(): MessagingProvider {
  provider ??= gowaFromEnv();
  return provider;
}

export function setMessagingForTests(p: MessagingProvider | null) {
  provider = p;
}

export const webhookUrl = () => process.env.WEBHOOK_URL ?? "http://app:3000/api/whatsapp/webhook";
export const webhookSecret = () => {
  const s = process.env.GOWA_WEBHOOK_SECRET;
  if (!s) throw new Error("GOWA_WEBHOOK_SECRET is not set");
  return s;
};
