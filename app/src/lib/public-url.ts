/**
 * The site's public address for absolute redirects. Behind Caddy the request URL is the
 * container's own (http://0.0.0.0:3000), so use the configured URL, then the proxy headers.
 */
export function publicBase(req: Request) {
  const env = process.env.BETTER_AUTH_URL;
  if (env) return env.replace(/\/$/, "");
  const h = req.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (host) return `${h.get("x-forwarded-proto") ?? "https"}://${host}`;
  return new URL(req.url).origin;
}
