import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { actionsOf, begin, disconnectApp, finish, listApps, onlyReads, readTicket, useApp } from "@/lib/apps";
import { toolsFor } from "@/lib/ai/tools";
import { asMember, pool, type Who } from "@/lib/db";
import { fakeApps } from "./fake-apps.mjs";
import { colleague, company } from "./helpers";

const { state, handle } = fakeApps();
let server: Server, a: Who, lee: Who, b: Who;

beforeAll(async () => {
  server = createServer(async (req, res) => {
    let raw = "";
    for await (const c of req) raw += c;
    if (!handle(req, res, raw)) res.writeHead(404).end("{}");
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  vi.stubEnv("APPS_BASE_URL", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  a = await company("A");
  lee = await colleague(a, "member");
  b = await company("B");
});
afterAll(() => { server.close(); vi.unstubAllEnvs(); });

/** Goes through the application's page the way a browser would. */
async function connect(who: Who, app: "clickup" | "notion", person: string) {
  state.people = [person];
  const { url, ticket } = await begin(who, app);
  const allow = /href="([^"]+code=[^"]+)"/.exec(await (await fetch(url)).text())![1].replaceAll("&amp;", "&");
  const back = new URL(allow).searchParams;
  const t = readTicket(who, ticket, back.get("state"))!;
  await finish(who, t.app, back.get("code")!, t.codeVerifier);
  return { ticket, state: back.get("state") };
}
const stored = async (who: Who) => (await asMember(who, (db) => db.query("select secret from connection where provider = 'clickup'"))).rows[0]?.secret as string;

test("two people connect the same application, and each reaches only their own", async () => {
  const trip = await connect(a, "clickup", "Rosa");
  await connect(lee, "clickup", "Lee");
  expect(state.registered).toBe(1);
  expect(await listApps(a)).toMatchObject([{ app: "clickup", broken: false }]);
  expect((await useApp(a, "clickup", "search_tasks", { query: "crane" })).text).toContain("Rosa's task");
  expect((await useApp(lee, "clickup", "search_tasks", { query: "crane" })).text).toContain("Lee's task");
  expect(await listApps(b)).toEqual([]);
  await expect(useApp(b, "clickup", "search_tasks", { query: "crane" })).rejects.toThrow("isn't connected");
  // A ticket works only for the person who started, and only with the matching answer.
  expect(readTicket(lee, trip.ticket, trip.state)).toBeNull();
  expect(readTicket(a, trip.ticket, "forged")).toBeNull();
  // No key is stored readably.
  const all = JSON.stringify([await stored(a), (await pool.query("select * from app_client")).rows]);
  for (const key of [...state.access.keys(), ...state.refresh.keys(), "client-1"]) expect(all).not.toContain(key);
});

test("actions that change something are neither offered nor run", async () => {
  expect((await actionsOf(a, "clickup")).map((t) => t.name)).toEqual(["search_tasks", "get_calendar"]);
  expect((await actionsOf(a, "clickup"))[1].title).toBe("Get calendar");
  const before = state.calls.length;
  for (const name of ["delete_task", "create_task"]) await expect(useApp(a, "clickup", name, {})).rejects.toThrow("no reading action");
  expect(state.calls.length).toBe(before);
  expect(onlyReads("getTask", undefined)).toBe(true);
  expect(onlyReads("get_or_create_page", undefined)).toBe(false);
  expect(onlyReads("get_page", { readOnlyHint: false })).toBe(false);
  expect(toolsFor([]).map((t) => t.name)).not.toContain("use_app");
  expect(toolsFor(["clickup"]).map((t) => t.name)).toContain("use_app");
});

test("a key is renewed once even when several questions need it, and a dead connection says so", async () => {
  state.access.clear(); // every key has run out early
  const before = state.renewals;
  expect((await useApp(a, "clickup", "search_tasks", { query: "x" })).text).toContain("Rosa's task");
  expect(state.renewals).toBe(before + 1);
  state.seconds = 60; // about to run out, so it is renewed first
  await connect(a, "clickup", "Rosa");
  state.seconds = 3600;
  const from = state.renewals;
  await Promise.all([1, 2, 3].map(() => useApp(a, "clickup", "search_tasks", { query: "x" })));
  expect(state.renewals).toBe(from + 1);
  state.access.clear(); state.refresh.clear();
  await expect(useApp(a, "clickup", "search_tasks", { query: "x" })).rejects.toThrow("ended this connection");
  expect(await listApps(a)).toMatchObject([{ broken: true }]);
});

test("disconnecting forgets the keys and tells the application", async () => {
  await connect(a, "clickup", "Rosa");
  const refresh = [...state.refresh.keys()].at(-1);
  await disconnectApp(a, "clickup");
  expect(await listApps(a)).toEqual([]);
  expect(state.revoked).toContain(refresh);
  await expect(useApp(a, "clickup", "search_tasks", {})).rejects.toThrow("isn't connected");
});
