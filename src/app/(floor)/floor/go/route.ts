import { redirect } from "next/navigation";

/** Manual serial entry from the scan page: reuses the QR target route. */
export async function GET(req: Request) {
  const serial = new URL(req.url).searchParams.get("serial")?.trim() ?? "";
  redirect(serial ? `/m/${encodeURIComponent(serial)}` : "/floor/scan");
}
