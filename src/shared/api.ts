type ExtApi = typeof chrome;

export const ext: ExtApi = ((globalThis as { browser?: ExtApi; chrome?: ExtApi }).browser ??
  (globalThis as { chrome?: ExtApi }).chrome) as ExtApi;

export function isFirefox(): boolean {
  return __FULLSNAP_TARGET__ === "firefox";
}

export function runtimeUrl(path: string): string {
  return ext.runtime.getURL(path);
}
