"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { resizeImage } from "./resizeImage";

const MAX = 10 * 1024 * 1024;

export function PhotoUpload({ ownerType, ownerId, big }: { ownerType: "ORDER" | "MACHINE"; ownerId: string; big?: boolean }) {
  const t = useTranslations("attachments");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (!picked) return;
    setError(null);
    setBusy(true);
    try {
      const file = await resizeImage(picked).catch(() => picked);
      if (file.size > MAX) { setError("file_too_large"); return; }
      const body = new FormData();
      body.set("ownerType", ownerType);
      body.set("ownerId", ownerId);
      body.set("file", file);
      const res = await fetch("/api/attachments", { method: "POST", body });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setError(["file_too_large", "file_type", "forbidden"].includes(j.error) ? j.error : "network");
        return;
      }
      router.refresh();
    } catch {
      setError("network");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <input ref={input} type="file" accept="image/*,application/pdf" className="hidden" onChange={onPick} data-testid="file-input" />
      <button type="button" className={big ? "btn w-full min-h-14 text-lg" : "btn"} disabled={busy} onClick={() => input.current?.click()}>
        📷 {busy ? t("uploading") : t("add")}
      </button>
      {error && <p role="alert" className="mt-1 text-sm text-red-700">{t(`errors.${error}`)}</p>}
    </div>
  );
}
