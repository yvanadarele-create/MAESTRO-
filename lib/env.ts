import { databaseUrl } from "./database-url.mjs";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return value;
}

function vercelUrl() {
  const host = process.env.VERCEL_ENV === "production" ? process.env.VERCEL_PROJECT_PRODUCTION_URL : process.env.VERCEL_URL;
  return host && `https://${host}`;
}

export const env = {
  get databaseUrl() {
    return databaseUrl(required("DATABASE_URL"));
  },
  get authSecret() {
    return required("BETTER_AUTH_SECRET");
  },
  /** Public address of the site. Render and Vercel set theirs by themselves. */
  get appUrl() {
    return process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || vercelUrl() || "http://localhost:3000";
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
  /** Uses the same Google client as sign-in. The API key is public: Google's file window needs it in the browser. */
  get drive() {
    const apiKey = process.env.GOOGLE_API_KEY ?? "";
    return {
      ready: Boolean(this.google.ready && apiKey), apiKey,
      appId: this.google.clientId.split("-")[0], // a client id starts with its Google Cloud project's number
      oauthUrl: process.env.GOOGLE_OAUTH_URL || "https://oauth2.googleapis.com", apiUrl: process.env.GOOGLE_DRIVE_URL || "https://www.googleapis.com",
    };
  },
  /** Asana wants MAESTRO registered by hand. The other applications in lib/app-catalog.ts need no keys. */
  get asana() {
    const id = process.env.ASANA_CLIENT_ID ?? "", secret = process.env.ASANA_CLIENT_SECRET ?? "";
    return { ready: Boolean(id && secret), id, secret };
  },
  /** Tests send every application's traffic here instead. */
  get appsUrl() {
    return process.env.APPS_BASE_URL || "";
  },
  /** The site key is public and only given out when the secret is set too. */
  get turnstile() {
    const secret = process.env.TURNSTILE_SECRET_KEY ?? "";
    return { siteKey: (secret && process.env.TURNSTILE_SITE_KEY) || undefined, secret, verifyUrl: process.env.TURNSTILE_VERIFY_URL || "https://challenges.cloudflare.com/turnstile/v0/siteverify" };
  },
};
