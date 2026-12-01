// Runs once when the server starts: fail fast if required settings are missing.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { assertEnv } = await import("@/server/env");
    assertEnv();
  }
}
