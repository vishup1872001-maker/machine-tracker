import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/server/db";

const Dec = Prisma.Decimal;
export type NeedRow = { materialId: string; partNo: string; name: string; unit: string; needed: string; issued: string; stillNeeded: string; excess: string; takenBy: string[] };

/** Parts list of the machine's version against what was issued to it (design §15.2 "needed vs issued"). */
export async function machineNeeds(machineId: string): Promise<{ hasBom: boolean; versionNo: number | null; rows: NeedRow[] }> {
  const m = await prisma.machine.findUniqueOrThrow({ where: { id: machineId }, include: { bomVersion: { include: { lines: true } } } });
  const need = new Map((m.bomVersion?.lines ?? []).map((l) => [l.materialId, new Dec(l.qty)]));
  const issuedRows = await prisma.stockMovement.groupBy({ by: ["materialId"], where: { machineId, type: { in: ["ISSUE", "RETURN"] } }, _sum: { qty: true } });
  const issued = new Map(issuedRows.map((r) => [r.materialId, new Dec(r._sum.qty ?? 0).neg()]));
  const ids = [...new Set([...need.keys(), ...[...issued].filter(([, q]) => !q.isZero()).map(([id]) => id)])];
  const mats = await prisma.material.findMany({ where: { id: { in: ids } } });
  const people = await prisma.stockMovement.findMany({
    where: { machineId, type: "ISSUE", reversalOfId: null, materialId: { in: ids } }, select: { materialId: true, person: { select: { name: true } } }, orderBy: { at: "asc" },
  });
  const rows = mats.map((mat) => {
    const n = need.get(mat.id) ?? new Dec(0);
    const i = issued.get(mat.id) ?? new Dec(0);
    return {
      materialId: mat.id, partNo: mat.partNo, name: mat.name, unit: mat.stockUnit, needed: n.toString(), issued: i.toString(),
      stillNeeded: Prisma.Decimal.max(0, n.minus(i)).toString(), excess: Prisma.Decimal.max(0, i.minus(n)).toString(),
      takenBy: [...new Set(people.filter((p) => p.materialId === mat.id && p.person).map((p) => p.person!.name))],
    };
  });
  return { hasBom: !!m.bomVersion, versionNo: m.bomVersion?.versionNo ?? null, rows: rows.sort((a, b) => a.partNo.localeCompare(b.partNo)) };
}
