/** Minimal GoHighLevel API v2 client for the importer (read-only). */
export class GhlClient {
  constructor(
    private token: string,
    readonly locationId: string,
    private fetchImpl: typeof fetch = fetch,
    private base = "https://services.leadconnectorhq.com",
  ) {}

  /** Whether a document link opens (its status code only; the file is not read). */
  async probe(url: string, withToken: boolean) {
    try {
      const r = await this.fetchImpl(url, { headers: { range: "bytes=0-0", ...(withToken ? { Authorization: `Bearer ${this.token}`, Version: "2021-07-28" } : {}) } });
      await r.body?.cancel();
      return r.status;
    } catch {
      return 0;
    }
  }

  async request<T = Record<string, unknown>>(method: "GET" | "POST", path: string, opts: { query?: Record<string, string | number | undefined>; body?: unknown } = {}): Promise<T> {
    const url = new URL(path, this.base);
    for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
    for (let attempt = 0; ; attempt++) {
      const res = await this.fetchImpl(url, {
        method,
        headers: {
          Authorization: `Bearer ${this.token}`,
          Version: "2021-07-28",
          Accept: "application/json",
          ...(opts.body ? { "Content-Type": "application/json" } : {}),
        },
        body: opts.body ? JSON.stringify(opts.body) : undefined,
      });
      if (res.status === 429 || res.status >= 500) {
        if (attempt >= 6) throw new Error(`GHL ${path} ${res.status} after retries`);
        const wait = Number(res.headers.get("retry-after")) * 1000 || Math.min(30000, 1000 * 2 ** attempt);
        await new Promise((r) => setTimeout(r, wait));
        continue;
      }
      const text = await res.text();
      if (!res.ok) throw new Error(`GHL ${method} ${path} ${res.status}: ${text.slice(0, 300)}`);
      return (text ? JSON.parse(text) : {}) as T;
    }
  }
}
