import { clipboardImage, convertBlob, copyBlobToClipboard, extensionFor } from "../../export/image";
import { exportPdf } from "../../export/pdf";
import { getCapture } from "../../shared/db";
import { saveBlob } from "../../shared/download";
import { captureFilename, joinDownloadPath, toFilenameInfo } from "../../shared/filename";
import { finalizeCapture } from "../../shared/finalize";
import { loadOptions } from "../../shared/options";
import {
  DEFAULT_EDITOR_DOCUMENT,
  type CaptureRecord,
  type CropRect,
  type EditorDocument,
  type EditorLayer,
  type EditorTool,
  type FullSnapOptions,
} from "../../shared/types";
import { EditorHistory } from "../../editor/history";
import { hitTest, moveLayer, outputSize, renderDocument } from "../../editor/render";

const canvas = document.getElementById("canvas") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;
const layerList = document.getElementById("layerList")!;
const formatPanel = document.getElementById("formatPanel")!;
const emojiGrid = document.getElementById("emojiGrid")!;
const shapesMenu = document.getElementById("shapesMenu")!;
const formatMenu = document.getElementById("formatMenu")!;

const EMOJIS = ["😀", "🔥", "✅", "⭐", "❗", "💡", "📌", "🎯", "👍", "❤️", "🚀", "📝"];

let image: HTMLImageElement;
let record: CaptureRecord;
let history = new EditorHistory(structuredClone(DEFAULT_EDITOR_DOCUMENT));
/** Very large captures are stored as several images. Each one keeps its own edits. */
let parts: Array<{ image: HTMLImageElement; history: EditorHistory }> = [];
let tool: EditorTool = "select";
let selectedId: string | null = null;
let zoom = 1;
let drawing = false;
let startX = 0;
let startY = 0;
let draft: EditorLayer | null = null;
let cropDraft: CropRect | null = null;
let dragLayerId: string | null = null;
let dragStart: EditorDocument | null = null;
let lastX = 0;
let lastY = 0;
let sticker = "😀";

const strokeColor = document.getElementById("strokeColor") as HTMLInputElement;
const fillColor = document.getElementById("fillColor") as HTMLInputElement;
const fillEnabled = document.getElementById("fillEnabled") as HTMLInputElement;
const strokeWidth = document.getElementById("strokeWidth") as HTMLInputElement;
const partSelect = document.getElementById("partSelect") as HTMLSelectElement;

function doc(): EditorDocument {
  return history.value;
}

function setTool(next: EditorTool): void {
  tool = next;
  emojiGrid.hidden = next !== "sticker";
  canvas.style.cursor = next === "select" ? "default" : "crosshair";
}

function canvasPoint(event: MouseEvent): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  const current = doc();
  const crop = current.crop ?? { x: 0, y: 0, w: image.width, h: image.height };
  const x = (event.clientX - rect.left) / zoom - current.padding + crop.x;
  const y = (event.clientY - rect.top) / zoom - current.padding + crop.y;
  return { x, y };
}

function redraw(): void {
  renderDocument({ canvas, ctx }, image, doc(), { url: record.url, capturedAt: record.createdAt }, draft, cropDraft);
  canvas.style.transform = `scale(${zoom})`;
  document.getElementById("zoomLabel")!.textContent = `${Math.round(zoom * 100)}%`;
  document.getElementById("undoBtn")!.textContent = `Undo (${history.undoCount})`;
  document.getElementById("redoBtn")!.textContent = `Redo (${history.redoCount})`;
  renderLayers();
}

