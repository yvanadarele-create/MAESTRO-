import "server-only";
import { randomBytes } from "node:crypto";
import { discoverOAuthServerInfo, exchangeAuthorization, refreshAuthorization, registerClient, startAuthorization } from "@modelcontextprotocol/sdk/client/auth.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { InvalidGrantError } from "@modelcontextprotocol/sdk/server/auth/errors.js";
import type { OAuthClientInformation, OAuthTokens } from "@modelcontextprotocol/sdk/shared/auth.js";
import { record } from "./activity";
import { appIds, appOf, type AppId } from "./app-catalog";
import { asMember, pool, type Who } from "./db";
import { env } from "./env";
import { seal, unseal } from "./secrets";

/** Something the person can act on. Its message is safe to show. */
export class AppError extends Error {}

export type AppConnection = { app: AppId; broken: boolean; connectedAt: Date };
export type AppAction = { name: string; title: string; description: string; input: unknown };

const WAIT = 20_000;
const MAX_RESULT = 40_000;
const ownerKey = (who: Who, app: AppId) => `${app}:${who.orgId}:${who.userId}`;
const lost = (app: AppId) => new AppError(`${appOf(app).name} ended this connection. Connect it again under Connections.`);
export const returnUrl = () => `${env.appUrl}/api/connections/apps/callback`;
export const appReady = (app: AppId) => app !== "asana" || env.asana.ready;

/** The application's fixed address. Tests replace the host and keep the rest. */
function address(app: AppId): URL {
  const url = new URL(appOf(app).url);
  return env.appsUrl ? new URL(url.pathname, env.appsUrl) : url;
}

// The application names its sign-in service itself, so every address it gives must be encrypted and its redirects are not followed.
const safeFetch = (input: string | URL, init?: RequestInit) => {
  const url = new URL(input);
  if (url.protocol !== "https:" && url.origin !== env.appsUrl) throw new Error(`Refused an address that isn't encrypted: ${url.origin}`);
  return fetch(url, { ...init, redirect: "error", signal: AbortSignal.any([AbortSignal.timeout(WAIT), ...(init?.signal ? [init.signal] : [])]) });
};

type Service = Awaited<ReturnType<typeof discoverOAuthServerInfo>>;
const services = new Map<AppId, { service: Service; until: number }>();

async function serviceOf(app: AppId): Promise<Service> {
  const known = services.get(app);
  if (known && known.until > Date.now()) return known.service;
  const service = await discoverOAuthServerInfo(address(app), { fetchFn: safeFetch });
  if (!service.authorizationServerMetadata) throw new Error(`${app} doesn't describe its sign-in`);
  services.set(app, { service, until: Date.now() + 3_600_000 });
  return service;
}

/** Whether the application answers and knows MAESTRO, or lets it introduce itself. Used by the check at start. */
export async function reachable(app: AppId): Promise<void> {
  await clientOf(app, await serviceOf(app));
}

/** MAESTRO introduces itself to each application once and keeps the answer. Doing it again would end earlier connections. */
async function clientOf(app: AppId, service: Service): Promise<OAuthClientInformation> {
  if (app === "asana") return { client_id: env.asana.id, client_secret: env.asana.secret };
  const owner = `client:${app}`;
  const find = async () => {
    const { rows } = await pool.query("select secret from app_client where provider = $1 and return_url = $2", [app, returnUrl()]);
    const text = rows[0] && unseal(rows[0].secret, owner);
    return text ? (JSON.parse(text) as OAuthClientInformation) : null;
  };
  const known = await find();
  if (known) return known;
  const { client_id, client_secret } = await registerClient(service.authorizationServerUrl, {
    metadata: service.authorizationServerMetadata, fetchFn: safeFetch,
    clientMetadata: {
      client_name: "MAESTRO", client_uri: env.appUrl, redirect_uris: [returnUrl()],
      grant_types: ["authorization_code", "refresh_token"], response_types: ["code"],
      token_endpoint_auth_method: service.authorizationServerMetadata?.token_endpoint_auth_methods_supported?.includes("none") === false ? "client_secret_post" : "none",
    },
  });
  const secret = seal(JSON.stringify({ client_id, client_secret }), owner);
  // If two people connect at the same moment, both use whichever was saved first. One that no longer opens is replaced.
  await pool.query("insert into app_client (provider, return_url, secret) values ($1, $2, $3) on conflict do nothing", [app, returnUrl(), secret]);
  const saved = await find();
  if (saved) return saved;
  await pool.query("update app_client set secret = $3 where provider = $1 and return_url = $2", [app, returnUrl(), secret]);
  return { client_id, client_secret };
}

const resourceOf = (service: Service) => service.resourceMetadata?.resource;

