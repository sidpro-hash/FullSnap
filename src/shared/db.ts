import type { CaptureRecord, CaptureSummary, CaptureTile, PageMetrics } from "./types";

const DB_NAME = "fullsnap";
const CAPTURES = "captures";
const JOBS = "jobs";
const VERSION = 2;

export interface CaptureJob {
  id: string;
  createdAt: number;
  url: string;
  title: string;
  metrics: Pick<PageMetrics, "width" | "height">;
  scale: number;
  tiles: CaptureTile[];
  truncated?: boolean;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(CAPTURES)) {
        db.createObjectStore(CAPTURES, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(JOBS)) {
        db.createObjectStore(JOBS, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function saveCapture(record: CaptureRecord): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(CAPTURES, "readwrite");
  tx.objectStore(CAPTURES).put(record);
  await txDone(tx);
  db.close();
}

export async function getCapture(id: string): Promise<CaptureRecord | undefined> {
  const db = await openDb();
  const tx = db.transaction(CAPTURES, "readonly");
  const request = tx.objectStore(CAPTURES).get(id);
  const record = await new Promise<CaptureRecord | undefined>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result as CaptureRecord | undefined);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return record;
}

export async function listCaptures(): Promise<CaptureSummary[]> {
  const db = await openDb();
  const tx = db.transaction(CAPTURES, "readonly");
  const request = tx.objectStore(CAPTURES).getAll();
  const records = await new Promise<CaptureRecord[]>((resolve, reject) => {
    request.onsuccess = () => resolve((request.result as CaptureRecord[]) ?? []);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return records
    .map((record) => ({
      id: record.id,
      createdAt: record.createdAt,
      url: record.url,
      title: record.title,
      width: record.width,
      height: record.height,
      partCount: record.parts?.length ?? 1,
    }))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function deleteCapture(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(CAPTURES, "readwrite");
  tx.objectStore(CAPTURES).delete(id);
  await txDone(tx);
  db.close();
}

export async function clearCaptures(): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(CAPTURES, "readwrite");
  tx.objectStore(CAPTURES).clear();
  await txDone(tx);
  db.close();
}

export async function saveJob(job: CaptureJob): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(JOBS, "readwrite");
  tx.objectStore(JOBS).put(job);
  await txDone(tx);
  db.close();
}

export async function getJob(id: string): Promise<CaptureJob | undefined> {
  const db = await openDb();
  const tx = db.transaction(JOBS, "readonly");
  const request = tx.objectStore(JOBS).get(id);
  const job = await new Promise<CaptureJob | undefined>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result as CaptureJob | undefined);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return job;
}

export async function deleteJob(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(JOBS, "readwrite");
  tx.objectStore(JOBS).delete(id);
  await txDone(tx);
  db.close();
}
