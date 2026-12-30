import { anthropic, common } from "./ai/client";
import { env } from "./env";

type State = "off" | "on" | "working" | `failing: ${string}`;

/** "on" means set but not tested, because only a browser can try it. Asks each outside service whether it accepts our key. Costs one very short AI message. No key is ever part of the result. */
export async function checkServices(): Promise<Record<string, State>> {
  const { google, drive, email, turnstile } = env;
  const [ai, googleSignIn, mail] = await Promise.all([
    check(env.aiReady, async () => {
      await anthropic().beta.messages.create({ ...common(), max_tokens: 16, messages: [{ role: "user", content: "Say OK." }] }, { timeout: 30_000, maxRetries: 1 });
    }),
    check(google.ready, async () => {
      // Google looks at the client's secret before the code, so a made-up code shows whether the secret is right.
      const body = new URLSearchParams({ grant_type: "authorization_code", code: "startup-check", client_id: google.clientId, client_secret: google.clientSecret, redirect_uri: `${env.appUrl}/api/auth/callback/google` });
      const res = await fetch(`${drive.oauthUrl}/token`, { method: "POST", body, signal: AbortSignal.timeout(10_000) });
      const { error } = (await res.json()) as { error?: string };
      if (error !== "invalid_grant") throw new Error(error ?? `status ${res.status}`);
    }),
    check(email.ready, async () => {
      const res = await fetch(`${email.baseUrl}/v3/account`, { headers: { "api-key": email.key }, signal: AbortSignal.timeout(10_000) });
      if (!res.ok) throw new Error(`status ${res.status}`);
    }),
  ]);
  return { "AI answers": ai, "Google sign-in": googleSignIn, "Google Drive": drive.ready ? "on" : "off", Email: mail, "Bot check": turnstile.siteKey ? "on" : "off" };
}

async function check(on: boolean, ask: () => Promise<void>): Promise<State> {
  if (!on) return "off";
  try {
    await ask();
    return "working";
  } catch (err) {
    return `failing: ${(err instanceof Error ? err.message : String(err)).slice(0, 200)}`;
  }
}
