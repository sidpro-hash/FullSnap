import type { CropRect, EditorDocument, EditorLayer } from "../shared/types";
import { pixelate, pixelBlockSize } from "./pixelate";

export interface RenderTarget {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
}

function cropOf(doc: EditorDocument, image: HTMLImageElement): CropRect {
  return doc.crop ?? { x: 0, y: 0, w: image.width, h: image.height };
}

function footerHeight(doc: EditorDocument): number {
  return doc.showUrl || doc.showDate ? 36 : 0;
}

export function outputSize(doc: EditorDocument, image: HTMLImageElement): { width: number; height: number } {
  const crop = cropOf(doc, image);
  return {
    width: Math.max(1, Math.round(crop.w + doc.padding * 2)),
    height: Math.max(1, Math.round(crop.h + doc.padding * 2 + footerHeight(doc))),
  };
}

type BoxLayer = Extract<EditorLayer, { type: "redact" | "pixelate" | "blur" }>;

/** Whole pixels only, so no edge pixel is a mix of hidden and original content. */
function wholePixels(layer: BoxLayer): { left: number; top: number; w: number; h: number } {
  const left = Math.floor(layer.x);
  const top = Math.floor(layer.y);
  return {
    left,
    top,
    w: Math.max(1, Math.ceil(layer.x + layer.w) - left),
    h: Math.max(1, Math.ceil(layer.y + layer.h) - top),
  };
}

function applyPixelate(ctx: CanvasRenderingContext2D, image: HTMLImageElement, layer: BoxLayer, crop: CropRect, padding: number): void {
  // Only the part that lies on the screenshot, since there is nothing to hide outside it.
  const box = wholePixels(layer);
  const left = Math.max(0, box.left);
  const top = Math.max(0, box.top);
  const w = Math.min(image.width, box.left + box.w) - left;
  const h = Math.min(image.height, box.top + box.h) - top;
  if (w <= 0 || h <= 0) return;
  const temp = document.createElement("canvas");
  temp.width = w;
  temp.height = h;
  const tctx = temp.getContext("2d", { willReadFrequently: true });
  if (!tctx) return;
  tctx.drawImage(image, left, top, w, h, 0, 0, w, h);
  const pixels = tctx.getImageData(0, 0, w, h);
  pixelate(pixels.data, w, h, pixelBlockSize(w, h));
  tctx.putImageData(pixels, 0, 0);
  ctx.drawImage(temp, Math.floor(left - crop.x + padding), Math.floor(top - crop.y + padding));
}

function applyRedact(ctx: CanvasRenderingContext2D, layer: BoxLayer, crop: CropRect, padding: number): void {
  const x = Math.floor(layer.x - crop.x + padding);
  const y = Math.floor(layer.y - crop.y + padding);
  ctx.fillStyle = "#000000";
  ctx.fillRect(x, y, Math.ceil(layer.x + layer.w - crop.x + padding) - x, Math.ceil(layer.y + layer.h - crop.y + padding) - y);
}

function applyBlur(ctx: CanvasRenderingContext2D, image: HTMLImageElement, layer: Extract<EditorLayer, { type: "blur" }>, crop: CropRect, padding: number): void {
  const { left, top, w, h } = wholePixels(layer);
  const temp = document.createElement("canvas");
  temp.width = w;
  temp.height = h;
  const tctx = temp.getContext("2d");
  if (!tctx) return;
  // Blur fades out where it runs out of pixels. A one-color opaque base keeps the original from
  // showing through there, and sampling past the box keeps the fade outside it where possible.
  tctx.drawImage(image, left, top, w, h, 0, 0, 1, 1);
  const [r, g, b] = tctx.getImageData(0, 0, 1, 1).data;
  tctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
  tctx.fillRect(0, 0, w, h);
  const radius = Math.max(2, layer.radius);
  const margin = Math.ceil(radius * 3);
  tctx.filter = `blur(${radius}px)`;
  tctx.drawImage(
    image,
    left - margin,
    top - margin,
    w + margin * 2,
    h + margin * 2,
    -margin,
    -margin,
    w + margin * 2,
    h + margin * 2,
  );
  ctx.drawImage(temp, Math.floor(left - crop.x + padding), Math.floor(top - crop.y + padding));
}

