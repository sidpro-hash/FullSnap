import { canvasFits, sliceHeightFor } from "../shared/limits";
import type { CaptureTile } from "../shared/types";

export interface StitchResult {
  width: number;
  height: number;
  blobs: Blob[];
}

async function dataUrlToBitmap(dataUrl: string): Promise<ImageBitmap> {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  return createImageBitmap(blob);
}

function canvasToBlob(canvas: OffscreenCanvas, type: string, quality?: number): Promise<Blob> {
  return canvas.convertToBlob({ type, quality });
}

export async function stitchTiles(
  tiles: CaptureTile[],
  pageWidth: number,
  pageHeight: number,
  scale: number,
  mimeType: string,
  quality?: number,
): Promise<StitchResult> {
  const width = Math.max(1, Math.round(pageWidth * scale));
  const height = Math.max(1, Math.round(pageHeight * scale));
  const bitmaps = await Promise.all(tiles.map((tile) => dataUrlToBitmap(tile.dataUrl)));

  const drawOnto = (ctx: OffscreenCanvasRenderingContext2D, offsetY: number, sliceH: number) => {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, sliceH);
    tiles.forEach((tile, index) => {
      const bitmap = bitmaps[index];
      const destX = Math.round((tile.x + tile.cropLeft) * scale);
      const destY = Math.round((tile.y + tile.cropTop) * scale) - offsetY;
      const cropLeft = Math.round(tile.cropLeft * scale);
      const cropTop = Math.round(tile.cropTop * scale);
      const srcW = bitmap.width - cropLeft;
      const srcH = bitmap.height - cropTop;
      ctx.drawImage(bitmap, cropLeft, cropTop, srcW, srcH, destX, destY, srcW, srcH);
    });
  };

  try {
    if (canvasFits(width, height)) {
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Could not create a drawing surface for the screenshot.");
      drawOnto(ctx, 0, height);
      const blob = await canvasToBlob(canvas, mimeType, quality);
      return { width, height, blobs: [blob] };
    }

    const sliceH = sliceHeightFor(width);
    const blobs: Blob[] = [];
    for (let offsetY = 0; offsetY < height; offsetY += sliceH) {
      const currentH = Math.min(sliceH, height - offsetY);
      const canvas = new OffscreenCanvas(width, currentH);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Could not create a drawing surface for a screenshot slice.");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, currentH);
      tiles.forEach((tile, index) => {
        const bitmap = bitmaps[index];
        const destX = Math.round((tile.x + tile.cropLeft) * scale);
        const destY = Math.round((tile.y + tile.cropTop) * scale) - offsetY;
        const cropLeft = Math.round(tile.cropLeft * scale);
        const cropTop = Math.round(tile.cropTop * scale);
        const srcW = bitmap.width - cropLeft;
        const srcH = bitmap.height - cropTop;
        ctx.drawImage(bitmap, cropLeft, cropTop, srcW, srcH, destX, destY, srcW, srcH);
      });
      blobs.push(await canvasToBlob(canvas, mimeType, quality));
    }
    return { width, height, blobs };
  } finally {
    bitmaps.forEach((bitmap) => bitmap.close());
  }
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:${blob.type};base64,${btoa(binary)}`;
}
