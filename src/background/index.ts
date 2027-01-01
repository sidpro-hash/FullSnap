import { ext, runtimeUrl } from "../shared/api";
import { saveJob, type CaptureJob } from "../shared/db";
import { CAPTURE_CROP, CAPTURE_DELAY_MS, CAPTURE_OVERLAP, MAX_GROWN_HEIGHT } from "../shared/limits";
import { loadOptions } from "../shared/options";
import { restrictedReason } from "../shared/restricted";
import { axisStops, grownHeight, nextStop } from "../shared/stops";
import type { CaptureTile, InnerRect, PageMetrics } from "../shared/types";
import { setUpMenu, type CaptureMode } from "./menu";
import { CaptureCancelled, CaptureSession } from "./session";

const DELAY_SECONDS = 3;

type Shot = Pick<CaptureJob, "metrics" | "scale" | "tiles" | "truncated">;

let session: CaptureSession | null = null;

function showBadge(text: string): void {
  void ext.action.setBadgeText({ text });
}

function showIdle(): void {
  showBadge("");
  void ext.action.setTitle({ title: ext.runtime.getManifest().action?.default_title ?? "FullSnap" });
}

function showCapturing(): void {
  void ext.action.setBadgeBackgroundColor({ color: "#0f766e" });
  void ext.action.setBadgeTextColor({ color: "#ffffff" });
  void ext.action.setTitle({ title: "Capturing. Click or press Esc to cancel" });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function activeTab(): Promise<chrome.tabs.Tab> {
  const tabs = await ext.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];
  if (!tab?.id) throw new Error("No active tab is available to capture.");
  return tab;
}

async function injectContent(tabId: number): Promise<void> {
  await ext.scripting.executeScript({
    target: { tabId },
    files: ["content.js"],
  });
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      const pong = await sendTab<{ ok?: boolean }>(tabId, { type: "FULLSNAP_PING" });
      if (pong?.ok) return;
    } catch {
      await sleep(50);
    }
  }
  throw new Error("FullSnap could not start the capture helper on this page.");
}

async function sendTab<T>(tabId: number, message: unknown): Promise<T> {
  return (await ext.tabs.sendMessage(tabId, message)) as T;
}

async function cropDataUrl(dataUrl: string, rect: InnerRect, scale: number): Promise<string> {
  const blob = await fetch(dataUrl).then((res) => res.blob());
  const bitmap = await createImageBitmap(blob);
  const sx = Math.max(0, Math.round(rect.x * scale));
  const sy = Math.max(0, Math.round(rect.y * scale));
  const sw = Math.max(1, Math.round(rect.width * scale));
  const sh = Math.max(1, Math.round(rect.height * scale));
  const canvas = new OffscreenCanvas(sw, sh);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    return dataUrl;
  }
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
  bitmap.close();
  const cropped = await canvas.convertToBlob({ type: "image/png" });
  const buffer = await cropped.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return `data:image/png;base64,${btoa(binary)}`;
}

/** The browser captures whichever tab is showing, so the page must stay in front. */
async function requireActive(tabId: number): Promise<void> {
  const tab = await ext.tabs.get(tabId).catch(() => null);
  if (!tab) throw new Error("The page was closed before the capture finished.");
  if (!tab.active) {
    throw new Error("The capture stopped because you switched tabs. Keep the page open until the number on the FullSnap icon disappears.");
  }
}

async function captureVisible(current: CaptureSession, tabId: number, windowId: number): Promise<string> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    current.throwIfCancelled();
    await requireActive(tabId);
    let dataUrl: string;
    try {
      dataUrl = await ext.tabs.captureVisibleTab(windowId, { format: "png" });
    } catch (error) {
      lastError = error;
      await sleep(CAPTURE_DELAY_MS * (attempt + 1));
      continue;
    }
    await requireActive(tabId);
    return dataUrl;
  }
  throw lastError instanceof Error ? lastError : new Error("The browser refused to capture this tab.");
}

async function showError(message: string): Promise<void> {
  const url = runtimeUrl(`result.html?error=${encodeURIComponent(message)}`);
  await ext.tabs.create({ url });
}

async function startCapture(mode: CaptureMode, chosenTab?: chrome.tabs.Tab, region?: InnerRect): Promise<void> {
  if (session) {
    session.click(Date.now());
    return;
  }
  const current = new CaptureSession(Date.now());
  session = current;
  showCapturing();
  if (mode === "full") showBadge("0%");
  try {
    await runCapture(current, mode, chosenTab ?? (await activeTab()), region);
  } catch (error) {
    if (!(error instanceof CaptureCancelled)) {
      await showError(error instanceof Error ? error.message : "Capture failed.");
    }
  } finally {
    session = null;
    showIdle();
  }
}

async function runCapture(
  current: CaptureSession,
  mode: CaptureMode,
  tab: chrome.tabs.Tab,
  region?: InnerRect,
): Promise<void> {
  const reason = restrictedReason(tab.url);
  if (reason) {
    await showError(reason);
    return;
  }

  const tabId = tab.id!;
  const windowId = tab.windowId;
  current.tabId = tabId;
  await injectContent(tabId);
  if (mode === "region" && !region) {
    // The page reports back with FULLSNAP_REGION once an area is chosen.
    await sendTab(tabId, { type: "FULLSNAP_SELECT" });
    return;
  }
  if (mode === "delayed") await countDown(current, tabId);
  const shot =
    mode === "full"
      ? await captureFullPage(current, tabId, windowId)
      : await captureView(current, tabId, windowId, region);

  current.throwIfCancelled();
  const id = crypto.randomUUID();
  await saveJob({
    id,
    createdAt: Date.now(),
    url: tab.url ?? "",
    title: tab.title ?? "Screenshot",
    ...shot,
  });
  const options = await loadOptions();
  const page = options.autoDownload ? "download.html" : "result.html";
  await ext.tabs.create({ url: runtimeUrl(`${page}?id=${id}`) });
}