function renderLayers(): void {
  layerList.replaceChildren();
  if (doc().layers.length === 0) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No annotations yet.";
    layerList.appendChild(empty);
    return;
  }
  [...doc().layers].reverse().forEach((layer) => {
    const item = document.createElement("div");
    item.className = `layer-item${layer.id === selectedId ? " active" : ""}`;
    const label = document.createElement("span");
    label.textContent = layer.type;
    const remove = document.createElement("button");
    remove.dataset.delete = layer.id;
    remove.textContent = "✕";
    item.append(label, remove);
    item.addEventListener("click", (event) => {
      if ((event.target as HTMLElement).dataset.delete) return;
      selectedId = layer.id;
      setTool("select");
      redraw();
    });
    remove.addEventListener("click", () => {
      const next = history.snapshot();
      next.layers = next.layers.filter((entry) => entry.id !== layer.id);
      history.commit(next);
      selectedId = null;
      redraw();
    });
    layerList.appendChild(item);
  });
}

function commitDraft(): void {
  if (!draft) return;
  const next = history.snapshot();
  next.layers.push(draft);
  history.commit(next);
  selectedId = draft.id;
  draft = null;
}

function normalizeBox(x1: number, y1: number, x2: number, y2: number): CropRect {
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    w: Math.abs(x2 - x1),
    h: Math.abs(y2 - y1),
  };
}

canvas.addEventListener("mousedown", (event) => {
  const point = canvasPoint(event);
  startX = point.x;
  startY = point.y;
  lastX = point.x;
  lastY = point.y;
  drawing = true;

  if (tool === "select") {
    const hit = [...doc().layers].reverse().find((layer) => hitTest(layer, point.x, point.y));
    selectedId = hit?.id ?? null;
    dragLayerId = hit?.id ?? null;
    dragStart = hit ? history.snapshot() : null;
    redraw();
    return;
  }

  if (tool === "text") {
    const text = prompt("Annotation text");
    drawing = false;
    if (!text) return;
    const next = history.snapshot();
    next.layers.push({
      id: crypto.randomUUID(),
      type: "text",
      x: point.x,
      y: point.y,
      text,
      color: strokeColor.value,
      fontSize: 22,
    });
    history.commit(next);
    redraw();
    return;
  }

  if (tool === "sticker") {
    drawing = false;
    const next = history.snapshot();
    next.layers.push({
      id: crypto.randomUUID(),
      type: "sticker",
      x: point.x,
      y: point.y,
      size: 36,
      emoji: sticker,
    });
    history.commit(next);
    redraw();
  }
});

canvas.addEventListener("mousemove", (event) => {
  if (!drawing) return;
  const point = canvasPoint(event);
  if (tool === "select" && dragLayerId) {
    const next = history.snapshot();
    next.layers = next.layers.map((layer) =>
      layer.id === dragLayerId ? moveLayer(layer, point.x - lastX, point.y - lastY) : layer,
    );
    history.replace(next);
    lastX = point.x;
    lastY = point.y;
    redraw();
    return;
  }
  if (tool === "crop") {
    cropDraft = normalizeBox(startX, startY, point.x, point.y);
    redraw();
    return;
  }
  const fill = fillEnabled.checked ? fillColor.value : "transparent";
  if (tool === "redact" || tool === "pixelate") {
    draft = { id: "draft", type: tool, ...normalizeBox(startX, startY, point.x, point.y) };
  } else if (tool === "rect" || tool === "oval" || tool === "blur") {
    const box = normalizeBox(startX, startY, point.x, point.y);
    draft =
      tool === "blur"
        ? { id: "draft", type: "blur", ...box, radius: 10 }
        : {
            id: "draft",
            type: tool,
            ...box,
            stroke: strokeColor.value,
            fill,
            strokeWidth: Number(strokeWidth.value),
          };
  } else if (tool === "line" || tool === "arrow") {
    draft = {
      id: "draft",
      type: tool,
      x1: startX,
      y1: startY,
      x2: point.x,
      y2: point.y,
      stroke: strokeColor.value,
      strokeWidth: Number(strokeWidth.value),
    };
  }
  redraw();
});

