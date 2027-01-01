import { cancelSelection, selectArea } from "./select";

type CaptureMessage =
  | { type: "FULLSNAP_PING" }
  | { type: "FULLSNAP_METRICS" }
  | { type: "FULLSNAP_PREPARE" }
  | { type: "FULLSNAP_SCROLL"; x: number; y: number }
  | { type: "FULLSNAP_HIDE_FIXED" }
  | { type: "FULLSNAP_RESTORE" }
  | { type: "FULLSNAP_VIEW" }
  | { type: "FULLSNAP_SELECT" }
  | { type: "FULLSNAP_WATCH_ESC"; on: boolean };

interface SavedState {
  scrollX: number;
  scrollY: number;
  htmlOverflow: string;
  bodyOverflow: string;
  scrollBehavior: string;
  inner?: {
    el: HTMLElement;
    overflow: string;
    scrollTop: number;
    scrollLeft: number;
  };
  hidden: Array<{ el: HTMLElement; visibility: string; pointerEvents: string }>;
}

function extensionRuntime(): typeof chrome.runtime | undefined {
  const scope = globalThis as { chrome?: typeof chrome; browser?: typeof chrome };
  return scope.chrome?.runtime ?? scope.browser?.runtime;
}

function watchEscape(on: boolean): void {
  if (on) window.addEventListener("keydown", cancelOnEscape, { capture: true });
  else window.removeEventListener("keydown", cancelOnEscape, { capture: true });
}

function cancelOnEscape(event: KeyboardEvent): void {
  if (event.key !== "Escape") return;
  // Keeps the page from also reacting, for example by closing a dialog being captured.
  event.preventDefault();
  event.stopImmediatePropagation();
  void extensionRuntime()?.sendMessage({ type: "FULLSNAP_CANCEL" });
}

const STATE_KEY = "__fullsnapCaptureState";

function getState(): SavedState | undefined {
  return (window as unknown as Record<string, SavedState | undefined>)[STATE_KEY];
}

function setState(state: SavedState | undefined): void {
  (window as unknown as Record<string, SavedState | undefined>)[STATE_KEY] = state;
}

function pageSize(): { width: number; height: number } {
  const doc = document.documentElement;
  const body = document.body;
  return {
    width: Math.max(doc.scrollWidth, body?.scrollWidth ?? 0, doc.clientWidth),
    height: Math.max(doc.scrollHeight, body?.scrollHeight ?? 0, doc.clientHeight),
  };
}

function findInnerScroller(): HTMLElement | null {
  const docHeight = pageSize().height;
  if (docHeight > window.innerHeight + 40) return null;

  let best: HTMLElement | null = null;
  let bestArea = 0;
  const nodes = document.querySelectorAll<HTMLElement>("body *");
  for (const el of nodes) {
    const style = getComputedStyle(el);
    const overflowY = style.overflowY;
    if (!/(auto|scroll|overlay)/.test(overflowY)) continue;
    if (el.scrollHeight <= el.clientHeight + 40) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < window.innerWidth * 0.45 || rect.height < window.innerHeight * 0.45) continue;
    const area = rect.width * rect.height;
    if (area > bestArea) {
      best = el;
      bestArea = area;
    }
  }
  return best;
}

function metrics() {
  const inner = findInnerScroller();
  if (inner) {
    const rect = inner.getBoundingClientRect();
    return {
      width: Math.max(inner.scrollWidth, inner.clientWidth),
      height: Math.max(inner.scrollHeight, inner.clientHeight),
      viewportWidth: inner.clientWidth,
      viewportHeight: inner.clientHeight,
      windowWidth: window.innerWidth,
      windowHeight: window.innerHeight,
      devicePixelRatio: window.devicePixelRatio || 1,
      scrollX: inner.scrollLeft,
      scrollY: inner.scrollTop,
      innerScroller: true,
      innerRect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
    };
  }
  const size = pageSize();
  return {
    width: size.width,
    height: size.height,
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    windowWidth: window.innerWidth,
    windowHeight: window.innerHeight,
    devicePixelRatio: window.devicePixelRatio || 1,
    scrollX: window.scrollX,
    scrollY: window.scrollY,
    innerScroller: false,
  };
}

/** The part of the page on screen, without scrollbars. */
function view() {
  const doc = document.documentElement;
  return {
    width: Math.min(window.innerWidth, doc.clientWidth || window.innerWidth),
    height: Math.min(window.innerHeight, doc.clientHeight || window.innerHeight),
    windowWidth: window.innerWidth,
  };
}

