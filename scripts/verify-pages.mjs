import puppeteer from "puppeteer-core";
import { mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";

const extensionPath = resolve("dist/chrome");
const profile = resolve("tmp-chrome-profile");
rmSync(profile, { recursive: true, force: true });
mkdirSync(profile, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: false,
  userDataDir: profile,
  ignoreDefaultArgs: ["--disable-extensions"],
  args: ["--enable-unsafe-extension-debugging", "--no-first-run", "--no-default-browser-check"],
});

try {
  const session = await browser.target().createCDPSession();
  const loaded = await session.send("Extensions.loadUnpacked", { path: extensionPath });
  const id = loaded.id;

  const options = await browser.newPage();
  await options.goto(`chrome-extension://${id}/options.html`, { waitUntil: "domcontentloaded" });
  await options.waitForSelector("#optionsForm");
  await new Promise((resolveWait) => setTimeout(resolveWait, 500));
  await options.select('select[name="imageFormat"]', "jpeg");
  const selectedFormat = await options.$eval('select[name="imageFormat"]', (el) => el.value);
  await options.click('button[type="submit"]');
  await options.waitForSelector("#saved:not([hidden])");
  const savedFormat = await options.$eval('select[name="imageFormat"]', (el) => el.value);
  const stored = await options.evaluate(async () => {
    const api = globalThis.browser ?? globalThis.chrome;
    return api.storage.sync.get("fullsnap-options");
  });

  const files = await browser.newPage();
  await files.goto(`chrome-extension://${id}/files.html`, { waitUntil: "domcontentloaded" });
  await files.waitForFunction(() => (document.getElementById("list")?.textContent || "").includes("No screenshots"));
  const filesText = await files.$eval("#list", (el) => el.textContent);

  const editor = await browser.newPage();
  await editor.goto(`chrome-extension://${id}/editor.html`, { waitUntil: "domcontentloaded" });
  await editor.waitForSelector(".error, #canvas");
  const editorText = await editor.$eval("body", (el) => el.textContent);

  console.log(JSON.stringify({ id, selectedFormat, savedFormat, stored, filesText: filesText?.trim(), editorText: editorText?.trim() }, null, 2));
} finally {
  await browser.close();
}
