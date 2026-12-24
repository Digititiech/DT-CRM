import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/** AES-256-GCM with a key derived from BETTER_AUTH_SECRET and a purpose label. */
function key(purpose: string) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 16) throw new Error("BETTER_AUTH_SECRET is not set");
  return createHash("sha256").update(`${secret}:${purpose}`).digest();
}

export function seal(plain: string, purpose: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(purpose), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64")).join(".");
}

export function unseal(sealed: string, purpose: string) {
  const [iv, tag, enc] = sealed.split(".").map((p) => Buffer.from(p, "base64"));
  const d = createDecipheriv("aes-256-gcm", key(purpose), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
}

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