function prepare(): void {
  cancelSelection();
  const inner = findInnerScroller();
  const state: SavedState = {
    scrollX: window.scrollX,
    scrollY: window.scrollY,
    htmlOverflow: document.documentElement.style.overflow,
    bodyOverflow: document.body?.style.overflow ?? "",
    scrollBehavior: document.documentElement.style.scrollBehavior,
    hidden: [],
  };
  watchEscape(true);
  document.documentElement.style.scrollBehavior = "auto";
  document.documentElement.style.setProperty("scrollbar-width", "none");
  const style = document.createElement("style");
  style.id = "fullsnap-capture-style";
  style.textContent =
    "*::-webkit-scrollbar{display:none!important}html,body,*{scroll-behavior:auto!important}";
  document.documentElement.appendChild(style);

  if (inner) {
    state.inner = {
      el: inner,
      overflow: inner.style.overflow,
      scrollTop: inner.scrollTop,
      scrollLeft: inner.scrollLeft,
    };
  }
  setState(state);
}

function scrollToPos(x: number, y: number): { x: number; y: number } {
  const state = getState();
  if (state?.inner) {
    state.inner.el.scrollLeft = x;
    state.inner.el.scrollTop = y;
    return { x: state.inner.el.scrollLeft, y: state.inner.el.scrollTop };
  }
  window.scrollTo(x, y);
  return { x: window.scrollX, y: window.scrollY };
}

function hideFixed(): void {
  const state = getState();
  if (!state) return;
  // This runs once per tile. Saving an element twice would record "hidden" as its original style.
  const alreadyHidden = new Set(state.hidden.map((item) => item.el));
  const nodes = document.querySelectorAll<HTMLElement>("body *");
  for (const el of nodes) {
    if (alreadyHidden.has(el)) continue;
    const position = getComputedStyle(el).position;
    if (position !== "fixed" && position !== "sticky") continue;
    // Hiding a wrapper around the scroller would blank the content being captured.
    if (state.inner && el.contains(state.inner.el)) continue;
    state.hidden.push({
      el,
      visibility: el.style.visibility,
      pointerEvents: el.style.pointerEvents,
    });
    el.style.visibility = "hidden";
    el.style.pointerEvents = "none";
  }
}

function restore(): void {
  const state = getState();
  document.getElementById("fullsnap-capture-style")?.remove();
  document.documentElement.style.removeProperty("scrollbar-width");
  if (!state) return;
  watchEscape(false);
  for (const item of state.hidden) {
    item.el.style.visibility = item.visibility;
    item.el.style.pointerEvents = item.pointerEvents;
  }
  document.documentElement.style.overflow = state.htmlOverflow;
  if (document.body) document.body.style.overflow = state.bodyOverflow;
  document.documentElement.style.scrollBehavior = state.scrollBehavior;
  if (state.inner) {
    state.inner.el.style.overflow = state.inner.overflow;
    state.inner.el.scrollTop = state.inner.scrollTop;
    state.inner.el.scrollLeft = state.inner.scrollLeft;
  }
  window.scrollTo(state.scrollX, state.scrollY);
  setState(undefined);
}

const flag = "__fullsnapContentReady";
if (!(window as unknown as Record<string, boolean>)[flag]) {
  (window as unknown as Record<string, boolean>)[flag] = true;
  extensionRuntime()?.onMessage.addListener((message: CaptureMessage, _sender, sendResponse) => {
    try {
      switch (message.type) {
        case "FULLSNAP_PING":
          sendResponse({ ok: true });
          break;
        case "FULLSNAP_METRICS":
          sendResponse(metrics());
          break;
        case "FULLSNAP_PREPARE":
          prepare();
          sendResponse({ ok: true });
          break;
        case "FULLSNAP_SCROLL":
          sendResponse(scrollToPos(message.x, message.y));
          break;
        case "FULLSNAP_HIDE_FIXED":
          hideFixed();
          sendResponse({ ok: true });
          break;
        case "FULLSNAP_RESTORE":
          restore();
          sendResponse({ ok: true });
          break;
        case "FULLSNAP_VIEW":
          cancelSelection();
          sendResponse(view());
          break;
        case "FULLSNAP_WATCH_ESC":
          watchEscape(message.on);
          sendResponse({ ok: true });
          break;
        case "FULLSNAP_SELECT":
          // Reported in a new message, because the background worker may stop while the user decides.
          selectArea((rect) => void extensionRuntime()?.sendMessage({ type: "FULLSNAP_REGION", rect }));
          sendResponse({ ok: true });
          break;
        default:
          return false;
      }
    } catch (error) {
      sendResponse({ error: error instanceof Error ? error.message : String(error) });
    }
    return false;
  });
}
