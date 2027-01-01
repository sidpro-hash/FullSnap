/**
 * Next scroll position along one axis, or null once the end is covered.
 * Advancing from the last captured position keeps tiles overlapping even if the page grew.
 */
export function nextStop(pos: number, total: number, viewport: number, overlap: number): number | null {
  if (pos + viewport >= total) return null;
  const step = Math.max(1, viewport - overlap);
  return Math.min(pos + step, total - viewport);
}

export function axisStops(total: number, viewport: number, overlap: number): number[] {
  const stops: number[] = [];
  for (let pos: number | null = 0; pos !== null; pos = nextStop(pos, total, viewport, overlap)) {
    stops.push(pos);
  }
  return stops;
}

/** Follows page growth up to a limit. Pages that start out taller than the limit are captured in full. */
export function grownHeight(
  initial: number,
  latest: number,
  limit: number,
): { height: number; truncated: boolean } {
  const max = Math.max(initial, limit);
  return { height: Math.min(latest, max), truncated: latest > max };
}
