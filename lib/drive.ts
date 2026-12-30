import "server-only";
import { record } from "./activity";
import { allow, asMember, type Who } from "./db";
import { addFile, replaceFile, UploadError, type Doc } from "./documents";
import { env } from "./env";
import { kindOf, kindOfMime, MAX_FILE_BYTES, mimeOf, type Kind, type Visibility } from "./files";
import { seal, unseal } from "./secrets";

// Google calls this scope non-sensitive: it opens only the files a person picks in Google's own window.
const SCOPE = "https://www.googleapis.com/auth/drive.file";
const PROVIDER = "google-drive";
const RECHECK_MINUTES = 15;
export const callbackUrl = () => `${env.appUrl}/api/connections/google/callback`;

/** Google's own formats have no file to download, so they are exported to the Office equivalent. */
const EXPORTS: Record<string, Kind> = {
  "application/vnd.google-apps.document": "docx",
  "application/vnd.google-apps.spreadsheet": "xlsx",
  "application/vnd.google-apps.presentation": "pptx",
  "application/vnd.google-apps.drawing": "pdf",
};

export type DriveConnection = { account: string; broken: boolean; connectedAt: Date; checkedAt: Date; files: number };
const LOST = "Google ended this connection. Connect Google Drive again.";
const ownerKey = (who: Who) => `${PROVIDER}:${who.orgId}:${who.userId}`;

export async function getDrive(who: Who): Promise<DriveConnection | null> {
  return asMember(who, async (db) =>
    (await db.query(
      `select account, broken, connected_at as "connectedAt", checked_at as "checkedAt",
         (select count(*)::int from document where origin = 'drive' and uploaded_by = ctx_user()) as files
       from connection where provider = $1`, [PROVIDER])).rows[0] ?? null,
  );
}

export function consentUrl(state: string): string {
  return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: env.google.clientId, redirect_uri: callbackUrl(), response_type: "code", scope: SCOPE, state,
    access_type: "offline", prompt: "consent", // both are needed to be given a lasting key
  })}`;
}

type Tokens = { access_token: string; expires_in: number; refresh_token?: string; scope?: string };

async function askForTokens(params: Record<string, string>): Promise<Tokens | "refused"> {
  const res = await fetch(`${env.drive.oauthUrl}/token`, {
    method: "POST",
    body: new URLSearchParams({ client_id: env.google.clientId, client_secret: env.google.clientSecret, ...params }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = await res.json().catch(() => ({}));
  if (res.ok && body.access_token) return body;
  if (body.error === "invalid_grant") return "refused";
  throw new Error(`Google refused a key: ${res.status} ${body.error ?? ""}`);
}

/** Finishes connecting with the code Google sent the person back with. */
export async function connect(who: Who, code: string): Promise<"connected" | "denied" | "failed"> {
  const tokens = await askForTokens({ grant_type: "authorization_code", code, redirect_uri: callbackUrl() });
  if (tokens === "refused" || !tokens.refresh_token) return "failed";
  // People can untick the permission on Google's page and still press Continue.
  if (!tokens.scope?.split(" ").includes(SCOPE)) return "denied";
  const about = await call(tokens.access_token, "about?fields=user(emailAddress)");
  const account = String((await about.json()).user?.emailAddress ?? "Google account").slice(0, 200);
  await asMember(who, async (db) => {
    await db.query(
      `insert into connection (org_id, user_id, provider, account, secret) values ($1, $2, $3, $4, $5)
       on conflict (org_id, user_id, provider) do update set account = excluded.account, secret = excluded.secret, broken = false, connected_at = now()`,
      [who.orgId, who.userId, PROVIDER, account, seal(tokens.refresh_token!, ownerKey(who))],
    );
    await record(db, who, "drive.connected");
  });
  return "connected";
}

// Google's short keys last an hour. They are found by the stored secret, so a new connection never reuses an old key.
const recent = new Map<string, { token: string; until: number }>();

/** A key that works for up to an hour. Throws an UploadError when the person has to connect again. */
export async function accessToken(who: Who): Promise<string> {
  const row = await asMember(who, async (db) => (await db.query("select secret, broken from connection where provider = $1", [PROVIDER])).rows[0]);
  if (!row) throw new UploadError("Connect Google Drive first.");
  if (row.broken) throw new UploadError(LOST);
  const known = recent.get(row.secret);
  if (known && known.until > Date.now()) return known.token;
  const refresh = unseal(row.secret, ownerKey(who));
  const tokens = refresh ? await askForTokens({ grant_type: "refresh_token", refresh_token: refresh }) : "refused";
  if (tokens === "refused") {
    await asMember(who, (db) => db.query("update connection set broken = true where provider = $1 and secret = $2", [PROVIDER, row.secret]));
    throw new UploadError(LOST);
  }
  for (const [k, v] of recent) if (v.until <= Date.now()) recent.delete(k);
  recent.set(row.secret, { token: tokens.access_token, until: Date.now() + (tokens.expires_in - 300) * 1000 });
  return tokens.access_token;
}

/** Ends the connection here and at Google. The copies stay unless the person asked to delete them too. */
export async function disconnect(who: Who, deleteFiles: boolean): Promise<void> {
  const secret = await asMember(who, async (db) => {
    const { rows } = await db.query("delete from connection where provider = $1 returning secret", [PROVIDER]);
    if (deleteFiles) await db.query("delete from document where origin = 'drive' and uploaded_by = $1", [who.userId]);
    if (rows[0]) await record(db, who, "drive.disconnected", deleteFiles ? "The files from Drive were deleted too" : "");
    return rows[0]?.secret as string | undefined;
  });
  if (!secret) return;
  recent.delete(secret);
  const token = unseal(secret, ownerKey(who));
  if (!token) return;
  await fetch(`${env.drive.oauthUrl}/revoke`, { method: "POST", body: new URLSearchParams({ token }), signal: AbortSignal.timeout(10_000) })
    .catch((err) => console.error("Google could not be told about a disconnection", err));
}

/** The file is gone, or this person may no longer open it. */
class Gone extends UploadError {}

async function call(token: string, path: string): Promise<Response> {
  const res = await fetch(`${env.drive.apiUrl}/drive/v3/${path}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(60_000) });
  if (res.ok) return res;
  const reason: string = (await res.json().catch(() => null))?.error?.errors?.[0]?.reason ?? "";
  if (reason === "exportSizeLimitExceeded") throw new UploadError("Google can't export a document this large. Save it as a PDF in Drive and choose that instead.");
  if (/rateLimit/i.test(reason) || res.status === 429 || res.status >= 500) throw new UploadError("Google Drive is busy. Try again in a few minutes.");
  if (res.status === 403 || res.status === 404) throw new Gone("MAESTRO can't open this file in Drive.");
  throw new Error(`Google Drive answered ${res.status} ${reason}`);
}

