import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { checkServices } from "@/lib/startup-check";

let status = { ai: 200, google: "invalid_grant", mail: 200 };
beforeEach(() => {
  status = { ai: 200, google: "invalid_grant", mail: 200 };
  for (const [k, v] of Object.entries({ ANTHROPIC_API_KEY: "sk-private", GOOGLE_CLIENT_ID: "1-x", GOOGLE_CLIENT_SECRET: "private", BREVO_API_KEY: "private", EMAIL_FROM: "a@example.com" })) vi.stubEnv(k, v);
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.endsWith("/token")) return Response.json({ error: status.google }, { status: 400 });
    if (url.endsWith("/v3/account")) return Response.json({}, { status: status.mail });
    return status.ai === 200
      ? Response.json({ id: "m", type: "message", role: "assistant", content: [], stop_reason: "max_tokens", usage: {} })
      : Response.json({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }, { status: status.ai });
  });
});
afterAll(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

test("keys that work, are refused or are missing are told apart, and never shown", async () => {
  expect(await checkServices()).toMatchObject({ "AI answers": "working", "Google sign-in": "working", "Google Drive": "off", Email: "working" });
  status = { ai: 401, google: "invalid_client", mail: 401 };
  const failed = await checkServices();
  expect(failed["AI answers"]).toMatch(/^failing: .*invalid x-api-key/);
  expect(failed["Google sign-in"]).toBe("failing: invalid_client");
  expect(failed.Email).toBe("failing: status 401");
  expect(JSON.stringify(failed)).not.toContain("private");
  vi.stubEnv("ANTHROPIC_API_KEY", "");
  expect((await checkServices())["AI answers"]).toBe("off");
});

test("a connection that fails at first is tried again", async () => {
  vi.stubEnv("ANTHROPIC_API_KEY", "");
  vi.stubEnv("BREVO_API_KEY", "");
  let calls = 0;
  vi.stubGlobal("fetch", async (input: string | URL) => {
    if (!String(input).endsWith("/token")) return Response.json({}, { status: 404 });
    if (!calls++) throw new TypeError("fetch failed", { cause: new AggregateError([Object.assign(new Error("x"), { code: "ETIMEDOUT" })]) });
    return Response.json({ error: "invalid_grant" }, { status: 400 });
  });
  expect((await checkServices())["Google sign-in"]).toBe("working");
  expect(calls).toBe(2);
});
