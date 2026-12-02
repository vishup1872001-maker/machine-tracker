import type { Role } from "@/generated/prisma/client";

/** Order money fields only ADMIN may see (design §3). */
export const COMMERCIAL_FIELDS = ["orderValue", "advanceReceived"] as const;
type Commercial = (typeof COMMERCIAL_FIELDS)[number];

const seesMoney = (role: Role) => role === "ADMIN";

export function redactOrder<T extends Partial<Record<Commercial, unknown>>>(order: T, role: Role): T {
  if (seesMoney(role)) return order;
  const copy = { ...order };
  for (const f of COMMERCIAL_FIELDS) delete copy[f];
  return copy;
}

export function redactMachine<T extends { order?: Partial<Record<Commercial, unknown>> | null }>(machine: T, role: Role): T {
  if (seesMoney(role) || !machine.order) return machine;
  return { ...machine, order: redactOrder(machine.order, role) };
}
