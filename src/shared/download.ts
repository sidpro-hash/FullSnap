import { ext } from "./api";

function downloadWithLink(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.split("/").pop() ?? filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function saveBlob(blob: Blob, filename: string, saveAs: boolean): Promise<void> {
  const url = URL.createObjectURL(blob);
  try {
    await ext.downloads.download({ url, filename, saveAs });
  } catch (error) {
    // Closing the Save as dialog also lands here and must not trigger a download.
    if (/cancel/i.test(error instanceof Error ? error.message : String(error))) return;
    downloadWithLink(blob, filename);
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
}
