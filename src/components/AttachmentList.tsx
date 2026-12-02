import { getTranslations } from "next-intl/server";
import { formatTimestamp } from "@/lib/format";

type A = { id: string; originalName: string; mimeType: string; at: Date; uploader: { name: string } };

export async function AttachmentList({ items }: { items: A[] }) {
  const t = await getTranslations("attachments");
  if (items.length === 0) return <p className="text-sm text-slate-500">{t("none")}</p>;
  return (
    <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6">
      {items.map((a) => (
        <li key={a.id}>
          <a href={`/api/attachments/${a.id}`} target="_blank" rel="noreferrer" className="block rounded border border-slate-200 bg-white p-1 text-xs hover:border-blue-500">
            {a.mimeType.startsWith("image/")
              ? // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/attachments/${a.id}`} alt={a.originalName} loading="lazy" className="h-24 w-full rounded object-cover" />
              : <div className="flex h-24 items-center justify-center text-2xl">📄</div>}
            <div className="truncate">{a.originalName}</div>
            <div className="text-slate-500">{formatTimestamp(a.at, process.env.FACTORY_TZ ?? "UTC")} · {a.uploader.name}</div>
          </a>
        </li>
      ))}
    </ul>
  );
}
