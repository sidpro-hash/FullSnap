import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const extensionPath = resolve("dist/chrome");
const profile = resolve("tmp-chrome-profile");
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
console.log("loaded", loaded);

const page = await browser.newPage();
await page.goto("http://127.0.0.1:8765/long-page.html", { waitUntil: "networkidle0" });
await page.bringToFront();
console.log("ready", loaded.id);
console.log("targets", browser.targets().map((target) => `${target.type()} ${target.url()}`));

await new Promise((resolveWait) => setTimeout(resolveWait, 120000));
await browser.close();
