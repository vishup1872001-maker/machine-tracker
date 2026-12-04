import type { Prisma } from "@/generated/prisma/client";

/**
 * Atomically takes the next value of a counter inside the caller's transaction.
 * The upsert locks the counter row, so concurrent transactions queue instead of colliding,
 * and a rolled-back transaction gives its number back.
 */
async function take(tx: Prisma.TransactionClient, key: string, year: number): Promise<number> {
  const rows = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO "counters" ("key", "year", "value") VALUES (${key}, ${year}, 1)
    ON CONFLICT ("key") DO UPDATE SET "value" = "counters"."value" + 1
    RETURNING "value"`;
  return rows[0].value;
}

const pad4 = (n: number) => String(n).padStart(4, "0");

/** `ORD-<year>-0001`; one sequence per calendar year of the (date-only) order date. */
export async function nextOrderNo(tx: Prisma.TransactionClient, date: Date): Promise<string> {
  const year = date.getUTCFullYear(); // business dates are stored as UTC-midnight calendar dates
  return `ORD-${year}-${pad4(await take(tx, `order:${year}`, year))}`;
}

/** `<MODELCODE>-0001`; one sequence per model, never resets. Non-alphanumerics removed, upper-cased. */
export async function nextSerialNo(tx: Prisma.TransactionClient, modelCode: string): Promise<string> {
  const prefix = modelCode.replace(/[^a-z0-9]/gi, "").toUpperCase();
  if (!prefix) throw new Error(`Model code "${modelCode}" has no letters or digits`);
  return `${prefix}-${pad4(await take(tx, `serial:${prefix}`, 0))}`;
}

/** `B-0001`; one sequence for frame builds, never resets. */
export async function nextBuildNo(tx: Prisma.TransactionClient): Promise<string> {
  return `B-${pad4(await take(tx, "build", 0))}`;
}
