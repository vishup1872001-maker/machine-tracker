import { ZodError } from "zod";
import { AppError } from "@/server/errors";

export type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; code: string; message?: string; fields?: Record<string, string> };

/** Runs a service call from a server action and turns known errors into a result the form can show. */
export async function toResult<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    if (e instanceof AppError) return { ok: false, code: e.code, message: e.message };
    if (e instanceof ZodError) {
      const fields: Record<string, string> = {};
      for (const issue of e.issues) fields[issue.path.join(".")] = issue.message;
      return { ok: false, code: "validation", fields };
    }
    console.error(e);
    return { ok: false, code: "error" };
  }
}
