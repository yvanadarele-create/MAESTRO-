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
  /** "open" only outside production: an open sign-up would let strangers spend the AI budget. */
  get signup(): { mode: "open" | "closed" | "code"; code: string } {
    const code = process.env.EARLY_ACCESS_CODE;
    if (code) return { mode: "code", code };
    return { mode: process.env.NODE_ENV === "production" ? "closed" : "open", code: "" };
  },
};
