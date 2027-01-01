const BLOCKED_PREFIXES = [
  "chrome://",
  "chrome-extension://",
  "edge://",
  "about:",
  "moz-extension://",
  "devtools://",
  "view-source:",
  "https://chrome.google.com/webstore",
  "https://chromewebstore.google.com",
  "https://addons.mozilla.org",
  "https://microsoftedge.microsoft.com/addons",
];

export function restrictedReason(url: string | undefined): string | null {
  if (!url) return "This tab has no capturable URL.";
  if (url.startsWith("file://")) {
    return "Local files can be captured only if the browser allows extension access to file URLs.";
  }
  const blocked = BLOCKED_PREFIXES.find((prefix) => url.startsWith(prefix));
  if (blocked) {
    return "This browser page cannot be captured. Open a regular website and try again.";
  }
  if (url.toLowerCase().includes(".pdf") && url.startsWith("http")) {
    return "Built-in PDF viewers often cannot be scrolled by extensions. Download the PDF or open the page version instead.";
  }
  return null;
}
