import { beforeAll, expect, test } from "vitest";
import { acceptInvite, createInvite, findInvite } from "@/lib/accounts";
import { addAnswer, addQuestion, getConversation, listConversations, takeMessage } from "@/lib/conversations";
import { asMember, asUser, pool, type Who } from "@/lib/db";
import { addUpload, deleteDocument, getFile, listDocuments, savePart, searchPassages, setVisibility, takeParts } from "@/lib/documents";
import { company, colleague, person, textFile } from "./helpers";

let a: Who, b: Who, admin: Who, member: Who;
const ids: Record<string, string> = {};

beforeAll(async () => {
  a = await company("A");
  b = await company("B");
  admin = await colleague(a, "admin");
  member = await colleague(a, "member");
  for (const v of ["company", "admins", "private"] as const) {
    ids[v] = (await addUpload(a, textFile(`${v}.txt`, `The zebra clause, ${v} version.`), v)).id;
  }
});

const names = async (who: Who) => (await listDocuments(who)).map((d) => d.name).sort();
const found = async (who: Who) => (await searchPassages(who, "zebra")).map((p) => p.name).sort();

test("each person finds exactly the documents shared with them", async () => {
  for (const look of [names, found]) {
    expect(await look(a)).toEqual(["admins.txt", "company.txt", "private.txt"]);
    expect(await look(admin)).toEqual(["admins.txt", "company.txt"]);
    expect(await look(member)).toEqual(["company.txt"]);
    expect(await look(b)).toEqual([]);
  }
});

test("files can't be downloaded, shared or deleted without permission", async () => {
  expect(await getFile(b, ids.company)).toBeNull();
  expect(await getFile(member, ids.admins)).toBeNull();
  expect(await getFile(admin, ids.private)).toBeNull();
  expect((await getFile(member, ids.company))?.bytes.toString()).toContain("zebra");
  expect(await deleteDocument(b, ids.company)).toBe(false);
  expect(await deleteDocument(member, ids.company)).toBe(false);
  expect(await setVisibility(member, ids.company, "company")).toBe(false);
  expect(await setVisibility(admin, ids.company, "private")).toBe(false);
});

test("a query that forgets its company filter still returns nothing from another company", async () => {
  const tables = ["organization", "membership", "document", "document_file", "chunk", "conversation", "message", "activity", "usage_day", "invitation", "connection", "upload_part"];
  await takeMessage(a, 10);
  await savePart(a, crypto.randomUUID(), 0, Buffer.from("x"));
  await createInvite(a, "x@example.com", "member");
  await asMember(a, (db) => db.query("insert into connection (org_id, user_id, provider, account, secret) values ($1, $2, 'google-drive', 'a@example.com', 'x')", [a.orgId, a.userId]));
  const chat = await addQuestion(a, null, "Hi", []);
  await addAnswer(a, chat!.id, { content: "Hello", sources: [], files: [], steps: [] });
  for (const table of tables) {
    const key = table === "organization" ? "id" : "org_id";
    const own = await asMember(a, (db) => db.query(`select ${key} as org from ${table}`));
    expect(own.rowCount, `${table} should hold rows for A`).toBeGreaterThan(0);
    const other = await asMember(b, (db) => db.query(`select ${key} as org from ${table}`));
    expect(other.rows.filter((r) => r.org === a.orgId), table).toEqual([]);
    expect((await pool.query(`select 1 from ${table}`)).rowCount, `${table} without a company`).toBe(0);
  }
});

test("nobody can write into another company or rewrite the log", async () => {
  await expect(asMember(b, (db) => db.query("insert into document (org_id, name, mime, size, visibility, uploaded_by) values ($1, 'x', 'x', 1, 'company', $2)", [a.orgId, b.userId]))).rejects.toThrow(/row-level security/);
  // Naming your own company but another company's document must fail as well.
  await expect(asMember(b, (db) => db.query("insert into chunk (org_id, document_id, ordinal, title, label, content) values ($1, $2, 99, '', '', 'x')", [b.orgId, ids.company]))).rejects.toThrow();
  expect((await asMember(a, (db) => db.query("update activity set detail = 'changed'"))).rowCount).toBe(0);
  expect((await asMember(a, (db) => db.query("delete from activity"))).rowCount).toBe(0);
});

test("chats are private, even from the owner", async () => {
  const chat = await addQuestion(member, null, "My question", [ids.company, ids.private]);
  expect(chat!.past[0].files.map((f) => f.name)).toEqual(["company.txt"]);
  expect(await getConversation(a, chat!.id)).toBeNull();
  expect(await addQuestion(a, chat!.id, "Let me in", [])).toBeNull();
  expect((await listConversations(a)).map((c) => c.id)).not.toContain(chat!.id);
});

test("private file names stay out of the log, and members see only their own entries", async () => {
  const log = (who: Who) => asMember(who, async (db) => (await db.query("select user_id, detail from activity")).rows);
  expect((await log(admin)).some((r) => r.detail.includes("private.txt"))).toBe(false);
  expect((await log(admin)).some((r) => r.user_id === a.userId)).toBe(true);
  expect((await log(member)).every((r) => r.user_id === member.userId)).toBe(true);
});

test("an invitation works once, for one address, and gives the role it names", async () => {
  const guest = await person(), stranger = await person();
  const token = await createInvite(a, guest.email, "member");
  expect((await findInvite(token))?.company).toBe("A");
  expect(await findInvite("wrong")).toBeNull();
  expect(await acceptInvite(token, stranger)).toBe(false);
  expect(await acceptInvite(token, guest)).toBe(true);
  expect(await acceptInvite(token, guest)).toBe(false);
  const { rows } = await asUser(guest.id, (db) => db.query("select org_id, role from membership"));
  expect(rows).toEqual([{ org_id: a.orgId, role: "member" }]);
});

test("the daily allowance stops at its limit", async () => {
  const c = await company("C");
  expect([await takeMessage(c, 2), await takeMessage(c, 2), await takeMessage(c, 2)]).toEqual([true, true, false]);
});

test("a large file is put together in order, once, and only by the person sending it", async () => {
  const id = crypto.randomUUID();
  await savePart(member, id, 1, Buffer.from("world"));
  await savePart(member, id, 0, Buffer.from("hello "));
  expect(await takeParts(a, id, "x.txt")).toBeNull();
  expect(await takeParts(b, id, "x.txt")).toBeNull();
  expect(await (await takeParts(member, id, "x.txt"))!.text()).toBe("hello world");
  expect(await takeParts(member, id, "x.txt")).toBeNull();
  const gap = crypto.randomUUID();
  await savePart(member, gap, 0, Buffer.from("a"));
  await savePart(member, gap, 2, Buffer.from("c"));
  expect(await takeParts(member, gap, "x.txt")).toBeNull();
});