window.addEventListener("mouseup", () => {
  if (!drawing) return;
  drawing = false;
  if (tool === "select" && dragLayerId) {
    const after = history.snapshot();
    if (dragStart) {
      history.replace(dragStart);
      history.commit(after);
    }
    dragLayerId = null;
    dragStart = null;
    redraw();
    return;
  }
  if (tool === "crop" && cropDraft && cropDraft.w > 4 && cropDraft.h > 4) {
    const next = history.snapshot();
    next.crop = cropDraft;
    history.commit(next);
    cropDraft = null;
    setTool("select");
    redraw();
    return;
  }
  if (draft) {
    draft = { ...draft, id: crypto.randomUUID() };
    commitDraft();
    redraw();
  }
});

function toggleMenu(menu: HTMLElement): void {
  const hidden = menu.hidden;
  shapesMenu.hidden = true;
  formatMenu.hidden = true;
  menu.hidden = !hidden;
}

document.getElementById("shapesBtn")!.addEventListener("click", () => toggleMenu(shapesMenu));
document.getElementById("formatBtn")!.addEventListener("click", () => toggleMenu(formatMenu));
document.getElementById("selectBtn")!.addEventListener("click", () => setTool("select"));
document.getElementById("undoBtn")!.addEventListener("click", () => {
  history.undo();
  redraw();
});
document.getElementById("redoBtn")!.addEventListener("click", () => {
  history.redo();
  redraw();
});
document.getElementById("zoomIn")!.addEventListener("click", () => {
  zoom = Math.min(3, zoom + 0.1);
  redraw();
});
document.getElementById("zoomOut")!.addEventListener("click", () => {
  zoom = Math.max(0.2, zoom - 0.1);
  redraw();
});

shapesMenu.addEventListener("click", (event) => {
  const toolName = (event.target as HTMLElement).closest("button")?.dataset.tool as EditorTool | undefined;
  if (!toolName) return;
  setTool(toolName);
  shapesMenu.hidden = true;
});

formatMenu.addEventListener("click", (event) => {
  const action = (event.target as HTMLElement).closest("button")?.dataset.format;
  formatMenu.hidden = true;
  if (action === "crop") setTool("crop");
  if (action === "urldate") showUrlDatePanel();
  if (action === "padding") showPaddingPanel();
});

function showUrlDatePanel(): void {
  formatPanel.hidden = false;
  formatPanel.replaceChildren();

  const urlLabel = document.createElement("label");
  const urlBox = document.createElement("input");
  urlBox.type = "checkbox";
  urlBox.id = "showUrl";
  urlBox.checked = doc().showUrl;
  urlLabel.append(urlBox, " Show URL");

  const dateLabel = document.createElement("label");
  const dateBox = document.createElement("input");
  dateBox.type = "checkbox";
  dateBox.id = "showDate";
  dateBox.checked = doc().showDate;
  dateLabel.append(dateBox, " Show date/time");

  const formatLabel = document.createElement("label");
  formatLabel.append("Format ");
  const formatSelect = document.createElement("select");
  formatSelect.id = "dateFormat";
  for (const [value, text] of [
    ["date", "Date"],
    ["datetime", "Date and time"],
  ] as const) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = text;
    formatSelect.appendChild(option);
  }
  formatSelect.value = doc().dateFormat;
  formatLabel.appendChild(formatSelect);

  const apply = document.createElement("button");
  apply.className = "btn primary";
  apply.id = "applyUrlDate";
  apply.textContent = "Apply";
  apply.addEventListener("click", () => {
    const next = history.snapshot();
    next.showUrl = urlBox.checked;
    next.showDate = dateBox.checked;
    next.dateFormat = formatSelect.value as "date" | "datetime";
    history.commit(next);
    redraw();
  });

  formatPanel.append(urlLabel, dateLabel, formatLabel, apply);
}

