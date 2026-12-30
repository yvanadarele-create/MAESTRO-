import Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeAll, expect, test } from "vitest";
import { answer, mark, type ChatEvent, type PastMessage, type Source } from "@/lib/ai/chat";
import { explain } from "@/lib/ai/client";
import { toBlocks } from "@/lib/ai/tools";
import { startWithQuestion } from "@/lib/conversations";
import type { Who } from "@/lib/db";
import { addUpload, listDocuments, searchPassages } from "@/lib/documents";
import { startFake } from "./fake-anthropic.mjs";
import { asPerson, colleague, company, textFile } from "./helpers";

let fake: Awaited<ReturnType<typeof startFake>>;
let owner: Who, member: Who;

beforeAll(async () => {
  fake = await startFake();
  process.env.ANTHROPIC_BASE_URL = fake.url;
  process.env.ANTHROPIC_API_KEY = "test";
  owner = await company("Acme");
  member = await colleague(owner, "member");
  await addUpload(owner, textFile("Smith_Contract.txt", "Payment terms: invoices are due within 30 days of receipt."), "company");
  await addUpload(owner, textFile("Salaries.txt", "Payment terms for executives: SECRET-SALARY 400000."), "admins");
});
afterAll(() => fake.close());

const ask = (content: string): PastMessage[] => [{ role: "user", content, files: [] }];
async function run(who: Who, past: PastMessage[], signal = new AbortController().signal) {
  const events: ChatEvent[] = [];
  const from = fake.requests.length;
  await answer(asPerson(who), past, (e) => events.push(e), signal);
  return {
    text: events.map((e) => (e.type === "text" ? e.text : "")).join(""),
    sources: events.flatMap((e): Source[] => (e.type === "source" ? [e.source] : [])),
    steps: events.flatMap((e) => (e.type === "step" ? [e.text] : [])),
    files: events.flatMap((e) => (e.type === "file" ? [e.file] : [])),
    sent: JSON.stringify(fake.requests.slice(from)),
  };
}

test("an answer cites the passage it used", async () => {
  const r = await run(member, ask("What are the payment terms?"));
  expect(r.text).toBe(`I'll look that up.\n\nPayment is due within 30 days${mark(1)}. Ask the project manager about exceptions.`);
  expect(r.sources).toMatchObject([{ n: 1, name: "Smith_Contract.txt", quote: "Payment terms: invoices are due within 30 days of receipt.", origin: "upload" }]);
  expect(r.steps).toEqual(["Searched for “What are the payment terms?”"]);
});

test("restricted documents never reach the AI service for someone who may not see them", async () => {
  expect((await run(owner, ask("payment terms for executives"))).sent).toContain("SECRET-SALARY");
  const r = await run(member, ask("payment terms for executives"));
  expect(r.sent).not.toContain("SECRET-SALARY");
  expect(r.sent).not.toContain("Salaries");
});

test("the model can't forge a citation mark", async () => {
  const r = await run(member, ask("hello"));
  expect(r.text).not.toMatch(/[\uE000\uE001]/);
  expect(r.sources).toEqual([]);
});

test("a report is saved as a private file", async () => {
  const r = await run(member, ask("Write a report on payment terms"));
  expect(r.files).toMatchObject([{ name: "Payment terms summary.docx" }]);
  const saved = (await listDocuments(member)).find((d) => d.id === r.files[0].id);
  expect(saved).toMatchObject({ visibility: "private", origin: "maestro", status: "ready", mine: true });
  expect((await listDocuments(owner)).some((d) => d.id === r.files[0].id)).toBe(false);
  // Its own draft must not become the source of a later answer, unless it is named.
  expect((await run(member, ask("payment due days"))).sources.map((s) => s.name)).toEqual(["Smith_Contract.txt"]);
  const named = await searchPassages(member, "payment due days", [r.files[0].id]);
  expect(named[0]).toMatchObject({ origin: "maestro" });
  expect(named[0].content).toContain("Payment is due in 30 days.");
});

test("failures are explained in plain words", async () => {
  const err = await run(member, ask("broken key")).catch((e) => e);
  expect(explain(err)).toMatch(/AI access isn't set up correctly/);
  const noCredit = { type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API." } };
  expect(explain(Anthropic.APIError.generate(400, noCredit, undefined, new Headers()))).toMatch(/billing problem/);
});

test("Stop ends the answer", async () => {
  const stop = new AbortController();
  setTimeout(() => stop.abort(), 100);
  await expect(run(member, ask("slowly"), stop.signal)).rejects.toThrow();
});

test("history always starts with a question and alternates", () => {
  const m = (role: "user" | "assistant", content: string): PastMessage => ({ role, content, files: [] });
  expect(startWithQuestion([m("assistant", "x"), m("user", "a"), m("user", "b"), m("assistant", "c")]).map((x) => x.content)).toEqual(["a\n\nb", "c"]);
});

test("passages are cut into blocks without losing text", () => {
  const text = Array.from({ length: 30 }, (_, i) => `Line ${i} with some words in it`).join("\n");
  expect(toBlocks(text).join("\n")).toBe(text);
  expect(toBlocks(text).length).toBeGreaterThan(3);
});
