import { PDFDocument, StandardFonts, type PDFFont } from "pdf-lib";
import { beforeAll, describe, expect, it } from "vitest";
import { clipboardScale } from "../src/export/image";
import { stampText } from "../src/export/pdf";

describe("PDF URL and date stamp", () => {
  let font: PDFFont;
  const when = new Date(2026, 11, 29, 21, 8, 5);
  const canEncode = (text: string) => {
    try {
      font.encodeText(text);
      return true;
    } catch {
      return false;
    }
  };

  beforeAll(async () => {
    font = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
  });

  it.each(["en-US", "en-IN", "hi-IN", "de-DE", "ja-JP", "ko-KR", "zh-TW", "ar-EG"])("can be written for %s", (locale) => {
    expect(canEncode(stampText("https://example.com/", when, canEncode, locale))).toBe(true);
  });

  it("falls back to a numeric date", () => {
    expect(stampText(undefined, when, canEncode, "ko-KR")).toBe("2026-12-29 21:08:05");
  });

  it("keeps the date when the URL is very long", () => {
    const text = stampText(`https://example.com/${"a".repeat(400)}`, when, canEncode, "ko-KR");
    expect(text.endsWith("2026-12-29 21:08:05")).toBe(true);
  });

  it("replaces URL characters the font cannot write", () => {
    expect(canEncode(stampText("https://example.com/\uC624", when, canEncode, "en-US"))).toBe(true);
  });
});

describe("clipboard size", () => {
  it("keeps normal captures at full size", () => {
    expect(clipboardScale(1920, 5000, 25_000_000)).toBe(1);
  });

  it("shrinks very tall captures to fit one image", () => {
    const scale = clipboardScale(1920, 40_000, 25_000_000);
    expect(40_000 * scale).toBeLessThanOrEqual(16_384);
    expect(1920 * scale * 40_000 * scale).toBeLessThanOrEqual(25_000_000);
  });
});
