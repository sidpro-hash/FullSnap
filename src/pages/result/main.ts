import { runtimeUrl } from "../../shared/api";
import { clipboardImage, convertBlob, copyBlobToClipboard, extensionFor } from "../../export/image";
import { exportPdf } from "../../export/pdf";
import { saveBlob } from "../../shared/download";
import { captureFilename, joinDownloadPath, toFilenameInfo } from "../../shared/filename";
import { finalizeCapture } from "../../shared/finalize";
import { loadOptions } from "../../shared/options";
import type { CaptureRecord } from "../../shared/types";

const titleEl = document.getElementById("title")!;
const metaEl = document.getElementById("meta")!;
const errorEl = document.getElementById("error")!;
const previewEl = document.getElementById("preview")!;
const actionsEl = document.getElementById("actions")!;

document.getElementById("filesBtn")!.addEventListener("click", () => {
  location.href = runtimeUrl("files.html");
});
document.getElementById("optionsBtn")!.addEventListener("click", () => {
  location.href = runtimeUrl("options.html");
});

function showError(message: string): void {
  titleEl.textContent = "Capture failed";
  metaEl.textContent = "FullSnap could not capture this page.";
  errorEl.hidden = false;
  errorEl.textContent = message;
}

async function render(record: CaptureRecord): Promise<void> {
  const options = await loadOptions();
  titleEl.textContent = record.title || "Screenshot";
  metaEl.textContent = `${record.url} · ${record.width}×${record.height}px`;
  previewEl.hidden = false;
  actionsEl.hidden = false;
  document.getElementById("downloadImageTop")!.hidden = false;
  document.getElementById("editBtnTop")!.hidden = false;
  previewEl.replaceChildren();

  const parts = record.parts ?? [record.blob];
  if (parts.length > 1) {
    metaEl.textContent += ` · split into ${parts.length} images because the page is very large`;
  }
  if (record.truncated) {
    metaEl.textContent += " · stopped early because the page kept loading more content";
  }
  for (const part of parts) {
    const img = document.createElement("img");
    img.src = URL.createObjectURL(part);
    img.alt = "Captured page";
    previewEl.appendChild(img);
  }

  document.getElementById("downloadImage")!.addEventListener("click", async () => {
    for (let i = 0; i < parts.length; i += 1) {
      const blob = await convertBlob(parts[i], options.imageFormat, options.jpegQuality);
      const filename = joinDownloadPath(
        options.downloadDirectory,
        captureFilename(toFilenameInfo(record), options.filenameTemplate, extensionFor(options.imageFormat), i + 1, parts.length),
      );
      await saveBlob(blob, filename, options.saveAs);
    }
  });

  document.getElementById("downloadPdf")!.addEventListener("click", async () => {
    const pdf = await exportPdf(parts, {
      paper: options.pdfPaper,
      smartSplit: options.smartPdfSplit,
      url: record.url,
      capturedAt: record.createdAt,
      addUrlDate: options.pdfUrlDate,
      jpegQuality: options.smallerPdfs ? options.jpegQuality : undefined,
    });
    const filename = joinDownloadPath(
      options.downloadDirectory,
      captureFilename(toFilenameInfo(record), options.filenameTemplate, "pdf"),
    );
    await saveBlob(pdf, filename, options.saveAs);
  });

  document.getElementById("copyBtn")!.addEventListener("click", async () => {
    const { blob, scale } = await clipboardImage(parts, options.fitGoogleDocsCopy);
    await copyBlobToClipboard(blob);
    metaEl.textContent =
      scale < 1
        ? `Image copied to the clipboard at ${Math.round(scale * 100)}% size so it fits in one image.`
        : "Image copied to the clipboard.";
  });

  document.getElementById("editBtn")!.addEventListener("click", () => {
    location.href = runtimeUrl(`editor.html?id=${record.id}`);
  });
  document.getElementById("downloadImageTop")!.addEventListener("click", () => {
    document.getElementById("downloadImage")!.click();
  });
  document.getElementById("editBtnTop")!.addEventListener("click", () => {
    document.getElementById("editBtn")!.click();
  });
}

const params = new URLSearchParams(location.search);
const error = params.get("error");
const id = params.get("id");

if (error) {
  showError(error);
} else if (!id) {
  showError("No screenshot id was provided.");
} else {
  finalizeCapture(id)
    .then(render)
    .catch((err) => showError(err instanceof Error ? err.message : String(err)));
}
