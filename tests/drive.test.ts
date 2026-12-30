import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { asMember, type Who } from "@/lib/db";
import { getFile, listDocuments, searchPassages, UploadError } from "@/lib/documents";
import { accessToken, connect, disconnect, getDrive, importFile, syncDrive } from "@/lib/drive";
import { seal, unseal } from "@/lib/secrets";
import { colleague, company } from "./helpers";

const SCOPE = "https://www.googleapis.com/auth/drive.file";
type Fake = { name: string; mimeType: string; md5Checksum?: string; modifiedTime?: string; body: string; status?: number; reason?: string; size?: string };
let files: Record<string, Fake>;
let grant: object | null;
let calls: string[];

vi.stubEnv("GOOGLE_CLIENT_ID", "123-x");
vi.stubEnv("GOOGLE_CLIENT_SECRET", "s");
vi.stubEnv("GOOGLE_API_KEY", "k");
beforeAll(() => {
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    calls.push(url.pathname);
    if (url.pathname === "/token") return grant ? Response.json(grant) : Response.json({ error: "invalid_grant" }, { status: 400 });
    if (url.pathname === "/revoke") return Response.json({ token: String(init?.body) });
    if (url.pathname.endsWith("/about")) return Response.json({ user: { emailAddress: "me@example.com" } });
    const f = files[url.pathname.split("/")[4]];
    if (!f || f.status) return Response.json({ error: { errors: [{ reason: f?.reason ?? "notFound" }] } }, { status: f?.status ?? 404 });
    if (url.pathname.endsWith("/export") || url.searchParams.has("alt")) return new Response(f.body);
    return Response.json({ ...f, body: undefined });
  });
});
afterAll(() => vi.unstubAllGlobals());

let me: Who, boss: Who, stranger: Who;
beforeEach(async () => {
  calls = [];
  grant = { access_token: "t", refresh_token: `r${Math.random()}`, expires_in: 3600, scope: SCOPE };
  files = { "file-1": { name: "Terms.txt", mimeType: "text/plain", md5Checksum: "1", body: "The walrus clause is monthly." } };
  boss = await company("Drive");
  me = await colleague(boss, "member");
  stranger = await company("Other");
  expect(await connect(me, "code")).toBe("connected");
});

test("a connection belongs to one person, and its key is stored encrypted", async () => {
  expect(await getDrive(me)).toMatchObject({ account: "me@example.com", broken: false });
  for (const other of [boss, stranger]) {
    expect(await getDrive(other)).toBeNull();
    await expect(accessToken(other)).rejects.toThrow("Connect Google Drive first");
    await expect(importFile(other, "file-1", "company")).rejects.toThrow(UploadError);
  }
  const { rows } = await asMember(me, (db) => db.query("select secret from connection"));
  expect(rows[0].secret).not.toContain("r0.");
  const sealed = seal("key", "one");
  expect(unseal(sealed, "one")).toBe("key");
  expect(unseal(sealed, "two")).toBeNull();
});

test("a picked file follows the visibility the person chose", async () => {
  const doc = await importFile(me, "file-1", "private");
  expect(doc).toMatchObject({ name: "Terms.txt", origin: "drive", status: "ready", visibility: "private" });
  expect((await searchPassages(me, "walrus")).map((p) => p.name)).toEqual(["Terms.txt"]);
  for (const other of [boss, stranger]) {
    expect(await searchPassages(other, "walrus")).toEqual([]);
    expect(await getFile(other, doc.id)).toBeNull();
  }
  await expect(importFile(me, "file-1", "company")).resolves.toMatchObject({ id: doc.id, visibility: "private" });
  expect(await listDocuments(me)).toHaveLength(1);
});