/** Where to send the person, and what to keep in their browser until they come back. */
export async function begin(who: Who, app: AppId): Promise<{ url: string; ticket: string }> {
  const service = await serviceOf(app);
  const state = randomBytes(24).toString("base64url");
  const { authorizationUrl, codeVerifier } = await startAuthorization(service.authorizationServerUrl, {
    metadata: service.authorizationServerMetadata, clientInformation: await clientOf(app, service),
    redirectUrl: returnUrl(), state, scope: appOf(app).scope, resource: resourceOf(service),
  });
  if (authorizationUrl.protocol !== "https:" && authorizationUrl.origin !== env.appsUrl) throw new Error("Refused a sign-in page that isn't encrypted");
  return { url: authorizationUrl.href, ticket: seal(JSON.stringify({ app, state, codeVerifier }), `ticket:${who.orgId}:${who.userId}`) };
}

/** What the ticket was for, if it belongs to this person and matches the answer they came back with. */
export function readTicket(who: Who, ticket: string | undefined, state: string | null): { app: AppId; codeVerifier: string } | null {
  const text = ticket && unseal(ticket, `ticket:${who.orgId}:${who.userId}`);
  if (!text) return null;
  const t = JSON.parse(text) as { app: AppId; state: string; codeVerifier: string };
  return t.state === state ? t : null;
}

type Keys = { access: string; refresh?: string; until: number };
const toKeys = (t: OAuthTokens, old?: Keys): Keys => ({ access: t.access_token, refresh: t.refresh_token ?? old?.refresh, until: t.expires_in ? Date.now() + t.expires_in * 1000 : Number.MAX_SAFE_INTEGER });

export async function finish(who: Who, app: AppId, code: string, codeVerifier: string): Promise<void> {
  const service = await serviceOf(app);
  const tokens = await exchangeAuthorization(service.authorizationServerUrl, {
    metadata: service.authorizationServerMetadata, clientInformation: await clientOf(app, service),
    authorizationCode: code, codeVerifier, redirectUri: returnUrl(), resource: resourceOf(service), fetchFn: safeFetch,
  });
  await asMember(who, async (db) => {
    await db.query(
      `insert into connection (org_id, user_id, provider, account, secret) values ($1, $2, $3, '', $4)
       on conflict (org_id, user_id, provider) do update set secret = excluded.secret, broken = false, connected_at = now()`,
      [who.orgId, who.userId, app, seal(JSON.stringify(toKeys(tokens)), ownerKey(who, app))],
    );
    await record(db, who, "app.connected", appOf(app).name);
  });
  offered.delete(ownerKey(who, app));
}

export async function listApps(who: Who): Promise<AppConnection[]> {
  return asMember(who, async (db) =>
    (await db.query(`select provider as app, broken, connected_at as "connectedAt" from connection where provider = any($1) order by provider`, [appIds.filter(appReady)])).rows);
}

/** A key that works now. The row stays locked while it is renewed, because a renewal key may be used only once. */
async function keyFor(who: Who, app: AppId, renew = false): Promise<string> {
  const outcome = await asMember(who, async (db) => {
    const row = (await db.query("select secret, broken from connection where provider = $1 for update", [app])).rows[0];
    if (!row) throw new AppError(`${appOf(app).name} isn't connected. It can be connected under Connections.`);
    const text = row.broken ? null : unseal(row.secret, ownerKey(who, app));
    const keys = text ? (JSON.parse(text) as Keys) : null;
    if (keys && !renew && keys.until > Date.now() + 300_000) return keys.access;
    if (keys?.refresh) {
      const service = await serviceOf(app);
      try {
        const next = toKeys(await refreshAuthorization(service.authorizationServerUrl, {
          metadata: service.authorizationServerMetadata, clientInformation: await clientOf(app, service),
          refreshToken: keys.refresh, resource: resourceOf(service), fetchFn: safeFetch,
        }), keys);
        await db.query("update connection set secret = $2 where provider = $1", [app, seal(JSON.stringify(next), ownerKey(who, app))]);
        return next.access;
      } catch (err) {
        if (!(err instanceof InvalidGrantError)) throw err;
      }
    } else if (keys && !renew && keys.until > Date.now()) return keys.access;
    await db.query("update connection set broken = true where provider = $1", [app]);
    return null; // not an exception, which would undo the update
  });
  if (!outcome) throw lost(app);
  return outcome;
}

