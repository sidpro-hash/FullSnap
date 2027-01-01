import { describe, expect, it } from "vitest";
import { axisStops, grownHeight, nextStop } from "../src/shared/stops";

const VIEWPORT = 800;
const OVERLAP = 80;

/** Walks a page like the capture loop does and returns the uncovered ranges. */
function gaps(heights: (row: number) => number): Array<[number, number]> {
  const found: Array<[number, number]> = [];
  let covered = 0;
  let row = 0;
  let total = heights(0);
  for (let pos: number | null = 0; pos !== null; row += 1) {
    const top = pos === 0 ? 0 : pos + OVERLAP;
    if (top > covered) found.push([covered, top]);
    covered = pos + VIEWPORT;
    total = Math.max(total, heights(row));
    pos = nextStop(pos, total, VIEWPORT, OVERLAP);
  }
  if (covered < total) found.push([covered, total]);
  return found;
}

describe("row positions", () => {
  it("uses one stop when the page fits the viewport", () => {
    expect(axisStops(800, VIEWPORT, OVERLAP)).toEqual([0]);
    expect(axisStops(500, VIEWPORT, OVERLAP)).toEqual([0]);
  });

  it("ends exactly at the bottom of the page", () => {
    expect(axisStops(2000, VIEWPORT, OVERLAP)).toEqual([0, 720, 1200]);
  });

  it("leaves no gaps on fixed-height pages", () => {
    for (let height = 700; height < 6000; height += 37) {
      expect(gaps(() => height)).toEqual([]);
    }
  });

  it("leaves no gap when the page grows after its last row", () => {
    expect(gaps((row) => (row < 2 ? 2000 : 5000))).toEqual([]);
  });

  it("leaves no gaps whenever the growth happens", () => {
    for (let growAt = 0; growAt < 6; growAt += 1) {
      for (let height = 900; height < 4000; height += 53) {
        expect(gaps((row) => (row < growAt ? height : height + 1700))).toEqual([]);
      }
    }
  });
});

describe("height limit", () => {
  it("follows growth below the limit", () => {
    expect(grownHeight(2000, 5000, 50_000)).toEqual({ height: 5000, truncated: false });
  });

  it("stops at the limit", () => {
    expect(grownHeight(2000, 90_000, 50_000)).toEqual({ height: 50_000, truncated: true });
  });

  it("captures pages that start out taller than the limit in full", () => {
    expect(grownHeight(80_000, 80_000, 50_000)).toEqual({ height: 80_000, truncated: false });
  });
});
