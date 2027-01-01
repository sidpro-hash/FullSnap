import { ext } from "../../shared/api";
import { convertBlob, extensionFor } from "../../export/image";
import { captureFilename, joinDownloadPath, toFilenameInfo } from "../../shared/filename";
import { finalizeCapture } from "../../shared/finalize";
import { loadOptions } from "../../shared/options";

const statusEl = document.getElementById("status")!;
const id = new URLSearchParams(location.search).get("id");

async function run(): Promise<void> {
  if (!id) throw new Error("Missing screenshot id.");
  const record = await finalizeCapture(id);
  const options = await loadOptions();
  const parts = record.parts ?? [record.blob];
  for (let i = 0; i < parts.length; i += 1) {
    const blob = await convertBlob(parts[i], options.imageFormat, options.jpegQuality);
    const filename = joinDownloadPath(
      options.downloadDirectory,
      captureFilename(toFilenameInfo(record), options.filenameTemplate, extensionFor(options.imageFormat), i + 1, parts.length),
    );
    const url = URL.createObjectURL(blob);
    await ext.downloads.download({ url, filename, saveAs: false });
  }
  statusEl.textContent = "Download started. You can close this tab.";
  setTimeout(() => window.close(), 800);
}

run().catch((error) => {
  statusEl.textContent = error instanceof Error ? error.message : String(error);
});
