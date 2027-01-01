import { captureFilename, DEFAULT_FILENAME_TEMPLATE } from "../../shared/filename";
import { loadOptions, sanitizeDirectory, saveOptions } from "../../shared/options";
import type { FullSnapOptions, ImageFormat, PdfPaper } from "../../shared/types";

const form = document.getElementById("optionsForm") as HTMLFormElement;
const saved = document.getElementById("saved")!;

function setChecked(name: string, value: boolean): void {
  (form.elements.namedItem(name) as HTMLInputElement).checked = value;
}

function getChecked(name: string): boolean {
  return (form.elements.namedItem(name) as HTMLInputElement).checked;
}

function field(name: string): HTMLInputElement {
  return form.elements.namedItem(name) as HTMLInputElement;
}

function updateHints(): void {
  document.getElementById("qualityLabel")!.textContent = `${field("jpegQuality").value}%`;
  document.getElementById("filenamePreview")!.textContent = captureFilename(
    { url: "https://www.example.com/news/today", title: "Today's news", capturedAt: Date.now() },
    field("filenameTemplate").value,
    field("imageFormat").value === "jpeg" ? "jpg" : "png",
  );
}

async function fill(): Promise<void> {
  const options = await loadOptions();
  (form.elements.namedItem("imageFormat") as HTMLSelectElement).value = options.imageFormat;
  (form.elements.namedItem("pdfPaper") as HTMLSelectElement).value = options.pdfPaper;
  (form.elements.namedItem("downloadDirectory") as HTMLInputElement).value = options.downloadDirectory;
  field("jpegQuality").value = String(Math.round(options.jpegQuality * 100));
  field("filenameTemplate").value = options.filenameTemplate;
  field("filenameTemplate").placeholder = DEFAULT_FILENAME_TEMPLATE;
  setChecked("smallerPdfs", options.smallerPdfs);
  setChecked("smartPdfSplit", options.smartPdfSplit);
  setChecked("pdfUrlDate", options.pdfUrlDate);
  setChecked("saveAs", options.saveAs);
  setChecked("autoDownload", options.autoDownload);
  setChecked("fitGoogleDocsCopy", options.fitGoogleDocsCopy);
  updateHints();
}

form.addEventListener("input", () => {
  saved.hidden = true;
  updateHints();
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const current = await loadOptions();
  const next: FullSnapOptions = {
    ...current,
    imageFormat: (form.elements.namedItem("imageFormat") as HTMLSelectElement).value as ImageFormat,
    pdfPaper: (form.elements.namedItem("pdfPaper") as HTMLSelectElement).value as PdfPaper,
    downloadDirectory: sanitizeDirectory((form.elements.namedItem("downloadDirectory") as HTMLInputElement).value),
    jpegQuality: Number(field("jpegQuality").value) / 100,
    filenameTemplate: field("filenameTemplate").value.trim() || DEFAULT_FILENAME_TEMPLATE,
    smallerPdfs: getChecked("smallerPdfs"),
    smartPdfSplit: getChecked("smartPdfSplit"),
    pdfUrlDate: getChecked("pdfUrlDate"),
    saveAs: getChecked("saveAs"),
    autoDownload: getChecked("autoDownload"),
    fitGoogleDocsCopy: getChecked("fitGoogleDocsCopy"),
  };
  await saveOptions(next);
  saved.hidden = false;
});

void fill();