test("unsupported, missing, oversized and disguised files are explained", async () => {
  files = {
    video: { name: "a.mp4", mimeType: "video/mp4", body: "x" },
    large: { name: "a.txt", mimeType: "text/plain", size: "30000000", body: "x" },
    fibber: { name: "a.txt", mimeType: "text/plain", body: "x".repeat(21 * 1024 * 1024) },
    fake: { name: "a.pdf", mimeType: "application/pdf", body: "not a pdf" },
    huge: { name: "Doc", mimeType: "application/vnd.google-apps.document", status: 403, reason: "exportSizeLimitExceeded", body: "" },
    busy: { name: "b.txt", mimeType: "text/plain", status: 403, reason: "userRateLimitExceeded", body: "" },
  };
  const says = (id: string) => importFile(me, id, "company").then(() => "", (e: Error) => (e instanceof UploadError ? e.message : `unexpected ${e}`));
  expect(await says("video")).toContain("isn't supported");
  expect(await says("large")).toContain("20 MB");
  expect(await says("fibber")).toContain("20 MB");
  expect(await says("fake")).toContain("don't match");
  expect(await says("huge")).toContain("Save it as a PDF");
  expect(await says("busy")).toContain("busy");
  expect(await says("nowhere")).toContain("can't open this file");
  expect(await listDocuments(me)).toEqual([]);
});

test("changes in Drive arrive, and a bad new version never replaces a good copy", async () => {
  const { id } = await importFile(me, "file-1", "company");
  const text = async () => (await getFile(boss, id))!.bytes.toString();
  expect(await syncDrive(me)).toEqual({ updated: 0, problems: 0 });
  expect(await syncDrive(me, true)).toEqual({ updated: 0, problems: 0 });
  files["file-1"] = { ...files["file-1"], name: "Terms v2.txt", md5Checksum: "2", body: "The narwhal clause is weekly." };
  expect(await syncDrive(me)).toEqual({ updated: 0, problems: 0 }); // checked moments ago
  expect(await syncDrive(me, true)).toEqual({ updated: 1, problems: 0 });
  expect(await text()).toContain("narwhal");
  expect(await searchPassages(boss, "walrus")).toEqual([]);
  expect((await searchPassages(boss, "narwhal"))[0].name).toBe("Terms v2.txt");

  files["file-1"] = { ...files["file-1"], md5Checksum: "3", body: "bad\0bytes" };
  expect(await syncDrive(me, true)).toEqual({ updated: 0, problems: 1 });
  expect(await text()).toContain("narwhal");
  delete files["file-1"];
  await syncDrive(me, true);
  expect((await listDocuments(me))[0].sourceError).toContain("last copy");
  expect(await text()).toContain("narwhal");
});

test("when Google ends the connection, the person is asked to connect again", async () => {
  await importFile(me, "file-1", "company");
  grant = null;
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 2 * 3600_000 });
  try {
    await expect(syncDrive(me, true)).rejects.toThrow("Connect Google Drive again");
    expect(await getDrive(me)).toMatchObject({ broken: true, files: 1 });
  } finally { vi.useRealTimers(); }
  grant = { access_token: "t", refresh_token: "new", expires_in: 3600, scope: SCOPE };
  expect(await connect(me, "code")).toBe("connected");
  expect(await getDrive(me)).toMatchObject({ broken: false });
});

test("an unticked permission doesn't count as connected", async () => {
  grant = { access_token: "t", refresh_token: "r", expires_in: 3600, scope: "openid" };
  expect(await connect(boss, "code")).toBe("denied");
  expect(await getDrive(boss)).toBeNull();
});

test("disconnecting keeps or deletes the files, and leaving the company ends the connection", async () => {
  await importFile(me, "file-1", "company");
  await disconnect(me, false);
  expect(calls).toContain("/revoke");
  expect(await getDrive(me)).toBeNull();
  expect(await listDocuments(me)).toHaveLength(1);
  await connect(me, "code");
  await disconnect(me, true);
  expect(await listDocuments(me)).toEqual([]);
  await connect(me, "code");
  await asMember(boss, (db) => db.query("delete from membership where user_id = $1", [me.userId]));
  expect(await getDrive(me)).toBeNull();
});
