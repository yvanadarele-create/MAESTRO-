// Stand-ins for Brevo, Cloudflare Turnstile, Google Drive and the applications with an MCP server, so tests reach no real service. GET /outbox shows what was sent.
import { createServer } from "node:http";
import { fakeApps } from "./fake-apps.mjs";

const outbox = [];
// One Google account with two files. Tests change them by posting to /drive-test.
const drive = {
  "site-notes-1": { name: "Site notes.txt", mimeType: "text/plain", md5Checksum: "a", text: "The crane inspection is on Monday." },
  "video-1": { name: "Tour.mp4", mimeType: "video/mp4", md5Checksum: "b", text: "x" },
};
let revoked = 0;
const apps = fakeApps();
createServer(async (req, res) => {
  let raw = "";
  for await (const c of req) raw += c;
  const reply = (status, body) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
  if (req.url === "/outbox") return reply(200, outbox);
  if (req.url === "/v3/smtp/email" && req.method === "POST") {
    const mail = JSON.parse(raw);
    if (req.headers["api-key"] !== "test-brevo") return reply(401, { code: "unauthorized" });
    if (!mail.sender?.email || !mail.to?.[0]?.email || !mail.subject || !mail.htmlContent) return reply(400, { code: "missing_parameter" });
    if (mail.to[0].email.startsWith("undeliverable")) return reply(500, { code: "down" });
    outbox.push(mail);
    return reply(201, { messageId: "<1@test>" });
  }
  if (req.url === "/siteverify" && req.method === "POST") {
    const form = new URLSearchParams(raw);
    return reply(200, { success: form.get("secret") === "test-secret" && form.get("response") === "human", "error-codes": ["invalid-input-response"] });
  }
  const url = new URL(req.url, "http://x");
  if (apps.handle(req, res, raw)) return;
  if (url.pathname === "/drive-test") { if (raw) Object.assign(drive[JSON.parse(raw).id], JSON.parse(raw)); return reply(200, { revoked }); }
  if (url.pathname === "/oauth/token") {
    const form = new URLSearchParams(raw);
    if (form.get("client_secret") !== "test-google-secret") return reply(401, { error: "invalid_client" });
    if (form.get("code") === "good" && form.get("redirect_uri").endsWith("/api/connections/google/callback")) return reply(200, { access_token: "short", refresh_token: "lasting", expires_in: 3599, scope: "https://www.googleapis.com/auth/drive.file" });
    if (form.get("code") === "unticked") return reply(200, { access_token: "short", refresh_token: "lasting", expires_in: 3599, scope: "" });
    if (form.get("refresh_token") === "lasting" && !revoked) return reply(200, { access_token: "short", expires_in: 3599 });
    return reply(400, { error: "invalid_grant" });
  }
  if (url.pathname === "/oauth/revoke") { revoked++; return reply(200, {}); }
  if (url.pathname.startsWith("/drive/v3/")) {
    if (req.headers.authorization !== "Bearer short") return reply(401, {});
    if (url.pathname === "/drive/v3/about") return reply(200, { user: { emailAddress: "leo.drive@example.com" } });
    const file = drive[url.pathname.split("/")[4]];
    if (!file) return reply(404, { error: { errors: [{ reason: "notFound" }] } });
    if (url.searchParams.get("alt") === "media") { res.writeHead(200); return res.end(file.text); }
    return reply(200, { ...file, size: String(file.text.length), text: undefined, trashed: Boolean(file.trashed) });
  }
  reply(404, {});
}).listen(Number(process.argv[2] ?? 4011), "127.0.0.1");