/** Opens the application for this person, does one thing and closes it. A refused key is renewed once. */
async function visit<T>(who: Who, app: AppId, task: (client: Client) => Promise<T>, signal?: AbortSignal): Promise<T> {
  for (const renew of [false, true]) {
    const key = await keyFor(who, app, renew);
    let refused = false;
    const client = new Client({ name: "MAESTRO", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(address(app), {
      requestInit: { headers: { authorization: `Bearer ${key}` } },
      fetch: async (url, init) => {
        // The library also asks for a lasting channel for news, which would only sit open here.
        if (init?.method === "GET") return new Response(null, { status: 405 });
        const res = await safeFetch(url, { ...init, signal: AbortSignal.any([init?.signal, signal].filter((s) => !!s)) });
        if (res.status === 401) refused = true;
        return res;
      },
    });
    try {
      await client.connect(transport, { timeout: WAIT });
      return await task(client);
    } catch (err) {
      if (refused && !renew) continue;
      if (refused) throw lost(app);
      signal?.throwIfAborted();
      if (err instanceof AppError) throw err;
      console.error(`${app} didn't answer`, err instanceof Error ? err.message : err);
      throw new AppError(`${appOf(app).name} didn't answer. Try again in a few minutes.`);
    } finally {
      await client.close().catch(() => {});
    }
  }
  throw lost(app);
}

type Annotations = { readOnlyHint?: boolean; destructiveHint?: boolean } | undefined;

/** Only actions that read. Where the application doesn't say, the name has to make it plain. */
export function onlyReads(name: string, a: Annotations): boolean {
  if (a?.readOnlyHint !== undefined) return a.readOnlyHint;
  const words = name.replace(/([a-z])([A-Z])/g, "$1_$2");
  return !a?.destructiveHint && /(^|[_-])(get|list|search|find|fetch|read)([_-]|$)/i.test(words) && !/create|update|delete|remove|add|set|send|move|write|edit|archive|assign|post|merge|start|stop|attach|upload|run/i.test(name);
}

/** "get_calendar" as people would write it. */
const plain = (name: string) => { const s = name.replace(/[_-]+/g, " ").trim(); return s.charAt(0).toUpperCase() + s.slice(1); };

const offered = new Map<string, { actions: AppAction[]; until: number }>();

/** What MAESTRO may do in the application for this person. Everything that would change something is left out. */
export async function actionsOf(who: Who, app: AppId): Promise<AppAction[]> {
  const owner = ownerKey(who, app);
  const known = offered.get(owner);
  if (known && known.until > Date.now()) return known.actions;
  const actions = await visit(who, app, async (client) => {
    const found: AppAction[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 10; page++) {
      const answer = await client.listTools({ cursor }, { timeout: WAIT });
      for (const t of answer.tools) {
        if (onlyReads(t.name, t.annotations)) found.push({ name: t.name, title: t.title ?? t.annotations?.title ?? plain(t.name), description: (t.description ?? "").slice(0, 1500), input: t.inputSchema });
      }
      if (!(cursor = answer.nextCursor)) break;
    }
    return found;
  });
  for (const [k, v] of offered) if (v.until <= Date.now()) offered.delete(k);
  offered.set(owner, { actions, until: Date.now() + 600_000 });
  return actions;
}

/** Runs one reading action and answers with its text. */
export async function useApp(who: Who, app: AppId, action: string, input: Record<string, unknown>, signal?: AbortSignal): Promise<{ title: string; text: string; failed: boolean }> {
  const known = (await actionsOf(who, app)).find((a) => a.name === action);
  if (!known) throw new AppError(`${appOf(app).name} has no reading action called "${action}". Look at its list of actions first.`);
  const result = await visit(who, app, (client) => client.callTool({ name: action, arguments: input }, undefined, { timeout: WAIT }), signal);
  const parts = (result.content as { type: string; text?: string; resource?: { text?: string } }[] | undefined) ?? [];
  const text = parts.map((p) => p.text ?? p.resource?.text ?? "").filter(Boolean).join("\n") || (result.structuredContent ? JSON.stringify(result.structuredContent) : "");
  return { title: known.title, text: text.length > MAX_RESULT ? `${text.slice(0, MAX_RESULT)}\n[Cut off here. Ask for less at once to see the rest.]` : text, failed: result.isError === true };
}

/** Forgets the keys here, and tells the application where it offers that. */
export async function disconnectApp(who: Who, app: AppId): Promise<void> {
  const secret = await asMember(who, async (db) => {
    const { rows } = await db.query("delete from connection where provider = $1 returning secret", [app]);
    if (rows[0]) await record(db, who, "app.disconnected", appOf(app).name);
    return rows[0]?.secret as string | undefined;
  });
  offered.delete(ownerKey(who, app));
  const text = secret && unseal(secret, ownerKey(who, app));
  if (!text) return;
  try {
    const service = await serviceOf(app);
    const end = (service.authorizationServerMetadata as { revocation_endpoint?: string } | undefined)?.revocation_endpoint;
    if (!end) return;
    const { client_id, client_secret } = await clientOf(app, service);
    const keys = JSON.parse(text) as Keys;
    await safeFetch(end, { method: "POST", body: new URLSearchParams({ token: keys.refresh ?? keys.access, client_id, ...(client_secret && { client_secret }) }) });
  } catch (err) {
    console.error(`${app} could not be told about a disconnection`, err instanceof Error ? err.message : err);
  }
}
