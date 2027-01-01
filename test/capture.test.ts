import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Listener = (message: unknown, sender: unknown, respond: (value: unknown) => void) => void;

function element(position: string, extra: Record<string, unknown> = {}) {
  const style = { visibility: "", pointerEvents: "", overflow: "", setProperty() {}, removeProperty() {} };
  return { position, style, contains: () => false, ...extra };
}

async function loadContentScript(elements: Array<ReturnType<typeof element>>, pageHeight: number) {
  let listener: Listener | undefined;
  const root = element("static", { scrollWidth: 1000, scrollHeight: pageHeight, clientWidth: 1000, clientHeight: 800 });
  const page = new EventTarget();
  const sent: unknown[] = [];
  vi.stubGlobal(
    "window",
    Object.assign(page, { innerWidth: 1000, innerHeight: 800, scrollX: 0, scrollY: 0, scrollTo() {} }),
  );
  vi.stubGlobal("document", {
    documentElement: { ...root, appendChild() {} },
    body: root,
    querySelectorAll: () => elements,
    createElement: () => ({}),
    getElementById: () => null,
  });
  vi.stubGlobal("getComputedStyle", (el: { position: string; overflowY?: string }) => ({
    position: el.position,
    overflowY: el.overflowY ?? "visible",
  }));
  vi.stubGlobal("chrome", {
    runtime: {
      onMessage: { addListener: (fn: Listener) => (listener = fn) },
      sendMessage: (message: unknown) => sent.push(message),
    },
  });
  await import("../src/content/capture");
  const press = (key: string) => page.dispatchEvent(Object.assign(new Event("keydown"), { key }));
  return Object.assign((type: string) => listener!({ type }, null, () => {}), { press, sent });
}

beforeEach(() => vi.resetModules());
afterEach(() => vi.unstubAllGlobals());

describe("Esc key", () => {
  it("asks to cancel only while capturing", async () => {
    const send = await loadContentScript([], 5000);
    send.press("Escape");
    expect(send.sent).toEqual([]);
    send("FULLSNAP_PREPARE");
    send.press("a");
    send.press("Escape");
    expect(send.sent).toEqual([{ type: "FULLSNAP_CANCEL" }]);
    send("FULLSNAP_RESTORE");
    send.press("Escape");
    expect(send.sent).toHaveLength(1);
  });
});

describe("page restore", () => {
  it.each([1, 2, 5])("restores fixed elements after hiding them %i times", async (times) => {
    const header = element("fixed");
    header.style.visibility = "visible";
    const send = await loadContentScript([header], 5000);
    send("FULLSNAP_PREPARE");
    for (let i = 0; i < times; i += 1) send("FULLSNAP_HIDE_FIXED");
    expect(header.style.visibility).toBe("hidden");
    send("FULLSNAP_RESTORE");
    expect(header.style.visibility).toBe("visible");
    expect(header.style.pointerEvents).toBe("");
  });

  it("does not hide a fixed wrapper around the scrolling area", async () => {
    const scroller = element("static", {
      overflowY: "auto",
      scrollHeight: 4000,
      clientHeight: 800,
      getBoundingClientRect: () => ({ width: 1000, height: 800 }),
    });
    const wrapper = element("fixed", { contains: (el: unknown) => el === scroller });
    const toolbar = element("fixed");
    const send = await loadContentScript([wrapper, scroller, toolbar], 800);
    send("FULLSNAP_PREPARE");
    send("FULLSNAP_HIDE_FIXED");
    expect(wrapper.style.visibility).toBe("");
    expect(toolbar.style.visibility).toBe("hidden");
  });
});
