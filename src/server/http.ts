import { ZodError } from "zod";
import { AppError } from "@/server/errors";

/** Maps known errors to JSON responses for route handlers. */
export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof AppError) return Response.json({ error: e.code, message: e.message }, { status: e.status });
    if (e instanceof ZodError) return Response.json({ error: "validation", issues: e.issues }, { status: 400 });
    console.error(e);
    return Response.json({ error: "error" }, { status: 500 });
  }
}
