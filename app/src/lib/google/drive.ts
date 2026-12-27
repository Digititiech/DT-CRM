/**
 * The platform's Google Drive connection (Platform → Settings → «الربط»). General purpose: any
 * platform feature can store files through it; backups are the first. The operator's own OAuth
 * client is typed into the page and sealed; the scope is drive.file, so only files this program
 * created are ever visible to it.
 */
import { createHash } from "node:crypto";
import { getDb, type Db } from "@/db/client";
import { seal, unseal } from "@/lib/crypto/seal";
import { readPlatform, writePlatform } from "@/lib/platform/kv";

const KEY = "google_drive";
const PURPOSE = "google-drive";
const SCOPES = "openid email https://www.googleapis.com/auth/drive.file";
const API = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const FOLDER = "application/vnd.google-apps.folder";
export const ROOT_FOLDER = "DT-CRM";
const CHUNK = 16 * 1024 * 1024; // Google wants multiples of 256 KB

type Saved = { clientId: string; secret: string; refresh?: string; email?: string; connectedAt?: string; broken?: boolean };
export type DriveStatus = { clientId: string; hasSecret: boolean; connected: boolean; email: string | null; connectedAt: string | null; broken: boolean };

export class DriveError extends Error {
  constructor(
    readonly code: "not_connected" | "reconnect" | "full" | "google",
    detail = "",
  ) {
    super(detail ? `${code}: ${detail}` : code);
  }
}

let http: typeof fetch = (...a) => fetch(...a);
let pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Tests replace Google with a fake. */
export function setDriveFetchForTests(f: typeof fetch | null) {
  http = f ?? ((...a) => fetch(...a));
  pause = f ? async () => {} : (ms) => new Promise((r) => setTimeout(r, ms));
}

export async function driveStatus(db: Db = getDb()): Promise<DriveStatus> {
  const v = await readPlatform<Saved>(KEY, db);
  return { clientId: v?.clientId ?? "", hasSecret: !!v?.secret, connected: !!v?.refresh, email: v?.email ?? null, connectedAt: v?.connectedAt ?? null, broken: !!v?.broken };
}

/** Saves the OAuth client. A blank secret keeps the saved one; another client drops the old sign-in. */
export async function saveDriveClient(v: { clientId: string; secret: string }, db: Db = getDb()) {
  const clientId = v.clientId.trim();
  const secret = v.secret.trim();
  if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(clientId)) throw new Error("clientId");
  const cur = await readPlatform<Saved>(KEY, db);
  const same = cur?.clientId === clientId;
  if (!secret && !(same && cur?.secret)) throw new Error("secret");
  await writePlatform(KEY, { ...(same ? cur : {}), clientId, secret: secret ? seal(secret, PURPOSE) : cur!.secret }, db);
}

export async function driveAuthUrl(redirectUri: string, state: string, db: Db = getDb()) {
  const v = await readPlatform<Saved>(KEY, db);
  if (!v?.clientId || !v.secret) throw new DriveError("not_connected");
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.search = new URLSearchParams({ client_id: v.clientId, redirect_uri: redirectUri, response_type: "code", scope: SCOPES, access_type: "offline", prompt: "consent", state }).toString();
  return u.toString();
}

async function token(v: Saved, body: Record<string, string>) {
  const r = await http("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: v.clientId, client_secret: unseal(v.secret, PURPOSE), ...body }),
  });
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; id_token?: string; scope?: string; error?: string };
  if (!r.ok || !j.access_token) throw new DriveError(j.error === "invalid_grant" ? "reconnect" : "google", j.error ?? String(r.status));
  return j;
}

/** Google sent the admin back with a code: keep the long-lived sign-in. */
export async function finishDriveConnect(code: string, redirectUri: string, db: Db = getDb()) {
  const v = await readPlatform<Saved>(KEY, db);
  if (!v) throw new DriveError("not_connected");
  const t = await token(v, { grant_type: "authorization_code", code, redirect_uri: redirectUri });
  // Google lets people untick a permission on the consent page.
  if (!t.refresh_token || !t.scope?.split(" ").includes("https://www.googleapis.com/auth/drive.file")) throw new DriveError("google", "permission_missing");
  let email = "";
  try {
    // Straight from Google over TLS, so the payload is trusted as is.
    email = (JSON.parse(Buffer.from(t.id_token!.split(".")[1], "base64url").toString()) as { email?: string }).email ?? "";
  } catch {}
  await writePlatform(KEY, { clientId: v.clientId, secret: v.secret, refresh: seal(t.refresh_token, PURPOSE), email, connectedAt: new Date().toISOString() }, db);
  return email;
}

/** Forgets the sign-in here and at Google. Files already in Drive stay. */
export async function disconnectDrive(db: Db = getDb()) {
  const v = await readPlatform<Saved>(KEY, db);
  if (v?.refresh) await http("https://oauth2.googleapis.com/revoke", { method: "POST", body: new URLSearchParams({ token: unseal(v.refresh, PURPOSE) }) }).catch(() => null);
  if (v) await writePlatform(KEY, { clientId: v.clientId, secret: v.secret }, db);
}

export type DriveFile = { id: string; name: string; size?: string; md5Checksum?: string };

