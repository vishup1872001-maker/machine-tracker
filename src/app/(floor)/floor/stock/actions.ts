"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/server/db";
import { currentUser } from "@/server/auth/current";
import { receiveStock, issueStock, returnStock, countStock, scrapStock, reverseMovement } from "@/server/stock/stock.service";
import { toResult, type ActionResult } from "@/server/action-result";
import { formatQty } from "@/lib/format";

export type StockResult = ActionResult<{ done: string }>;
const s = (f: FormData, k: string) => String(f.get(k) ?? "");

function refresh(materialId: string, machineId?: string) {
  revalidatePath(`/floor/stock/${materialId}`);
  revalidatePath(`/materials/${materialId}`);
  revalidatePath("/floor/stock");
  revalidatePath("/materials");
  if (machineId) revalidatePath(`/floor/machines/${machineId}`);
}

async function names(machineId?: string, personId?: string) {
  const [machine, person] = await Promise.all([
    machineId ? prisma.machine.findUnique({ where: { id: machineId }, select: { serialNo: true } }) : null,
    personId ? prisma.person.findUnique({ where: { id: personId }, select: { name: true } }) : null,
  ]);
  return { serial: machine?.serialNo ?? "", person: person?.name ?? "" };
}

const unitOf = async (materialId: string) => (await prisma.material.findUnique({ where: { id: materialId }, select: { stockUnit: true } }))?.stockUnit ?? "";

export async function receiveAction(_p: StockResult, f: FormData): Promise<StockResult> {
  const actor = await currentUser();
  const t = await getTranslations("stock.done");
  const materialId = s(f, "materialId");
  const r = await toResult(async () => {
    const mv = await receiveStock(actor, { materialId, qty: s(f, "qty"), unit: s(f, "unit"), supplierId: s(f, "supplierId") || null, reference: s(f, "reference"), note: s(f, "note") });
    return { done: t("receive", { qty: formatQty(mv.qty.toString()), unit: await unitOf(materialId) }) };
  });
  if (r.ok) refresh(materialId);
  return r;
}

export async function issueAction(_p: StockResult, f: FormData): Promise<StockResult> {
  const actor = await currentUser();
  const t = await getTranslations("stock.done");
  const materialId = s(f, "materialId"); const machineId = s(f, "machineId"); const personId = s(f, "personId");
  const r = await toResult(async () => {
    const mv = await issueStock(actor, { materialId, machineId, personId, qty: s(f, "qty"), note: s(f, "note") });
    const n = await names(machineId, personId);
    return { done: t("issue", { qty: formatQty(mv.qty.neg().toString()), unit: await unitOf(materialId), serial: n.serial, person: n.person }) };
  });
  if (r.ok) refresh(materialId, machineId);
  return r;
}

export async function returnAction(_p: StockResult, f: FormData): Promise<StockResult> {
  const actor = await currentUser();
  const t = await getTranslations("stock.done");
  const materialId = s(f, "materialId"); const machineId = s(f, "machineId"); const personId = s(f, "personId");
  const r = await toResult(async () => {
    const mv = await returnStock(actor, { materialId, machineId, personId, qty: s(f, "qty"), note: s(f, "note") });
    const n = await names(machineId, personId);
    return { done: t("return", { qty: formatQty(mv.qty.toString()), unit: await unitOf(materialId), serial: n.serial, person: n.person }) };
  });
  if (r.ok) refresh(materialId, machineId);
  return r;
}

export async function countAction(_p: StockResult, f: FormData): Promise<StockResult> {
  const actor = await currentUser();
  const t = await getTranslations("stock.done");
  const materialId = s(f, "materialId");
  const r = await toResult(async () => {
    const { difference } = await countStock(actor, { materialId, counted: s(f, "counted"), reason: s(f, "reason") });
    const d = new Prisma.Decimal(difference);
    if (d.isZero()) return { done: t("countSame") };
    const diff = `${d.isNeg() ? "−" : "+"}${formatQty(d.abs().toString())}`;
    return { done: t("count", { diff, unit: await unitOf(materialId) }) };
  });
  if (r.ok) refresh(materialId);
  return r;
}

export async function scrapAction(_p: StockResult, f: FormData): Promise<StockResult> {
  const actor = await currentUser();
  const t = await getTranslations("stock.done");
  const materialId = s(f, "materialId");
  const r = await toResult(async () => {
    const mv = await scrapStock(actor, { materialId, qty: s(f, "qty"), reason: s(f, "reason"), personId: s(f, "personId") || null });
    return { done: t("scrap", { qty: formatQty(mv.qty.neg().toString()), unit: await unitOf(materialId) }) };
  });
  if (r.ok) refresh(materialId);
  return r;
}

export async function reverseAction(_p: StockResult, f: FormData): Promise<StockResult> {
  const actor = await currentUser();
  const t = await getTranslations("stock.done");
  const materialId = s(f, "materialId");
  const r = await toResult(async () => {
    const mv = await reverseMovement(actor, { movementId: s(f, "movementId"), reason: s(f, "reason") });
    return { done: t("reverse"), machineId: mv.machineId };
  });
  if (r.ok) refresh(materialId, r.data?.machineId ?? undefined);
  return r.ok ? { ok: true, data: { done: r.data!.done } } : r;
}
