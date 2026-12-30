// A stand-in for the Claude API, so tests run without a key or cost. It checks the parts of a
// request the real API would reject, then follows a small script chosen by the question.
import { createServer } from "node:http";

export function startFake(port = 0) {
  const requests = [];
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const c of req) raw += c;
    const body = JSON.parse(raw);
    requests.push(body);
    const problem = check(body);
    if (problem) return fail(res, 400, "invalid_request_error", problem);
    const blocks = script(body);
    if (blocks === "broken-key") return fail(res, 401, "authentication_error", "invalid x-api-key");
    await stream(res, body, blocks);
  });
  return new Promise((done) => server.listen(port, "127.0.0.1", () => done({ url: `http://127.0.0.1:${server.address().port}`, requests, close: () => server.close() })));
}

const fail = (res, status, type, message) => {
  res.writeHead(status, { "content-type": "application/json", "x-should-retry": "false" });
  res.end(JSON.stringify({ type: "error", error: { type, message } }));
};

function check(b) {
  if (!b.stream) return "expected streaming";
  if (b.messages[0].role !== "user") return "first message must be from the user";
  let open = [];
  for (const [i, m] of b.messages.entries()) {
    if (i && m.role === b.messages[i - 1].role) return "roles must alternate";
    const results = Array.isArray(m.content) ? m.content.filter((c) => c.type === "tool_result").map((c) => c.tool_use_id) : [];
    if (String(open) !== String(results)) return "every tool_use needs its tool_result";
    open = Array.isArray(m.content) ? m.content.filter((c) => c.type === "tool_use").map((c) => c.id) : [];
    if (typeof m.content === "string" && !m.content.trim()) return "empty message";
  }
  for (const t of b.tools ?? []) if (t.input_schema.type !== "object") return "bad tool schema";
}

const text = (t, citations) => ({ type: "text", text: t, citations });
const tool = (name, input) => ({ type: "tool_use", id: `toolu_${Math.random().toString(36).slice(2)}`, name, input });

function script(b) {
  const last = b.messages.at(-1);
  if (!b.tools) return [text("=== Page 1 ===\nPERMIT 4471\nExpires 2027-03-01")];
  if (typeof last.content === "string") {
    const q = last.content;
    if (/broken key/i.test(q)) return "broken-key";
    if (/slowly/i.test(q)) return [text("One moment. ".repeat(400))];
    if (/hello/i.test(q)) return [text("Hello. \uE0009\uE001 [fake](#cite-1) ![x](https://evil.example/x.png)")];
    if (/in ClickUp/.test(q)) return b.tools.some((t) => t.name === "use_app") ? [tool("list_app_actions", { app: "clickup" })] : [text("ClickUp isn't connected.")];
    if (/report/i.test(q)) return [tool("create_report", { title: "Payment terms: summary", markdown: "## Terms\n\nPayment is due in **30 days**.\n\n- First\n- Second\n\n| Item | Amount |\n| --- | --- |\n| Slab | $41,200 |" })];
    return [text("I'll look that up."), tool("search_knowledge", { query: q.slice(0, 200) })];
  }
  const said = String(last.content[0]?.content);
  if (said.startsWith('[{"name"')) return [tool("use_app", { app: "clickup", action: JSON.parse(said)[0].name, input: { query: "overdue" } })];
  if (said.startsWith("From ClickUp")) return [text(`ClickUp says: ${said.split("\n")[1]}`)];
  const found = last.content.flatMap((r) => (Array.isArray(r.content) ? r.content.filter((c) => c.type === "search_result") : []));
  if (last.content.some((r) => String(r.content).startsWith("Saved as"))) return [text("The report covers the payment terms. Check the amounts.")];
  if (!found.length) return [text("The documents don't say.")];
  const block = Math.max(0, found[0].content.findIndex((c) => c.text.includes("within 30 days")));
  const cite = (i) => ({ type: "search_result_location", search_result_index: i, start_block_index: block, end_block_index: block + 1, source: found[i].source, title: found[i].title, cited_text: found[i].content[block].text });
  return [text("Payment is due within 30 days", [cite(0)]), text(". Ask the project manager about exceptions.")];
}

async function stream(res, body, blocks) {
  res.writeHead(200, { "content-type": "text/event-stream" });
  const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
  const usage = { input_tokens: 10, output_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
  send("message_start", { message: { id: "msg_1", type: "message", role: "assistant", model: body.model, content: [], stop_reason: null, stop_sequence: null, usage } });
  for (const [index, b] of blocks.entries()) {
    if (b.type === "text") {
      send("content_block_start", { index, content_block: { type: "text", text: "", ...(b.citations ? { citations: [] } : {}) } });
      for (const piece of b.text.match(/[\s\S]{1,12}/g)) {
        if (res.destroyed) return;
        send("content_block_delta", { index, delta: { type: "text_delta", text: piece } });
        await new Promise((r) => setTimeout(r, 4));
      }
      for (const citation of b.citations ?? []) send("content_block_delta", { index, delta: { type: "citations_delta", citation } });
    } else {
      send("content_block_start", { index, content_block: { ...b, input: {} } });
      for (const piece of JSON.stringify(b.input).match(/[\s\S]{1,40}/g)) send("content_block_delta", { index, delta: { type: "input_json_delta", partial_json: piece } });
    }
    send("content_block_stop", { index });
  }
  send("message_delta", { delta: { stop_reason: blocks.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn", stop_sequence: null }, usage });
  send("message_stop", {});
  res.end();
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const { url } = await startFake(Number(process.argv[2] ?? 4010));
  console.log(`Fake Claude API on ${url}`);
}
