function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return value;
}

export const env = {
  get databaseUrl() {
    return required("DATABASE_URL");
  },
  get authSecret() {
    return required("BETTER_AUTH_SECRET");
  },
  /** Public address of the site. Render sets RENDER_EXTERNAL_URL by itself. */
  get appUrl() {
    return process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || "http://localhost:3000";
  },
  get aiReady() {
    return Boolean(process.env.ANTHROPIC_API_KEY);
  },
  get model() {
    return process.env.MAESTRO_MODEL || "claude-opus-5-6";
  },
  get dailyMessages() {
    return Number(process.env.DAILY_MESSAGE_LIMIT) || 200;
  },
  /** Across all companies, so that an open sign-up can't run up the AI bill. */
  get totalMessages() {
    return Number(process.env.DAILY_TOTAL_LIMIT) || 1000;
  },
  /** Email is on once both the key and the sender address are set. */
  get email() {
    const key = process.env.BREVO_API_KEY ?? "", from = process.env.EMAIL_FROM ?? "";
    return { ready: Boolean(key && from), key, from, notify: process.env.NOTIFY_EMAIL ?? "", baseUrl: process.env.BREVO_BASE_URL || "https://api.brevo.com" };
  },
  get google() {
    const clientId = process.env.GOOGLE_CLIENT_ID ?? "", clientSecret = process.env.GOOGLE_CLIENT_SECRET ?? "";
    return { ready: Boolean(clientId && clientSecret), clientId, clientSecret };
  },
  /** The site key is public and only given out when the secret is set too. */
  get turnstile() {
    const secret = process.env.TURNSTILE_SECRET_KEY ?? "";
    return { siteKey: (secret && process.env.TURNSTILE_SITE_KEY) || undefined, secret, verifyUrl: process.env.TURNSTILE_VERIFY_URL || "https://challenges.cloudflare.com/turnstile/v0/siteverify" };
  },
  /** In production, sign-up stays closed unless there is an early-access code or it is opened on purpose. */
  get signup(): { mode: "open" | "closed" | "code"; code: string } {
    const code = process.env.EARLY_ACCESS_CODE;
    if (code) return { mode: "code", code };
    const open = process.env.NODE_ENV !== "production" || process.env.SIGNUP_OPEN === "true";
    return { mode: open ? "open" : "closed", code: "" };
  },
};
