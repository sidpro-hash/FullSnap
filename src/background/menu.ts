import { ext } from "../shared/api";

export type CaptureMode = "full" | "visible" | "region" | "delayed";

const ITEMS: Array<[CaptureMode, string]> = [
  ["full", "Capture full page"],
  ["visible", "Capture visible area"],
  ["region", "Select an area to capture"],
  ["delayed", "Capture visible area in 3 seconds"],
];

/** Adds the capture modes to the menu shown when the toolbar icon is right-clicked. */
export function setUpMenu(onChosen: (mode: CaptureMode, tab: chrome.tabs.Tab | undefined) => void): void {
  const create = async () => {
    await ext.contextMenus.removeAll();
    for (const [id, title] of ITEMS) ext.contextMenus.create({ id, title, contexts: ["action"] });
  };
  ext.runtime.onInstalled.addListener(() => void create());
  // Browsers differ in whether the menu survives a restart.
  ext.runtime.onStartup.addListener(() => void create());
  ext.contextMenus.onClicked.addListener((info, tab) => {
    const item = ITEMS.find(([id]) => id === info.menuItemId);
    if (item) onChosen(item[0], tab);
  });
}
