// Stand-ins for Brevo and Cloudflare Turnstile, so tests send no real email. GET /outbox shows what was sent.
import { createServer } from "node:http";

const outbox = [];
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
  reply(404, {});
}).listen(Number(process.argv[2] ?? 4011), "127.0.0.1");
