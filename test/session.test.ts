import { describe, expect, it } from "vitest";
import { CaptureCancelled, CaptureSession, DOUBLE_CLICK_MS } from "../src/background/session";

describe("clicks during a capture", () => {
  it("ignores a double-click", () => {
    const session = new CaptureSession(5000);
    session.click(5000 + DOUBLE_CLICK_MS - 1);
    expect(() => session.throwIfCancelled()).not.toThrow();
  });

  it("cancels on a later click", () => {
    const session = new CaptureSession(5000);
    session.click(5000 + DOUBLE_CLICK_MS);
    expect(() => session.throwIfCancelled()).toThrow(CaptureCancelled);
  });
});

describe("progress", () => {
  it("counts up and stops at 99", () => {
    const session = new CaptureSession(0);
    expect(session.progress(800, 3200)).toBe(25);
    expect(session.progress(3200, 3200)).toBe(99);
  });

  it("does not go backwards when the page grows", () => {
    const session = new CaptureSession(0);
    expect(session.progress(1600, 2000)).toBe(80);
    expect(session.progress(2000, 5000)).toBe(80);
    expect(session.progress(4500, 5000)).toBe(90);
  });
});
