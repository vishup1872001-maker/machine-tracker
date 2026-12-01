"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

export function Scanner() {
  const t = useTranslations("floor");
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let stop: (() => void) | undefined;
    let done = false;
    (async () => {
      try {
        const { BrowserQRCodeReader } = await import("@zxing/browser");
        const reader = new BrowserQRCodeReader();
        const controls = await reader.decodeFromConstraints({ video: { facingMode: "environment" } }, video.current!, (result) => {
          if (!result || done) return;
          const text = result.getText();
          const match = /\/m\/([^/?#]+)/.exec(text);
          done = true;
          controls.stop();
          router.push(match ? `/m/${match[1]}` : `/m/${encodeURIComponent(text.trim())}`);
        });
        stop = () => controls.stop();
      } catch {
        setError(true);
      }
    })();
    return () => stop?.();
  }, [router]);

  return (
    <div>
      {error ? <p role="alert" className="rounded bg-amber-50 p-3 text-amber-800">{t("cameraError")}</p>
        : <video ref={video} className="aspect-square w-full rounded-lg bg-black object-cover" muted playsInline />}
    </div>
  );
}