type DriveFile = { id: string; name: string; kind: Kind; version: string; path: string };

async function look(token: string, id: string): Promise<DriveFile> {
  const res = await call(token, `files/${id}?supportsAllDrives=true&fields=id,name,mimeType,size,md5Checksum,modifiedTime,trashed,capabilities(canDownload)`);
  const f = await res.json();
  if (f.trashed) throw new Gone("This file is in the trash in Drive.");
  if (f.capabilities?.canDownload === false) throw new Gone("The owner of this file doesn't allow copies of it.");
  if (Number(f.size) > MAX_FILE_BYTES) throw new UploadError("This file is larger than 20 MB.");
  const exported = Object.hasOwn(EXPORTS, f.mimeType) ? EXPORTS[f.mimeType] : null;
  const kind = exported ?? kindOf(f.name) ?? kindOfMime(f.mimeType);
  if (!kind) throw new UploadError("This kind of file isn't supported yet.");
  const name: string = !exported && kindOf(f.name) ? f.name : `${f.name.slice(0, 190)}.${kind}`;
  return {
    id, name, kind,
    version: `${f.md5Checksum ?? f.modifiedTime} ${name}`,
    path: exported ? `files/${id}/export?mimeType=${encodeURIComponent(mimeOf(exported))}` : `files/${id}?alt=media&supportsAllDrives=true`,
  };
}

async function download(token: string, file: DriveFile): Promise<Buffer> {
  const res = await call(token, file.path);
  const parts: Uint8Array[] = [];
  let size = 0;
  // Counted while it arrives, because the size Google states can be missing.
  for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
    size += part.length;
    if (size > MAX_FILE_BYTES) throw new UploadError("This file is larger than 20 MB.");
    parts.push(part);
  }
  return Buffer.concat(parts);
}

/** Copies one picked file into the company's knowledge. A file this person already added is brought up to date instead. */
export async function importFile(who: Who, id: string, visibility: Visibility): Promise<Doc> {
  const token = await accessToken(who);
  const file = await look(token, id);
  const bytes = await download(token, file);
  const old = await asMember(who, async (db) =>
    (await db.query("select id from document where origin = 'drive' and uploaded_by = $1 and source_id = $2", [who.userId, id])).rows[0]);
  if (old) return replaceFile(who, old.id, { name: file.name, bytes, version: file.version });
  return addFile(who, { name: file.name, bytes, visibility, origin: "drive", source: { id, version: file.version } });
}

export type SyncResult = { updated: number; problems: number };

/** Brings this person's Drive files up to date. Does nothing if they were checked a short while ago, unless `now`. */
export async function syncDrive(who: Who, now = false): Promise<SyncResult> {
  const result: SyncResult = { updated: 0, problems: 0 };
  // Claims the check, so two open windows don't both do the work.
  const due = await asMember(who, (db) => db.query(
    "update connection set checked_at = now() where provider = $1 and not broken and ($2 or checked_at < now() - make_interval(mins => $3))",
    [PROVIDER, now, RECHECK_MINUTES]));
  if (!due.rowCount) return result;
  const token = await accessToken(who);
  const docs: { id: string; source_id: string; source_version: string }[] = await asMember(who, async (db) =>
    (await db.query("select id, source_id, source_version from document where origin = 'drive' and uploaded_by = $1 order by checked_at nulls first limit 200", [who.userId])).rows);

  for (let i = 0; i < docs.length; i += 8) {
    const found = await Promise.all(docs.slice(i, i + 8).map(async (doc) => {
      try { return { doc, file: await look(token, doc.source_id) }; } catch (err) { return { doc, err }; }
    }));
    for (const { doc, file, err } of found) {
      let problem = err;
      if (file && file.version !== doc.source_version) {
        // Reading scans costs money, so updates count towards the same daily limit as uploads.
        if (!(await allow(`upload:${who.orgId}`, 300, 86_400))) return result;
        try {
          await replaceFile(who, doc.id, { name: file.name, bytes: await download(token, file), version: file.version });
          result.updated++;
        } catch (e) { problem = e; }
      }
      if (problem) result.problems++;
      if (problem && !(problem instanceof UploadError)) console.error("Updating a file from Drive failed", problem);
      const note = problem instanceof Gone ? `${problem.message} This is the last copy MAESTRO has.` : problem ? "The newest version couldn't be brought in. This is the copy from before." : null;
      await asMember(who, (db) => db.query("update document set checked_at = now(), source_error = $2 where id = $1", [doc.id, note]));
    }
  }
  return result;
}
