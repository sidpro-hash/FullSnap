import { describe, expect, it } from "vitest";
import { captureFilename, DEFAULT_FILENAME_TEMPLATE, safeName } from "../src/shared/filename";

const info = {
  url: "https://www.example.com/news/today",
  title: 'Q&A: "50% off" / today?',
  capturedAt: new Date(2026, 11, 29, 21, 8, 5).getTime(),
};

describe("file names", () => {
  it("keeps the 1.0 names by default", () => {
    expect(captureFilename(info, DEFAULT_FILENAME_TEMPLATE, "png")).toBe("example.com-news-today-20261229-210805.png");
  });

  it("leaves no gap when the page has no path", () => {
    expect(captureFilename({ ...info, url: "https://example.com/" }, DEFAULT_FILENAME_TEMPLATE, "pdf")).toBe(
      "example.com-20261229-210805.pdf",
    );
  });

  it("fills in custom templates and removes illegal characters", () => {
    expect(captureFilename(info, "{date} {title}", "jpg")).toBe("20261229 Q&A- -50% off- - today.jpg");
  });

  it("numbers the parts of a split capture", () => {
    expect(captureFilename(info, "{site}", "png", 2, 3)).toBe("example.com-part2of3.png");
  });

  it("cannot leave the download folder", () => {
    expect(captureFilename(info, "../../evil", "png")).toBe("evil.png");
  });

  it("always returns a usable name", () => {
    expect(safeName("...")).toBe("capture");
    expect(safeName("con")).toBe("_con");
    expect(captureFilename(info, "   ", "png")).toBe("example.com-news-today-20261229-210805.png");
    expect(safeName("\u{1F600}".repeat(400))).toBe("\u{1F600}".repeat(150));
  });
});