function showPaddingPanel(): void {
  formatPanel.hidden = false;
  formatPanel.replaceChildren();

  const paddingLabel = document.createElement("label");
  paddingLabel.append("Padding ");
  const paddingValue = document.createElement("input");
  paddingValue.type = "number";
  paddingValue.id = "paddingValue";
  paddingValue.min = "0";
  paddingValue.max = "200";
  paddingValue.value = String(doc().padding);
  paddingLabel.appendChild(paddingValue);

  const borderLabel = document.createElement("label");
  borderLabel.append("Border width ");
  const borderValue = document.createElement("input");
  borderValue.type = "number";
  borderValue.id = "borderValue";
  borderValue.min = "0";
  borderValue.max = "40";
  borderValue.value = String(doc().borderWidth);
  borderLabel.appendChild(borderValue);

  const borderColorLabel = document.createElement("label");
  borderColorLabel.append("Border color ");
  const borderColor = document.createElement("input");
  borderColor.type = "color";
  borderColor.id = "borderColor";
  borderColor.value = doc().borderColor;
  borderColorLabel.appendChild(borderColor);

  const paddingColorLabel = document.createElement("label");
  paddingColorLabel.append("Padding color ");
  const paddingColor = document.createElement("input");
  paddingColor.type = "color";
  paddingColor.id = "paddingColor";
  paddingColor.value = doc().paddingColor;
  paddingColorLabel.appendChild(paddingColor);

  const apply = document.createElement("button");
  apply.className = "btn primary";
  apply.id = "applyPadding";
  apply.textContent = "Apply";
  apply.addEventListener("click", () => {
    const next = history.snapshot();
    next.padding = Number(paddingValue.value);
    next.borderWidth = Number(borderValue.value);
    next.borderColor = borderColor.value;
    next.paddingColor = paddingColor.value;
    history.commit(next);
    redraw();
  });

  formatPanel.append(paddingLabel, borderLabel, borderColorLabel, paddingColorLabel, apply);
}

window.addEventListener("keydown", (event) => {
  if (
    event.target instanceof HTMLInputElement ||
    event.target instanceof HTMLTextAreaElement ||
    event.target instanceof HTMLSelectElement
  ) {
    return;
  }
  const key = event.key.toLowerCase();
  if ((event.ctrlKey || event.metaKey) && key === "z") {
    event.preventDefault();
    if (event.shiftKey) history.redo();
    else history.undo();
    redraw();
    return;
  }
  // Leaves browser shortcuts such as Ctrl+C and Ctrl+P alone.
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const map: Record<string, EditorTool> = {
    r: "rect",
    o: "oval",
    l: "line",
    a: "arrow",
    t: "text",
    b: "blur",
    x: "redact",
    m: "pixelate",
    c: "crop",
  };
  if (map[key]) setTool(map[key]);
  if (key === "u") showUrlDatePanel();
  if (key === "p") showPaddingPanel();
  if (key === "escape") setTool("select");
  if ((key === "delete" || key === "backspace") && selectedId) {
    const next = history.snapshot();
    next.layers = next.layers.filter((layer) => layer.id !== selectedId);
    history.commit(next);
    selectedId = null;
    redraw();
  }
});

const exportStatus = document.getElementById("exportStatus")!;
const exportButtons = ["copyBtn", "pdfBtn", "downloadBtn"].map((id) => document.getElementById(id) as HTMLButtonElement);

/** Runs one export at a time and shows its outcome, which the action returns as text. */
function onExport(id: string, action: (options: FullSnapOptions) => Promise<string>): void {
  document.getElementById(id)!.addEventListener("click", async () => {
    exportButtons.forEach((button) => (button.disabled = true));
    exportStatus.textContent = "Working…";
    try {
      exportStatus.textContent = await action(await loadOptions());
    } catch (error) {
      exportStatus.textContent = error instanceof Error ? error.message : "Export failed.";
    } finally {
      exportButtons.forEach((button) => (button.disabled = false));
    }
  });
}

async function renderAll(): Promise<Blob[]> {
  const blobs: Blob[] = [];
  for (const part of parts) blobs.push(await renderPart(part));
  return blobs;
}

