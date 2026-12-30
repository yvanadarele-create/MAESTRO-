/** On start, allows slow connections and writes to the server log which outside services are on and accept their key. */
export async function register() {
  // Next.js drops this block from the other runtime only when the condition is written this way round.
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV === "production") {
    // Node gives each address a quarter of a second to answer, which a small, busy server often misses. Google sign-in would then fail.
    (await import("node:net")).setDefaultAutoSelectFamilyAttemptTimeout(3000);
    const { checkServices } = await import("./lib/startup-check");
    void checkServices().then((services) => {
      for (const [name, state] of Object.entries(services)) console.log(`Service check: ${name}: ${state}`);
    });
  }
}
