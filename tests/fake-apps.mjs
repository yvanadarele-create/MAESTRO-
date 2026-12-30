// A stand-in for an application with an MCP server and its own sign-in. It is as strict as the real ones:
// one-time codes, PKCE, renewal keys that work once, and a key that belongs to one person.
import { createHash, randomUUID } from "node:crypto";

const TOOLS = [
  { name: "search_tasks", title: "Search tasks", description: "Find tasks by words.", inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] }, annotations: { readOnlyHint: true } },
  { name: "delete_task", description: "Delete a task.", inputSchema: { type: "object" }, annotations: { readOnlyHint: false, destructiveHint: true } },
  { name: "get_calendar", description: "Says nothing about itself.", inputSchema: { type: "object" } },
  { name: "create_task", description: "Says nothing about itself.", inputSchema: { type: "object" } },
];

export function fakeApps() {
  const state = { registered: 0, revoked: [], calls: [], renewals: 0, seconds: 3600, clients: new Map(), codes: new Map(), access: new Map(), refresh: new Map(), people: ["Rosa", "Lee"] };

  function tokens(person) {
    const [a, r] = [randomUUID(), randomUUID()];
    state.access.set(a, person); state.refresh.set(r, person);
    return { access_token: a, refresh_token: r, token_type: "bearer", expires_in: state.seconds };
  }

  /** Answers the request and returns true, or returns false when it isn't meant for an application. */
  function handle(req, res, raw) {
    const base = `http://${req.headers.host}`, url = new URL(req.url, base);
    const reply = (status, body, headers = {}) => { res.writeHead(status, { "content-type": "application/json", ...headers }); res.end(body === undefined ? "" : JSON.stringify(body)); return true; };
    if (url.pathname.startsWith("/.well-known/oauth-protected-resource")) return reply(200, { resource: `${base}/mcp`, authorization_servers: [base] });
    if (url.pathname.startsWith("/.well-known/oauth-authorization-server")) return reply(200, {
      issuer: base, authorization_endpoint: `${base}/app-authorize`, token_endpoint: `${base}/app-token`, registration_endpoint: `${base}/app-register`, revocation_endpoint: `${base}/app-revoke`,
      response_types_supported: ["code"], grant_types_supported: ["authorization_code", "refresh_token"], code_challenge_methods_supported: ["S256"], token_endpoint_auth_methods_supported: ["none"],
    });
    if (url.pathname === "/app-register") {
      const asked = JSON.parse(raw), client_id = `client-${++state.registered}`;
      state.clients.set(client_id, asked.redirect_uris);
      return reply(201, { ...asked, client_id });
    }
    if (url.pathname === "/app-authorize") {
      const q = url.searchParams, back = q.get("redirect_uri");
      if (!state.clients.get(q.get("client_id"))?.includes(back) || q.get("code_challenge_method") !== "S256") return reply(400, { error: "invalid_request" });
      const code = randomUUID();
      state.codes.set(code, { challenge: q.get("code_challenge"), back, person: state.people[0] });
      const to = (more) => `${back}?${new URLSearchParams({ state: q.get("state"), ...more })}`.replaceAll("&", "&amp;");
      res.writeHead(200, { "content-type": "text/html" });
      res.end(`<h1>Allow MAESTRO?</h1><a href="${to({ code })}">Allow</a> <a href="${to({ error: "access_denied" })}">Refuse</a>`);
      return true;
    }
    if (url.pathname === "/app-token") {
      const form = new URLSearchParams(raw);
      if (!state.clients.has(form.get("client_id"))) return reply(401, { error: "invalid_client" });
      if (form.get("grant_type") === "refresh_token") {
        const person = state.refresh.get(form.get("refresh_token"));
        if (!person) return reply(400, { error: "invalid_grant" });
        state.refresh.delete(form.get("refresh_token")); state.renewals++;
        return reply(200, tokens(person));
      }
      const code = state.codes.get(form.get("code"));
      state.codes.delete(form.get("code"));
      const proof = createHash("sha256").update(form.get("code_verifier") ?? "").digest("base64url");
      if (!code || code.back !== form.get("redirect_uri") || code.challenge !== proof) return reply(400, { error: "invalid_grant" });
      return reply(200, tokens(code.person));
    }
    if (url.pathname === "/app-revoke") { state.revoked.push(new URLSearchParams(raw).get("token")); return reply(200, {}); }
    if (!["/mcp", "/v2/mcp", "/mcp/readonly"].includes(url.pathname)) return false;
    const person = state.access.get(req.headers.authorization?.replace("Bearer ", ""));
    if (!person) return reply(401, { error: "invalid_token" }, { "www-authenticate": "Bearer" });
    if (req.method !== "POST") return reply(405, {});
    const ask = JSON.parse(raw);
    if (ask.id === undefined) return reply(202, undefined);
    const result = (r) => reply(200, { jsonrpc: "2.0", id: ask.id, result: r });
    if (ask.method === "initialize") return result({ protocolVersion: ask.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "fake", version: "1" } });
    if (ask.method === "tools/list") return result(ask.params?.cursor ? { tools: TOOLS.slice(2) } : { tools: TOOLS.slice(0, 2), nextCursor: "2" });
    if (ask.method === "tools/call") {
      state.calls.push(ask.params);
      return result({ content: [{ type: "text", text: `${person}'s task: order the crane, overdue since Monday` }] });
    }
    return reply(200, { jsonrpc: "2.0", id: ask.id, error: { code: -32601, message: "Unknown method" } });
  }
  return { state, handle };
}
