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
  defaultViewport: null,
  ignoreDefaultArgs: ["--disable-extensions"],
  args: [
    "--enable-unsafe-extension-debugging",
    "--no-first-run",
    "--no-default-browser-check",
    "--window-size=1280,900",
  ],
});

const session = await browser.target().createCDPSession();
const loaded = await session.send("Extensions.loadUnpacked", { path: extensionPath });
const page = await browser.newPage();
await page.goto(`chrome-extension://${loaded.id}/options.html`, { waitUntil: "domcontentloaded" });
await page.bringToFront();
console.log("options", `chrome-extension://${loaded.id}/options.html`);
await new Promise((resolveWait) => setTimeout(resolveWait, 90000));
await browser.close();