/** A signed-in session with Drive for one job; renews its access token as it goes. */
export async function openDrive(db: Db = getDb()) {
  const v = await readPlatform<Saved>(KEY, db);
  if (!v?.refresh) throw new DriveError("not_connected");
  let access = "";
  let until = 0;
  const auth = async () => {
    if (Date.now() < until) return access;
    try {
      access = (await token(v, { grant_type: "refresh_token", refresh_token: unseal(v.refresh!, PURPOSE) })).access_token!;
      if (v.broken) await writePlatform(KEY, { ...v, broken: false }, db);
    } catch (e) {
      if (e instanceof DriveError && e.code === "reconnect") await writePlatform(KEY, { ...v, broken: true }, db);
      throw e;
    }
    until = Date.now() + 45 * 60_000;
    return access;
  };

  /** Retries what is worth retrying (network, 429, 5xx); anything else becomes a DriveError. */
  const call = async (url: string, init: RequestInit = {}, ok: (r: Response) => boolean = (r) => r.ok) => {
    for (let attempt = 0; ; attempt++) {
      let r: Response | null = null;
      try {
        r = await http(url, { ...init, headers: { ...(init.headers as Record<string, string>), authorization: `Bearer ${await auth()}` } });
      } catch (e) {
        if (e instanceof DriveError || attempt >= 4) throw e;
      }
      if (r && ok(r)) return r;
      if (r && r.status === 401 && attempt === 0) {
        until = 0;
        continue;
      }
      if (r && r.status !== 429 && r.status < 500) {
        const text = await r.text().catch(() => "");
        if (/storageQuotaExceeded|quotaExceeded/.test(text) && !/rateLimit/i.test(text)) throw new DriveError("full");
        if (!/rateLimitExceeded/i.test(text) || attempt >= 4) throw new DriveError("google", `${r.status} ${text.replace(/\s+/g, " ").slice(0, 200)}`);
      } else if (attempt >= 4) throw new DriveError("google", String(r?.status ?? "network"));
      await pause(1000 * 2 ** attempt);
    }
  };

  const list = async (parent: string | null, name?: string): Promise<DriveFile[]> => {
    const q = ["trashed = false", parent ? `'${parent}' in parents` : "'root' in parents", ...(name ? [`name = '${name.replace(/[\\']/g, "\\$&")}'`] : [])].join(" and ");
    const out: DriveFile[] = [];
    for (let page = ""; ; ) {
      const j = (await (await call(`${API}?${new URLSearchParams({ q, fields: "nextPageToken,files(id,name,size,md5Checksum)", pageSize: "1000", ...(page ? { pageToken: page } : {}) })}`)).json()) as { files?: DriveFile[]; nextPageToken?: string };
      out.push(...(j.files ?? []));
      if (!j.nextPageToken) return out;
      page = j.nextPageToken;
    }
  };

  /** The folder at DT-CRM/<path…>, made if missing. */
  const folder = async (...path: string[]) => {
    let parent: string | null = null;
    for (const name of [ROOT_FOLDER, ...path]) {
      const have: DriveFile | undefined = (await list(parent, name))[0];
      parent = have
        ? have.id
        : ((await (await call(`${API}?fields=id`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, mimeType: FOLDER, ...(parent ? { parents: [parent] } : {}) }) })).json()) as { id: string }).id;
    }
    return parent!;
  };

  /** Uploads a stream of known size in pieces and checks Google stored exactly those bytes. */
  const upload = async (parent: string, name: string, size: number, body: AsyncIterable<Buffer>, mime = "application/octet-stream") => {
    const start = await call(`${UPLOAD}?uploadType=resumable&fields=id,md5Checksum`, {
      method: "POST",
      headers: { "content-type": "application/json; charset=UTF-8", "x-upload-content-type": mime, "x-upload-content-length": String(size) },
      body: JSON.stringify({ name, parents: [parent] }),
    });
    const session = start.headers.get("location");
    if (!session) throw new DriveError("google", "no upload session");
    const md5 = createHash("md5");
    let sent = 0;
    let last: Response | null = null;
    const put = async (piece: Buffer) => {
      const end = sent + piece.length;
      last = await call(
        session,
        { method: "PUT", headers: { "content-range": piece.length ? `bytes ${sent}-${end - 1}/${size}` : `bytes */${size}` }, body: new Uint8Array(piece) },
        (r) => (end === size ? r.ok : r.status === 308),
      );
      sent = end;
    };
    let hold: Buffer[] = [];
    let held = 0;
    for await (const b of body) {
      md5.update(b);
      hold.push(b);
      held += b.length;
      while (held >= CHUNK) {
        const all = Buffer.concat(hold);
        await put(all.subarray(0, CHUNK));
        hold = all.length > CHUNK ? [all.subarray(CHUNK)] : [];
        held = all.length - CHUNK;
      }
    }
    if (held || !size) await put(Buffer.concat(hold));
    if (sent !== size || !last) throw new DriveError("google", `sent ${sent} of ${size} bytes`);
    const f = (await (last as Response).json()) as DriveFile;
    if (f.md5Checksum !== md5.digest("hex")) throw new DriveError("google", `${name}: stored bytes differ`);
    return f;
  };

  const remove = (id: string) => call(`${API}/${id}`, { method: "DELETE" }, (r) => r.ok || r.status === 404);
  const rename = (id: string, name: string) => call(`${API}/${id}?fields=id`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) });
  return { list, folder, upload, remove, rename };
}
