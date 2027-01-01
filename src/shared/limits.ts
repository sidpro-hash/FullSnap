export const MAX_CANVAS_SIDE = 16384;
export const MAX_CANVAS_PIXELS = 120_000_000;
export const CAPTURE_OVERLAP = 80;
/**
 * How much of that overlap to drop from the later tile. Slightly less than all of it, so each tile
 * repaints the last rows of the one before, which can be partly blank at fractional display scaling.
 */
export const CAPTURE_CROP = CAPTURE_OVERLAP - 4;
export const CAPTURE_DELAY_MS = 550;
export const GOOGLE_DOCS_PIXEL_LIMIT = 25_000_000;
/** How tall, in CSS pixels, a page may grow while it is being captured. */
export const MAX_GROWN_HEIGHT = 50_000;

export function canvasFits(width: number, height: number): boolean {
  return width <= MAX_CANVAS_SIDE && height <= MAX_CANVAS_SIDE && width * height <= MAX_CANVAS_PIXELS;
}

export function sliceHeightFor(width: number): number {
  const bySide = MAX_CANVAS_SIDE;
  const byPixels = Math.max(1, Math.floor(MAX_CANVAS_PIXELS / Math.max(1, width)));
  return Math.max(1, Math.min(bySide, byPixels));
}
