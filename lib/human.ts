import "server-only";
import { env } from "./env";
import { clientIp } from "./session";

/** Checks the Cloudflare Turnstile answer. Always true while Turnstile isn't set up. */
export async function isHuman(form: FormData): Promise<boolean> {
  if (!env.turnstile.siteKey) return true;
  const response = form.get("cf-turnstile-response");
  if (typeof response !== "string" || !response) return false;
  try {
    const res = await fetch(env.turnstile.verifyUrl, {
      method: "POST",
      body: new URLSearchParams({ secret: env.turnstile.secret, response, remoteip: await clientIp() }),
      signal: AbortSignal.timeout(8_000),
    });
    const result = await res.json();
    if (!result.success) console.warn("Turnstile refused a visitor:", result["error-codes"]);
    return result.success === true;
  } catch (err) {
    console.error("Turnstile could not be reached", err);
    return false;
  }
}
