import QRCode from "qrcode";

/** What a machine's QR sticker encodes: a link straight to that machine in the app. */
export function machineQrPayload(serialNo: string): string {
  const base = (process.env.APP_BASE_URL ?? "").replace(/\/+$/, "");
  return `${base}/m/${encodeURIComponent(serialNo)}`;
}

export function qrSvg(text: string): Promise<string> {
  return QRCode.toString(text, { type: "svg", errorCorrectionLevel: "M", margin: 1 });
}

/** What a bin's QR sticker encodes: a link straight to that material. */
export function binQrPayload(partNo: string): string {
  const base = (process.env.APP_BASE_URL ?? "").replace(/\/+$/, "");
  return `${base}/b/${encodeURIComponent(partNo)}`;
}
