import "server-only";
import { record } from "./activity";
import { readFileWithAi } from "./ai/read-file";
import { asMember, type Db, type Who } from "./db";
import { ReadError, readSections, type Section } from "./extract";
import { kindOf, looksLike, MAX_FILE_BYTES, mimeOf, type Kind, type Visibility } from "./files";
import { isAdmin } from "./session";

export type Origin = "upload" | "maestro" | "drive";
export type Doc = {
  id: string; name: string; mime: string; size: number; visibility: Visibility; origin: Origin;
  status: "processing" | "ready" | "failed"; error: string | null; createdAt: Date; uploadedBy: string | null; mine: boolean;
  sourceError: string | null;
};

/** A reading that never finished, for example because the server restarted, counts as failed. */
const columns = `d.id, d.name, d.mime, d.size, d.visibility, d.origin, d.created_at as "createdAt",
  case when d.status = 'processing' and d.created_at < now() - interval '15 minutes' then 'failed' else d.status end as status,
  coalesce(d.error, case when d.status = 'processing' and d.created_at < now() - interval '15 minutes' then 'Reading was interrupted. Delete it and upload it again.' end) as error,
  u.name as "uploadedBy", d.uploaded_by = ctx_user() as mine, d.source_error as "sourceError"`;

export async function listDocuments(who: Who, limit = 500): Promise<Doc[]> {
  return asMember(who, async (db) =>
    (await db.query(`select ${columns} from document d left join "user" u on u.id = d.uploaded_by order by d.created_at desc limit $1`, [limit])).rows,
  );
}

async function getDocument(db: Db, id: string): Promise<Doc> {
  return (await db.query(`select ${columns} from document d left join "user" u on u.id = d.uploaded_by where d.id = $1`, [id])).rows[0];
}

export class UploadError extends Error {}

const cleanName = (name: string) => name.replace(/[\u0000-\u001f\u007f/\\]/g, " ").trim().slice(0, 200);

/** Keeps one piece of a large file. Returns false when the person has too many unfinished uploads. */
export async function savePart(who: Who, uploadId: string, part: number, bytes: Buffer): Promise<boolean> {
  return asMember(who, async (db) => {
    await db.query("delete from upload_part where created_at < now() - interval '1 hour'");
    const { rows } = await db.query("select count(*)::int as n from upload_part");
    if (rows[0].n >= 50) return false;
    await db.query(
      `insert into upload_part (org_id, user_id, upload_id, part, bytes) values ($1, $2, $3, $4, $5)
       on conflict (org_id, user_id, upload_id, part) do update set bytes = excluded.bytes`,
      [who.orgId, who.userId, uploadId, part, bytes],
    );
    return true;
  });
}

/** Puts the pieces of a large file together and removes them. Null when one is missing. */
export async function takeParts(who: Who, uploadId: string, name: string): Promise<File | null> {
  const rows: { part: number; bytes: Buffer }[] = await asMember(who, async (db) =>
    (await db.query("delete from upload_part where upload_id = $1 returning part, bytes", [uploadId])).rows,
  );
  rows.sort((a, b) => a.part - b.part);
  if (!rows.length || rows.some((r, i) => r.part !== i)) return null;
  return new File(rows.map((r) => new Uint8Array(r.bytes)), name);
}

export async function addUpload(who: Who, file: File, visibility: Visibility): Promise<Doc> {
  if (!kindOf(cleanName(file.name))) throw new UploadError("This kind of file isn't supported yet.");
  if (file.size > MAX_FILE_BYTES) throw new UploadError("This file is larger than 20 MB.");
  return addFile(who, { name: file.name, bytes: Buffer.from(await file.arrayBuffer()), visibility, origin: "upload" });
}

type Source = { id: string; version: string };

export async function addFile(who: Who, f: { name: string; bytes: Buffer; visibility: Visibility; origin: "upload" | "drive"; source?: Source }): Promise<Doc> {
  const { name, kind } = check(f.name, f.bytes);
  if (f.visibility === "admins" && !isAdmin(who)) throw new UploadError("Only owners and admins can limit a file to admins.");
  const id = await insert(who, { ...f, name, mime: mimeOf(kind) });
  const { sections, error } = await read(f.bytes, kind);
  return asMember(who, async (db) => {
    if (sections.length) await index(db, who, id, name, sections);
    await db.query("update document set status = $2, error = $3 where id = $1", [id, error ? "failed" : "ready", error]);
    return getDocument(db, id);
  });
}

/** Swaps in a newer version. The old one stays in use until the new one has been read, and for good if it can't be. */
export async function replaceFile(who: Who, id: string, f: { name: string; bytes: Buffer; version: string }): Promise<Doc> {
  const { name, kind } = check(f.name, f.bytes);
  const { sections, error } = await read(f.bytes, kind);
  if (error) throw new UploadError(error);
  return asMember(who, async (db) => {
    const { rows } = await db.query(
      `update document set name = $2, mime = $3, size = $4, source_version = $5, status = 'ready', error = null, source_error = null, checked_at = now()
       where id = $1 returning visibility`,
      [id, name, mimeOf(kind), f.bytes.length, f.version],
    );
    if (!rows[0]) throw new UploadError("This file was deleted in the meantime.");
    await db.query("update document_file set bytes = $2 where document_id = $1", [id, f.bytes]);
    await db.query("delete from chunk where document_id = $1", [id]);
    await index(db, who, id, name, sections);
    await record(db, who, "document.updated", rows[0].visibility === "private" ? "" : name, true);
    return getDocument(db, id);
  });
}

