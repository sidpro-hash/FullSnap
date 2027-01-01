import { canvasFits, sliceHeightFor } from "../shared/limits";
import type { CaptureTile } from "../shared/types";

export interface DomStitchResult {
  width: number;
  height: number;
  blobs: Blob[];
}

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not decode a captured tile."));
    image.src = dataUrl;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Could not encode the screenshot."))), type, quality);
  });
}

export async function stitchTilesDom(
  tiles: CaptureTile[],
  pageWidth: number,
  pageHeight: number,
  scale: number,
  mimeType: string,
  quality?: number,
): Promise<DomStitchResult> {
  const images = await Promise.all(tiles.map((tile) => loadImage(tile.dataUrl)));
  // At fractional display scaling the rounded page size can exceed the tiles by a pixel,
  // which would leave a blank line along the edge.
  const edge = (start: number, crop: number, size: number) =>
    Math.round((start + crop) * scale) - Math.round(crop * scale) + size;
  const right = Math.max(...tiles.map((tile, i) => edge(tile.x, tile.cropLeft, images[i].width)));
  const bottom = Math.max(...tiles.map((tile, i) => edge(tile.y, tile.cropTop, images[i].height)));
  const width = Math.max(1, Math.min(right, Math.round(pageWidth * scale)));
  const height = Math.max(1, Math.min(bottom, Math.round(pageHeight * scale)));

  const paint = (ctx: CanvasRenderingContext2D, offsetY: number, sliceH: number) => {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, sliceH);
    tiles.forEach((tile, index) => {
      const image = images[index];
      const destX = Math.round((tile.x + tile.cropLeft) * scale);
      const destY = Math.round((tile.y + tile.cropTop) * scale) - offsetY;
      const cropLeft = Math.round(tile.cropLeft * scale);
      const cropTop = Math.round(tile.cropTop * scale);
      const srcW = image.width - cropLeft;
      const srcH = image.height - cropTop;
      ctx.drawImage(image, cropLeft, cropTop, srcW, srcH, destX, destY, srcW, srcH);
    });
  };

  if (canvasFits(width, height)) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not create a drawing surface for the screenshot.");
    paint(ctx, 0, height);
    return { width, height, blobs: [await canvasToBlob(canvas, mimeType, quality)] };
  }

  const sliceH = sliceHeightFor(width);
  const blobs: Blob[] = [];
  for (let offsetY = 0; offsetY < height; offsetY += sliceH) {
    const currentH = Math.min(sliceH, height - offsetY);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = currentH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not create a drawing surface for a screenshot slice.");
    paint(ctx, offsetY, currentH);
    blobs.push(await canvasToBlob(canvas, mimeType, quality));
  }
  return { width, height, blobs };
}
