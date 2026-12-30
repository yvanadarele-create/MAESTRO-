import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { env } from "../env";

let client: Anthropic | undefined;
export const anthropic = () => (client ??= new Anthropic());

/**
 * Settings every request shares. If the model's safety filter declines a harmless
 * request, "fallbacks" has the API retry it on another Claude model by itself.
 */
export const common = () => ({
  model: env.model,
  betas: ["server-side-fallback-2026-07-01" as const],
  fallbacks: "default" as const,
});

/** Turns an API failure into something a business user can act on. The cause goes to the server log. */
export function explain(err: unknown): string {
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return "MAESTRO's AI access isn't set up correctly. Ask your administrator to check the API key.";
  }
  if (err instanceof Anthropic.RateLimitError) return "MAESTRO is handling a lot of requests right now. Wait a minute and try again.";
  // An account without credit is refused as an invalid request, and only the message tells it apart.
  if (err instanceof Anthropic.APIError && (err.type === "billing_error" || /credit balance/i.test(err.message))) {
    return "MAESTRO's AI account has a billing problem. Ask your administrator to check it.";
  }
  if (err instanceof Anthropic.APIConnectionError || err instanceof Anthropic.InternalServerError) {
    return "The AI service can't be reached right now. Try again in a few minutes.";
  }
  return "Something went wrong while answering. Try again.";
}