function check(given: string, bytes: Buffer) {
  const name = cleanName(given);
  const kind = kindOf(name);
  if (!kind) throw new UploadError("This kind of file isn't supported yet.");
  if (!bytes.length) throw new UploadError("This file is empty.");
  if (!looksLike(kind, bytes)) throw new UploadError(`The contents don't match a .${kind} file.`);
  return { name, kind };
}

async function read(bytes: Buffer, kind: Kind): Promise<{ sections: Section[]; error: string | null }> {
  try {
    return { sections: await readSections(bytes, kind, readFileWithAi), error: null };
  } catch (err) {
    if (!(err instanceof ReadError)) console.error("Reading a file failed", err);
    return { sections: [], error: err instanceof ReadError ? err.message : "This file could not be read." };
  }
}

/** Saves something MAESTRO wrote. It starts private to the person who asked for it. */
export async function addReport(who: Who, title: string, bytes: Buffer, sections: Section[]): Promise<{ id: string; name: string }> {
  const name = `${title.replace(/[\u0000-\u001f\u007f/\\:*?"<>|]/g, " ").replace(/\s+/g, " ").trim().slice(0, 150) || "Report"}.docx`;
  const id = await insert(who, { name, mime: mimeOf("docx"), bytes, visibility: "private", origin: "maestro" });
  await asMember(who, async (db) => {
    await index(db, who, id, name, sections);
    await db.query("update document set status = 'ready' where id = $1", [id]);
  });
  return { id, name };
}

function insert(who: Who, d: { name: string; mime: string; bytes: Buffer; visibility: Visibility; origin: Origin; source?: Source }) {
  return asMember(who, async (db) => {
    const { rows } = await db.query(
      "insert into document (org_id, name, mime, size, visibility, origin, uploaded_by, source_id, source_version) values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id",
      [who.orgId, d.name, d.mime, d.bytes.length, d.visibility, d.origin, who.userId, d.source?.id, d.source?.version],
    );
    const id: string = rows[0].id;
    await db.query("insert into document_file (document_id, org_id, bytes) values ($1, $2, $3)", [id, who.orgId, d.bytes]);
    // Admins can read the log, so a private file is recorded without its name.
    const detail = d.visibility === "private" ? "" : d.name;
    await record(db, who, d.origin === "maestro" ? "report.created" : "document.uploaded", detail, d.origin === "maestro");
    return id;
  });
}

async function index(db: Db, who: Who, id: string, name: string, sections: Section[]) {
  const title = name.replace(/\.\w+$/, "").replace(/[_\-.]+/g, " ");
  await db.query(
    `insert into chunk (org_id, document_id, ordinal, title, label, content)
     select $1, $2, ordinality, $3, label, content from unnest($4::text[], $5::text[]) with ordinality as t(label, content, ordinality)`,
    [who.orgId, id, title, sections.map((s) => s.label), sections.map((s) => s.text)],
  );
}

export async function deleteDocument(who: Who, id: string): Promise<boolean> {
  return asMember(who, async (db) => {
    const { rows } = await db.query("delete from document where id = $1 and (uploaded_by = $2 or $3) returning name, visibility", [id, who.userId, isAdmin(who)]);
    if (!rows[0]) return false;
    await record(db, who, "document.deleted", rows[0].visibility === "private" ? "" : rows[0].name);
    return true;
  });
}

export async function setVisibility(who: Who, id: string, visibility: Visibility): Promise<boolean> {
  if (visibility === "admins" && !isAdmin(who)) return false;
  return asMember(who, async (db) => {
    // "Only me" is for the person who added the file; nobody can hide someone else's file from them.
    const { rows } = await db.query(
      "update document set visibility = $2 where id = $1 and (uploaded_by = $3 or ($4 and $2 <> 'private')) returning name",
      [id, visibility, who.userId, isAdmin(who)],
    );
    if (!rows[0]) return false;
    await record(db, who, "document.shared", visibility === "private" ? "" : rows[0].name);
    return true;
  });
}

export async function getFile(who: Who, id: string): Promise<{ name: string; mime: string; bytes: Buffer } | null> {
  return asMember(who, async (db) =>
    (await db.query("select d.name, d.mime, f.bytes from document d join document_file f on f.document_id = d.id where d.id = $1", [id])).rows[0] ?? null,
  );
}

export type Passage = { docId: string; name: string; label: string; ordinal: number; content: string; origin: Origin };
const passage = `d.id as "docId", d.name, d.origin, c.label, c.ordinal, c.content`;

/**
 * Full-text search. Any word may match; passages with more of the words, closer together, come first.
 * MAESTRO's own drafts are left out unless asked for by id: otherwise a summary it wrote would
 * outrank the contract it came from, and a mistake in it would turn into a "source".
 */
export async function searchPassages(who: Who, query: string, docIds: string[] = [], limit = 8): Promise<Passage[]> {
  return asMember(who, async (db) =>
    (await db.query(
      `with q as (select replace(plainto_tsquery('english', $1)::text, '&', '|')::tsquery as q)
       select ${passage} from chunk c join document d on d.id = c.document_id, q
       where c.search @@ q.q and case when cardinality($2::uuid[]) = 0 then d.origin <> 'maestro' else d.id = any($2::uuid[]) end
       order by ts_rank_cd(c.search, q.q, 1) desc, c.id limit $3`,
      [query, docIds, limit],
    )).rows,
  );
}

export async function readPassages(who: Who, id: string, from: number, count: number): Promise<{ passages: Passage[]; total: number }> {
  return asMember(who, async (db) => ({
    passages: (await db.query(
      `select ${passage} from chunk c join document d on d.id = c.document_id where d.id = $1 and c.ordinal >= $2 order by c.ordinal limit $3`,
      [id, from, count],
    )).rows,
    total: (await db.query("select count(*)::int as n from chunk where document_id = $1", [id])).rows[0].n,
  }));
}