/** Leaves the page untouched so the user can open a menu or hover over something. */
async function countDown(current: CaptureSession, tabId: number): Promise<void> {
  await sendTab(tabId, { type: "FULLSNAP_WATCH_ESC", on: true });
  try {
    for (let left = DELAY_SECONDS; left > 0; left -= 1) {
      showBadge(String(left));
      for (let i = 0; i < 10; i += 1) {
        await sleep(100);
        current.throwIfCancelled();
      }
      await requireActive(tabId);
    }
  } finally {
    await sendTab(tabId, { type: "FULLSNAP_WATCH_ESC", on: false }).catch(() => undefined);
  }
}

async function captureView(
  current: CaptureSession,
  tabId: number,
  windowId: number,
  region?: InnerRect,
): Promise<Shot> {
  const view = await sendTab<{ width: number; height: number; windowWidth: number }>(tabId, { type: "FULLSNAP_VIEW" });
  let dataUrl = await captureVisible(current, tabId, windowId);
  const bitmap = await createImageBitmap(await fetch(dataUrl).then((res) => res.blob()));
  const scale = bitmap.width / Math.max(1, view.windowWidth);
  bitmap.close();
  if (region) dataUrl = await cropDataUrl(dataUrl, region, scale);
  const { width, height } = region ?? view;
  return { metrics: { width, height }, scale, tiles: [{ x: 0, y: 0, dataUrl, cropTop: 0, cropLeft: 0 }] };
}

async function captureFullPage(current: CaptureSession, tabId: number, windowId: number): Promise<Shot> {
  let prepared = false;

  try {    await sendTab(tabId, { type: "FULLSNAP_PREPARE" });
    prepared = true;

    let metrics = await sendTab<PageMetrics>(tabId, { type: "FULLSNAP_METRICS" });
    const xStops = axisStops(metrics.width, metrics.viewportWidth, CAPTURE_OVERLAP);
    const initialHeight = metrics.height;
    let truncated = false;
    const tiles: CaptureTile[] = [];
    let captureScale = metrics.devicePixelRatio || 1;
    let stitchScale = captureScale;
    let first = true;

    let nextY: number | null = 0;
    while (nextY !== null) {
      const y: number = nextY;
      for (let xi = 0; xi < xStops.length; xi += 1) {
        const x = xStops[xi];
        await sendTab(tabId, { type: "FULLSNAP_SCROLL", x, y });
        await sleep(first ? 180 : 80);
        if (!first) {
          await sendTab(tabId, { type: "FULLSNAP_HIDE_FIXED" });
        }
        if (!first) await sleep(CAPTURE_DELAY_MS);
        let dataUrl = await captureVisible(current, tabId, windowId);
        if (first) {
          const probe = await fetch(dataUrl).then((res) => res.blob());
          const bitmap = await createImageBitmap(probe);
          captureScale = bitmap.width / Math.max(1, metrics.windowWidth);
          stitchScale = captureScale;
          bitmap.close();
        }
        if (metrics.innerRect) {
          dataUrl = await cropDataUrl(dataUrl, metrics.innerRect, captureScale);
          if (first) {
            stitchScale =
              Math.max(1, Math.round(metrics.innerRect.width * captureScale)) / Math.max(1, metrics.viewportWidth);
          }
        }
        tiles.push({
          x,
          y,
          dataUrl,
          cropTop: y === 0 ? 0 : CAPTURE_CROP,
          cropLeft: xi === 0 ? 0 : CAPTURE_CROP,
        });
        first = false;
        const rowShare = (xi + 1) / xStops.length;
        showBadge(`${current.progress(y + metrics.viewportHeight * rowShare, metrics.height)}%`);
      }

      const latest = await sendTab<PageMetrics>(tabId, { type: "FULLSNAP_METRICS" });
      if (latest.height > metrics.height + 20) {
        const grown = grownHeight(initialHeight, latest.height, MAX_GROWN_HEIGHT);
        metrics = { ...latest, height: grown.height };
        truncated = grown.truncated;
      }
      nextY = nextStop(y, metrics.height, metrics.viewportHeight, CAPTURE_OVERLAP);
    }

    return { metrics, scale: stitchScale, tiles, truncated };

  } finally {
    if (prepared) {
      try {
        await sendTab(tabId, { type: "FULLSNAP_RESTORE" });
      } catch {
        // The tab may have navigated or closed during capture.
      }
    }
  }
}

// Clears a badge left behind if the browser stopped this worker during a capture.
showIdle();

ext.action.onClicked.addListener(() => {
  void startCapture("full");
});

setUpMenu((mode, tab) => void startCapture(mode, tab));

ext.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "FULLSNAP_CANCEL" && session && sender.tab?.id === session.tabId) {
    session.cancel();
  }
  if (message?.type === "FULLSNAP_REGION" && sender.tab) {
    void startCapture("region", sender.tab, message.rect as InnerRect);
  }
  if (message?.type === "FULLSNAP_OPEN_FILES") {
    void ext.tabs.create({ url: runtimeUrl("files.html") });
    sendResponse({ ok: true });
  }
  return false;
});