onExport("downloadBtn", async (options) => {
  for (let i = 0; i < parts.length; i += 1) {
    const blob = await convertBlob(await renderPart(parts[i]), options.imageFormat, options.jpegQuality);
    const filename = captureFilename(
      toFilenameInfo(record),
      options.filenameTemplate,
      extensionFor(options.imageFormat),
      i + 1,
      parts.length,
    );
    await saveBlob(blob, joinDownloadPath(options.downloadDirectory, filename), options.saveAs);
  }
  return "";
});

onExport("pdfBtn", async (options) => {
  // The stamp added in the editor already shows the URL or date.
  const stamped = parts.some((part) => part.history.value.showUrl || part.history.value.showDate);
  const pdf = await exportPdf(await renderAll(), {
    paper: options.pdfPaper,
    smartSplit: options.smartPdfSplit,
    url: record.url,
    capturedAt: record.createdAt,
    addUrlDate: options.pdfUrlDate && !stamped,
    jpegQuality: options.smallerPdfs ? options.jpegQuality : undefined,
  });
  const filename = captureFilename(toFilenameInfo(record), options.filenameTemplate, "pdf");
  await saveBlob(pdf, joinDownloadPath(options.downloadDirectory, filename), options.saveAs);
  return "";
});

onExport("copyBtn", async (options) => {
  const { blob, scale } = await clipboardImage(await renderAll(), options.fitGoogleDocsCopy);
  await copyBlobToClipboard(blob);
  return scale < 1 ? `Copied at ${Math.round(scale * 100)}% size` : "Copied";
});

function renderPart(part: { image: HTMLImageElement; history: EditorHistory }): Promise<Blob> {
  const output = document.createElement("canvas");
  const outputCtx = output.getContext("2d");
  if (!outputCtx) throw new Error("Export failed.");
  renderDocument({ canvas: output, ctx: outputCtx }, part.image, part.history.value, {
    url: record.url,
    capturedAt: record.createdAt,
  });
  return new Promise((resolve, reject) => {
    output.toBlob((result) => (result ? resolve(result) : reject(new Error("Export failed."))), "image/png");
  });
}

function showPart(index: number): void {
  ({ image, history } = parts[index]);
  selectedId = null;
  draft = null;
  cropDraft = null;
  // The open panel shows the previous part's values.
  formatPanel.hidden = true;
  redraw();
}

partSelect.addEventListener("change", () => {
  showPart(Number(partSelect.value));
  partSelect.blur();
});

EMOJIS.forEach((emoji) => {
  const button = document.createElement("button");
  button.textContent = emoji;
  button.addEventListener("click", () => {
    sticker = emoji;
    setTool("sticker");
  });
  emojiGrid.appendChild(button);
});

async function boot(): Promise<void> {
  const id = new URLSearchParams(location.search).get("id");
  if (!id) throw new Error("Missing screenshot id.");
  record = (await getCapture(id)) ?? (await finalizeCapture(id));
  const images = await Promise.all((record.parts ?? [record.blob]).map(loadImage));
  parts = images.map((img) => ({
    image: img,
    history: new EditorHistory(structuredClone(DEFAULT_EDITOR_DOCUMENT)),
  }));
  parts.forEach((_, index) => {
    partSelect.add(new Option(`Part ${index + 1} of ${parts.length}`, String(index)));
  });
  partSelect.hidden = parts.length < 2;
  const size = outputSize(parts[0].history.value, parts[0].image);
  zoom = Math.min(1, (window.innerWidth - 300) / size.width);
  showPart(0);
}

function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load the screenshot."));
    img.src = URL.createObjectURL(blob);
  });
}

boot().catch((error) => {
  const main = document.createElement("main");
  main.className = "page";
  const card = document.createElement("section");
  card.className = "card";
  const heading = document.createElement("h1");
  heading.textContent = "Editor unavailable";
  const message = document.createElement("p");
  message.className = "error";
  message.textContent = error instanceof Error ? error.message : String(error);
  card.append(heading, message);
  main.appendChild(card);
  document.body.replaceChildren(main);
});
