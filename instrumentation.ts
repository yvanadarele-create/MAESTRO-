/** On start, writes to the server log which outside services are on and accept their key. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;
  const { checkServices } = await import("./lib/startup-check");
  void checkServices().then((services) => {
    for (const [name, state] of Object.entries(services)) console.log(`Service check: ${name}: ${state}`);
  });
}
