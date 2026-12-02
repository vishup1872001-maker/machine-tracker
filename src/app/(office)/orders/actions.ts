"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { currentUser } from "@/server/auth/current";
import { createOrder, updateMachineTargetDate, updateOrder, setOrderCancelled } from "@/server/orders/orders.service";
import { toResult, type ActionResult } from "@/server/action-result";

export async function createOrderAction(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const actor = await currentUser();
  const modelIds = f.getAll("modelId").map(String);
  const qtys = f.getAll("qty").map(String);
  const lines = modelIds.map((modelId, i) => ({ modelId, qty: qtys[i] as unknown as number })).filter((l) => l.modelId);
  const r = await toResult(() =>
    createOrder(actor, {
      customerId: String(f.get("customerId") ?? ""),
      orderDate: String(f.get("orderDate") ?? ""),
      promisedDeliveryDate: String(f.get("promisedDeliveryDate") ?? ""),
      orderValue: String(f.get("orderValue") ?? "").replace(/,/g, ""),
      advanceReceived: String(f.get("advanceReceived") || "0").replace(/,/g, ""),
      notes: String(f.get("notes") ?? ""),
      lines,
    }),
  );
  if (!r.ok) return r;
  revalidatePath("/orders");
  redirect(`/orders/${r.data!.id}`);
}

export async function updateTargetDateAction(f: FormData): Promise<void> {
  await updateMachineTargetDate(await currentUser(), String(f.get("machineId")), String(f.get("date")));
  revalidatePath(`/orders/${String(f.get("orderId"))}`);
}

export async function updateOrderAction(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const actor = await currentUser();
  const id = String(f.get("id"));
  const r = await toResult(() =>
    updateOrder(actor, id, {
      customerId: String(f.get("customerId") ?? ""),
      orderDate: String(f.get("orderDate") ?? ""),
      promisedDeliveryDate: String(f.get("promisedDeliveryDate") ?? ""),
      orderValue: String(f.get("orderValue") ?? "").replace(/,/g, ""),
      advanceReceived: String(f.get("advanceReceived") || "0").replace(/,/g, ""),
      notes: String(f.get("notes") ?? ""),
    }),
  );
  if (!r.ok) return r;
  revalidatePath(`/orders/${id}`);
  redirect(`/orders/${id}`);
}

export async function setCancelledAction(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const actor = await currentUser();
  const id = String(f.get("id"));
  const r = await toResult(() => setOrderCancelled(actor, id, f.get("cancelled") === "true", String(f.get("reason") ?? "")));
  if (!r.ok) return r;
  revalidatePath(`/orders/${id}`);
  redirect(`/orders/${id}`);
}
