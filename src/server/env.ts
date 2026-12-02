/** Required settings. The app refuses to start without them (design §8, plan Global Constraints). */
const REQUIRED = ["DATABASE_URL", "SESSION_SECRET", "FACTORY_TZ"] as const;

export function assertEnv(env: Record<string, string | undefined> = process.env): void {
  const missing = REQUIRED.filter((k) => !env[k] || env[k]!.trim() === "");
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
  }
  try {
    new Intl.DateTimeFormat("en", { timeZone: env.FACTORY_TZ });
  } catch {
    throw new Error(`FACTORY_TZ "${env.FACTORY_TZ}" is not a valid IANA time zone`);
  }
}
