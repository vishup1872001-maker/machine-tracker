import { prisma } from "@/server/db";

export type Settings = { currency: string; companyName: string };

export async function getSettings(): Promise<Settings> {
  const rows = await prisma.setting.findMany();
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return { currency: map.currency ?? "", companyName: map.companyName ?? "" };
}