function drawLayer(ctx: CanvasRenderingContext2D, image: HTMLImageElement, layer: EditorLayer, crop: CropRect, padding: number): void {
  ctx.save();
  if (layer.type === "redact") {
    applyRedact(ctx, layer, crop, padding);
  } else if (layer.type === "pixelate") {
    applyPixelate(ctx, image, layer, crop, padding);
  } else if (layer.type === "rect" || layer.type === "oval" || layer.type === "blur") {
    const x = layer.x - crop.x + padding;
    const y = layer.y - crop.y + padding;
    if (layer.type === "blur") {
      applyBlur(ctx, image, layer, crop, padding);
    } else if (layer.type === "rect") {
      ctx.lineWidth = layer.strokeWidth;
      ctx.strokeStyle = layer.stroke;
      ctx.fillStyle = layer.fill;
      if (layer.fill !== "transparent") ctx.fillRect(x, y, layer.w, layer.h);
      ctx.strokeRect(x, y, layer.w, layer.h);
    } else {
      ctx.beginPath();
      ctx.ellipse(x + layer.w / 2, y + layer.h / 2, Math.abs(layer.w / 2), Math.abs(layer.h / 2), 0, 0, Math.PI * 2);
      ctx.lineWidth = layer.strokeWidth;
      ctx.strokeStyle = layer.stroke;
      ctx.fillStyle = layer.fill;
      if (layer.fill !== "transparent") ctx.fill();
      ctx.stroke();
    }
  } else if (layer.type === "line" || layer.type === "arrow") {
    const x1 = layer.x1 - crop.x + padding;
    const y1 = layer.y1 - crop.y + padding;
    const x2 = layer.x2 - crop.x + padding;
    const y2 = layer.y2 - crop.y + padding;
    ctx.strokeStyle = layer.stroke;
    ctx.fillStyle = layer.stroke;
    ctx.lineWidth = layer.strokeWidth;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    if (layer.type === "arrow") {
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const size = 12 + layer.strokeWidth * 2;
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - size * Math.cos(angle - 0.4), y2 - size * Math.sin(angle - 0.4));
      ctx.lineTo(x2 - size * Math.cos(angle + 0.4), y2 - size * Math.sin(angle + 0.4));
      ctx.closePath();
      ctx.fill();
    }
  } else if (layer.type === "text") {
    ctx.fillStyle = layer.color;
    ctx.font = `${layer.fontSize}px Segoe UI, sans-serif`;
    ctx.textBaseline = "top";
    ctx.fillText(layer.text, layer.x - crop.x + padding, layer.y - crop.y + padding);
  } else if (layer.type === "sticker") {
    ctx.font = `${layer.size}px Segoe UI Emoji, Apple Color Emoji, sans-serif`;
    ctx.textBaseline = "top";
    ctx.fillText(layer.emoji, layer.x - crop.x + padding, layer.y - crop.y + padding);
  }
  ctx.restore();
}

export function renderDocument(
  target: RenderTarget,
  image: HTMLImageElement,
  doc: EditorDocument,
  meta: { url: string; capturedAt: number },
  draft?: EditorLayer | null,
  cropDraft?: CropRect | null,
): void {
  const crop = cropOf(doc, image);
  const size = outputSize(doc, image);
  target.canvas.width = size.width;
  target.canvas.height = size.height;
  const { ctx } = target;
  ctx.fillStyle = doc.paddingColor;
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.drawImage(image, crop.x, crop.y, crop.w, crop.h, doc.padding, doc.padding, crop.w, crop.h);

  for (const layer of doc.layers) {
    drawLayer(ctx, image, layer, crop, doc.padding);
  }
  if (draft) drawLayer(ctx, image, draft, crop, doc.padding);

  if (doc.borderWidth > 0) {
    ctx.strokeStyle = doc.borderColor;
    ctx.lineWidth = doc.borderWidth;
    ctx.strokeRect(doc.borderWidth / 2, doc.borderWidth / 2, size.width - doc.borderWidth, size.height - doc.borderWidth);
  }

  const footer = footerHeight(doc);
  if (footer) {
    const y = size.height - footer;
    ctx.fillStyle = "#102422";
    ctx.fillRect(0, y, size.width, footer);
    ctx.fillStyle = "#ecfdf5";
    ctx.font = "14px Segoe UI, sans-serif";
    ctx.textBaseline = "middle";
    const date = new Date(meta.capturedAt);
    const dateText = doc.dateFormat === "date" ? date.toLocaleDateString() : date.toLocaleString();
    const text = [doc.showUrl ? meta.url : "", doc.showDate ? dateText : ""].filter(Boolean).join("   ");
    ctx.fillText(text, 12, y + footer / 2, size.width - 24);
  }

  if (cropDraft) {
    ctx.save();
    ctx.strokeStyle = "#0f766e";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(
      cropDraft.x - crop.x + doc.padding,
      cropDraft.y - crop.y + doc.padding,
      cropDraft.w,
      cropDraft.h,
    );
    ctx.restore();
  }
}

export function hitTest(layer: EditorLayer, x: number, y: number): boolean {
  if ("w" in layer) {
    return x >= layer.x && y >= layer.y && x <= layer.x + layer.w && y <= layer.y + layer.h;
  }
  if (layer.type === "text") {
    return x >= layer.x && y >= layer.y && x <= layer.x + layer.text.length * layer.fontSize * 0.6 && y <= layer.y + layer.fontSize;
  }
  if (layer.type === "sticker") {
    return x >= layer.x && y >= layer.y && x <= layer.x + layer.size && y <= layer.y + layer.size;
  }
  const minX = Math.min(layer.x1, layer.x2) - 6;
  const maxX = Math.max(layer.x1, layer.x2) + 6;
  const minY = Math.min(layer.y1, layer.y2) - 6;
  const maxY = Math.max(layer.y1, layer.y2) + 6;
  return x >= minX && x <= maxX && y >= minY && y <= maxY;
}

export function moveLayer(layer: EditorLayer, dx: number, dy: number): EditorLayer {
  if (layer.type === "line" || layer.type === "arrow") {
    return { ...layer, x1: layer.x1 + dx, y1: layer.y1 + dy, x2: layer.x2 + dx, y2: layer.y2 + dy };
  }
  return { ...layer, x: layer.x + dx, y: layer.y + dy };
}
