import { GOOGLE_DOCS_PIXEL_LIMIT, MAX_CANVAS_PIXELS, MAX_CANVAS_SIDE } from "../shared/limits";
import type { ImageFormat } from "../shared/types";

export function mimeFor(format: ImageFormat): string {
  return format === "jpeg" ? "image/jpeg" : "image/png";
}

export function extensionFor(format: ImageFormat): "png" | "jpg" {
  return format === "jpeg" ? "jpg" : "png";
}

export async function blobToBitmap(blob: Blob): Promise<ImageBitmap> {
  return createImageBitmap(blob);
}

export async function convertBlob(blob: Blob, format: ImageFormat, quality: number): Promise<Blob> {
  if ((format === "png" && blob.type === "image/png") || (format === "jpeg" && blob.type === "image/jpeg")) {
    return blob;
  }
  const bitmap = await blobToBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not convert the screenshot.");
  if (format === "jpeg") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const mime = mimeFor(format);
  const converted = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => (result ? resolve(result) : reject(new Error("Image conversion failed."))), mime, quality);
  });
  return converted;
}

export function clipboardScale(width: number, height: number, maxPixels: number): number {
  return Math.min(1, MAX_CANVAS_SIDE / width, MAX_CANVAS_SIDE / height, Math.sqrt(maxPixels / (width * height)));
}

/** Joins all parts of a capture into one image, scaled down only when it would be too large. */
export async function clipboardImage(parts: Blob[], fitGoogleDocs: boolean): Promise<{ blob: Blob; scale: number }> {
  const bitmaps = await Promise.all(parts.map(blobToBitmap));
  try {
    const width = Math.max(...bitmaps.map((bitmap) => bitmap.width));
    const height = bitmaps.reduce((sum, bitmap) => sum + bitmap.height, 0);
    const scale = clipboardScale(width, height, fitGoogleDocs ? GOOGLE_DOCS_PIXEL_LIMIT : MAX_CANVAS_PIXELS);
    if (parts.length === 1 && scale === 1) return { blob: parts[0], scale };

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(width * scale));
    canvas.height = Math.max(1, Math.floor(height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not prepare the screenshot for the clipboard.");
    let offset = 0;
    for (const bitmap of bitmaps) {
      const top = Math.round(offset * scale);
      offset += bitmap.height;
      ctx.drawImage(bitmap, 0, top, Math.round(bitmap.width * scale), Math.round(offset * scale) - top);
    }
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => (result ? resolve(result) : reject(new Error("Clipboard resize failed."))), "image/png");
    });
    return { blob, scale };
  } finally {
    bitmaps.forEach((bitmap) => bitmap.close());
  }
}

export async function copyBlobToClipboard(blob: Blob): Promise<void> {
  const png = blob.type === "image/png" ? blob : await convertBlob(blob, "png", 1);
  await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
}
