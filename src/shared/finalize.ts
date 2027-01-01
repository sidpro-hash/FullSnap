import { deleteJob, getCapture, getJob, saveCapture } from "./db";
import { mimeFor } from "../export/image";
import { loadOptions } from "./options";
import { stitchTilesDom } from "../stitch/dom";
import type { CaptureRecord } from "./types";

export async function finalizeCapture(id: string): Promise<CaptureRecord> {
  const existing = await getCapture(id);
  if (existing) return existing;

  const job = await getJob(id);
  if (!job) throw new Error("This screenshot is no longer available. Capture the page again.");

  const options = await loadOptions();
  const mimeType = mimeFor(options.imageFormat);
  const stitched = await stitchTilesDom(
    job.tiles,
    job.metrics.width,
    job.metrics.height,
    job.scale,
    mimeType,
    options.jpegQuality,
  );

  const record: CaptureRecord = {
    id: job.id,
    createdAt: job.createdAt,
    url: job.url,
    title: job.title,
    width: stitched.width,
    height: stitched.height,
    mimeType,
    blob: stitched.blobs[0],
    parts: stitched.blobs.length > 1 ? stitched.blobs : undefined,
    truncated: job.truncated,
  };
  await saveCapture(record);
  await deleteJob(id);
  return record;
}
