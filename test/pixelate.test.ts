import { describe, expect, it } from "vitest";
import { pixelate, pixelBlockSize } from "../src/editor/pixelate";
import { preferJpeg } from "../src/export/pdf";

describe("pixelate", () => {
  it("gives every block one average color", () => {
    const width = 5;
    const height = 3;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i += 1) data.set([(i % width) % 2 ? 200 : 100, 0, 0, 128], i * 4);
    pixelate(data, width, height, 2);
    const red = (x: number, y: number) => data[(y * width + x) * 4];
    expect([red(0, 0), red(1, 0), red(0, 1), red(1, 1)]).toEqual([150, 150, 150, 150]);
    // The last column is a block of its own.
    expect(red(4, 2)).toBe(100);
    expect(data.filter((_, i) => i % 4 === 3).every((alpha) => alpha === 255)).toBe(true);
  });

  it("never uses small blocks", () => {
    expect(pixelBlockSize(300, 20)).toBe(16);
    expect(pixelBlockSize(600, 300)).toBe(50);
  });
});

describe("PDF image choice", () => {
  it("uses JPEG only for a clear saving", () => {
    expect(preferJpeg(1000, 300)).toBe(true);
    expect(preferJpeg(1000, 900)).toBe(false);
    expect(preferJpeg(43, 74)).toBe(false);
  });
});