import { ext } from "./api";
import { DEFAULT_OPTIONS, type FullSnapOptions } from "./types";

const KEY = "fullsnap-options";

export async function loadOptions(): Promise<FullSnapOptions> {
  const stored = await ext.storage.sync.get(KEY);
  return { ...DEFAULT_OPTIONS, ...(stored[KEY] as Partial<FullSnapOptions> | undefined) };
}

export async function saveOptions(options: FullSnapOptions): Promise<void> {
  await ext.storage.sync.set({ [KEY]: options });
}

export function sanitizeDirectory(value: string): string {
  return value.replace(/[^a-zA-Z0-9/_-]/g, "").replace(/^\/+|\/+$/g, "");
}
