import { describe, expect, it } from "vitest";
import { selectionRect } from "../src/content/select";

describe("area selection", () => {
  it("works in any drag direction", () => {
    const expected = { x: 100, y: 50, width: 200, height: 150 };
    expect(selectionRect({ x: 100, y: 50 }, { x: 300, y: 200 }, 1000, 800)).toEqual(expected);
    expect(selectionRect({ x: 300, y: 200 }, { x: 100, y: 50 }, 1000, 800)).toEqual(expected);
  });

  it("stays inside the visible page", () => {
    expect(selectionRect({ x: 900, y: 700 }, { x: 1300, y: 900 }, 1000, 800)).toEqual({ x: 900, y: 700, width: 100, height: 100 });
    expect(selectionRect({ x: 50, y: 50 }, { x: -20, y: -20 }, 1000, 800)).toEqual({ x: 0, y: 0, width: 50, height: 50 });
  });

  it("ignores a click without a drag", () => {
    expect(selectionRect({ x: 100, y: 50 }, { x: 103, y: 52 }, 1000, 800)).toBeNull();
  });
});