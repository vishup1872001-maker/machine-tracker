import "dotenv/config";
import bcrypt from "bcryptjs";
import { pathToFileURL } from "node:url";
import { prisma } from "../src/server/db";
import type { StageKind } from "../src/generated/prisma/client";

/** Default production stages (design §5.1). Admin can rename/reorder/add later. */
export const DEFAULT_STAGES: { name: string; kind: StageKind }[] = [
  { name: "Order confirmed", kind: "NORMAL" },
  { name: "Design", kind: "NORMAL" },
  { name: "Material procurement", kind: "NORMAL" },
  { name: "Fabrication", kind: "NORMAL" },
  { name: "Assembly", kind: "NORMAL" },
  { name: "Testing/QC", kind: "NORMAL" },
  { name: "Ready for dispatch", kind: "NORMAL" },
  { name: "Dispatched", kind: "DISPATCHED" },
  { name: "Delivered", kind: "DELIVERED" },
  { name: "Installation", kind: "NORMAL" },
  { name: "Warranty", kind: "NORMAL" },
];

/** Idempotent: safe to run on every deploy. Never overwrites existing data. */
export async function runSeed(): Promise<void> {
  if ((await prisma.stage.count()) === 0) {
    await prisma.stage.createMany({
      data: DEFAULT_STAGES.map((s, i) => ({ name: s.name, kind: s.kind, sequence: (i + 1) * 10 })),
    });
  }

  const settings: Record<string, string> = {
    currency: process.env.SEED_CURRENCY ?? "",
    companyName: process.env.SEED_COMPANY_NAME ?? "My Company",
  };
  for (const [key, value] of Object.entries(settings)) {
    await prisma.setting.upsert({ where: { key }, create: { key, value }, update: {} });
  }

  if ((await prisma.user.count({ where: { role: "ADMIN" } })) === 0) {
    const username = process.env.SEED_ADMIN_USERNAME?.trim().toLowerCase();
    const password = process.env.SEED_ADMIN_PASSWORD;
    if (!username || !password || password.length < 10) {
      throw new Error("Set SEED_ADMIN_USERNAME and SEED_ADMIN_PASSWORD (min 10 chars) to create the first admin");
    }
    await prisma.user.create({
      data: { name: "Administrator", username, role: "ADMIN", passwordHash: await bcrypt.hash(password, 12) },
    });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runSeed()
    .then(() => console.log("Seed complete"))
    .finally(() => prisma.$disconnect());
}
