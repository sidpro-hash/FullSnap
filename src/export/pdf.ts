import { PDFDocument, rgb, StandardFonts, type PDFImage } from "pdf-lib";
import type { PdfPaper } from "../shared/types";

const PAPER_POINTS: Record<Exclude<PdfPaper, "full">, { w: number; h: number }> = {
  "letter-portrait": { w: 612, h: 792 },
  "letter-landscape": { w: 792, h: 612 },
  "legal-portrait": { w: 612, h: 1008 },
  "legal-landscape": { w: 1008, h: 612 },
  "a4-portrait": { w: 595.28, h: 841.89 },
  "a4-landscape": { w: 841.89, h: 595.28 },
};

/** Flat pages compress better as PNG and photos as JPEG, so this only gives up quality for a real saving. */
export function preferJpeg(pngSize: number, jpegSize: number): boolean {
  return jpegSize < pngSize * 0.8;
}

async function embedCanvas(pdf: PDFDocument, canvas: HTMLCanvasElement, jpegQuality?: number): Promise<PDFImage> {
  const png = await canvasToBlob(canvas, "image/png");
  if (jpegQuality !== undefined) {
    const jpeg = await canvasToBlob(canvas, "image/jpeg", jpegQuality);
    if (preferJpeg(png.size, jpeg.size)) return pdf.embedJpg(await jpeg.arrayBuffer());
  }
  return pdf.embedPng(await png.arrayBuffer());
}

async function loadImageCanvas(blob: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not read the screenshot for PDF export.");
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return canvas;
}

function rowScore(data: Uint8ClampedArray, width: number, y: number): number {
  let sum = 0;
  let sumSq = 0;
  const row = y * width * 4;
  for (let x = 0; x < width; x += 1) {
    const i = row + x * 4;
    const value = data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
    sum += value;
    sumSq += value * value;
  }
  const mean = sum / width;
  return sumSq / width - mean * mean;
}

function findSmartSplit(canvas: HTMLCanvasElement, idealY: number, minY: number, maxY: number): number {
  const ctx = canvas.getContext("2d");
  if (!ctx) return idealY;
  const start = Math.max(minY, idealY - 80);
  const end = Math.min(maxY, idealY + 8);
  if (end <= start) return idealY;
  const image = ctx.getImageData(0, start, canvas.width, end - start);
  let bestY = idealY;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let y = 0; y < image.height; y += 1) {
    const score = rowScore(image.data, canvas.width, y);
    const absoluteY = start + y;
    const distancePenalty = Math.abs(absoluteY - idealY) * 0.15;
    if (score + distancePenalty < bestScore) {
      bestScore = score + distancePenalty;
      bestY = absoluteY;
    }
  }
  return bestY;
}

/** The built-in PDF font covers only Western characters, so other locales get a numeric date. */
export function stampText(
  url: string | undefined,
  capturedAt: Date,
  canEncode: (text: string) => boolean,
  locale?: string,
): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const local = capturedAt.toLocaleString(locale);
  const date = canEncode(local)
    ? local
    : `${capturedAt.getFullYear()}-${pad(capturedAt.getMonth() + 1)}-${pad(capturedAt.getDate())} ` +
      `${pad(capturedAt.getHours())}:${pad(capturedAt.getMinutes())}:${pad(capturedAt.getSeconds())}`;
  const safeUrl = [...(url ?? "")].map((char) => (canEncode(char) ? char : "?")).join("");
  return [safeUrl.slice(0, 110), date].filter(Boolean).join("  ·  ");
}

export interface PdfExportOptions {
  paper: PdfPaper;
  smartSplit: boolean;
  url?: string;
  capturedAt?: number;
  addUrlDate?: boolean;
  /** When set, pages are stored as JPEG at this quality wherever that is clearly smaller. */
  jpegQuality?: number;
}

export async function exportPdf(blobs: Blob[], options: PdfExportOptions): Promise<Blob> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const canvases = await Promise.all(blobs.map(loadImageCanvas));
  const stamped = stampText(options.url, new Date(options.capturedAt ?? Date.now()), (text) => {
    try {
      font.encodeText(text);
      return true;
    } catch {
      return false;
    }
  });

  const stamp = (pageWidth: number, pageHeight: number, pageIndex: number) => {
    if (!options.addUrlDate) return;
    const page = pdf.getPage(pageIndex);
    page.drawText(stamped, {
      x: 24,
      y: 16,
      size: 8,
      font,
      color: rgb(0.25, 0.3, 0.35),
      maxWidth: pageWidth - 48,
    });
    void pageHeight;
  };

  if (options.paper === "full") {
    for (const canvas of canvases) {
      const embedded = await embedCanvas(pdf, canvas, options.jpegQuality);
      const page = pdf.addPage([canvas.width, canvas.height + (options.addUrlDate ? 28 : 0)]);
      page.drawImage(embedded, {
        x: 0,
        y: options.addUrlDate ? 28 : 0,
        width: canvas.width,
        height: canvas.height,
      });
      stamp(canvas.width, canvas.height, pdf.getPageCount() - 1);
    }
    const fullBytes = await pdf.save();
    const fullCopy = new Uint8Array(fullBytes.byteLength);
    fullCopy.set(fullBytes);
    return new Blob([fullCopy], { type: "application/pdf" });
  }

  const paper = PAPER_POINTS[options.paper];
  const margin = 24;
  const footer = options.addUrlDate ? 18 : 0;
  const contentW = paper.w - margin * 2;
  const contentH = paper.h - margin * 2 - footer;

  for (const canvas of canvases) {
    const scale = contentW / canvas.width;
    const pagePixelH = Math.max(1, Math.floor(contentH / scale));
    let y = 0;
    while (y < canvas.height) {
      let next = Math.min(canvas.height, y + pagePixelH);
      if (options.smartSplit && next < canvas.height) {
        next = findSmartSplit(canvas, next, y + Math.floor(pagePixelH * 0.7), next);
        if (next <= y) next = Math.min(canvas.height, y + pagePixelH);
      }
      const sliceH = next - y;
      const slice = document.createElement("canvas");
      slice.width = canvas.width;
      slice.height = sliceH;
      const sliceCtx = slice.getContext("2d");
      if (!sliceCtx) throw new Error("Could not slice the screenshot for PDF export.");
      sliceCtx.drawImage(canvas, 0, y, canvas.width, sliceH, 0, 0, canvas.width, sliceH);
      const embedded = await embedCanvas(pdf, slice, options.jpegQuality);
      const page = pdf.addPage([paper.w, paper.h]);
      const drawH = sliceH * scale;
      page.drawImage(embedded, {
        x: margin,
        y: paper.h - margin - drawH,
        width: contentW,
        height: drawH,
      });
      stamp(paper.w, paper.h, pdf.getPageCount() - 1);
      y = next;
    }
  }

  const bytes = await pdf.save();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy], { type: "application/pdf" });
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((result) => (result ? resolve(result) : reject(new Error("Canvas export failed."))), type, quality);
  });
}
