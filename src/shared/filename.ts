export const DEFAULT_FILENAME_TEMPLATE = "{site}-{path}-{date}-{time}";
const MAX_NAME_LENGTH = 150;

export interface FilenameInfo {
  url: string;
  title: string;
  capturedAt: number;
}

export function toFilenameInfo(record: { url: string; title: string; createdAt: number }): FilenameInfo {
  return { url: record.url, title: record.title, capturedAt: record.createdAt };
}

function urlParts(url: string): { site: string; path: string } {
  try {
    const parsed = new URL(url);
    return {
      site: parsed.hostname.replace(/^www\./, ""),
      path: parsed.pathname.replace(/\/+/g, "-").replace(/^-|-$/g, "").slice(0, 80),
    };
  } catch {
    return { site: "", path: "" };
  }
}

/** Makes text safe as a file name on Windows, macOS, and Linux. */
export function safeName(text: string): string {
  const cleaned = text
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    // Empty placeholders leave doubled separators behind.
    .replace(/-{2,}/g, "-");
  // Cut by character so an emoji is never split in half.
  const short = [...cleaned].slice(0, MAX_NAME_LENGTH).join("");
  const trimmed = short.replace(/^[\s.\-_]+|[\s.\-_]+$/g, "");
  if (!trimmed) return "capture";
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(trimmed) ? `_${trimmed}` : trimmed;
}

export function captureFilename(
  info: FilenameInfo,
  template: string,
  extension: "png" | "jpg" | "pdf",
  part = 1,
  total = 1,
): string {
  const when = new Date(info.capturedAt);
  const pad = (n: number) => String(n).padStart(2, "0");
  const values: Record<string, string> = {
    ...urlParts(info.url),
    title: [...info.title].slice(0, 80).join(""),
    date: `${when.getFullYear()}${pad(when.getMonth() + 1)}${pad(when.getDate())}`,
    time: `${pad(when.getHours())}${pad(when.getMinutes())}${pad(when.getSeconds())}`,
  };
  const name = (template.trim() || DEFAULT_FILENAME_TEMPLATE).replace(
    /\{(site|path|title|date|time)\}/gi,
    (_, key: string) => values[key.toLowerCase()],
  );
  const suffix = total > 1 ? `-part${part}of${total}` : "";
  return `${safeName(name)}${suffix}.${extension}`;
}

export function joinDownloadPath(directory: string, filename: string): string {
  return directory ? `${directory}/${filename}` : filename;
}
