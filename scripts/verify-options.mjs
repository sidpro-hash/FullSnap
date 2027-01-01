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
  args: ["--enable-unsafe-extension-debugging", "--no-first-run", "--no-default-browser-check"],
});

try {
  const session = await browser.target().createCDPSession();
  const loaded = await session.send("Extensions.loadUnpacked", { path: extensionPath });
  const id = loaded.id;
  const optionsUrl = `chrome-extension://${id}/options.html`;

  const page = await browser.newPage();
  await page.goto(optionsUrl, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#optionsForm");
  await new Promise((resolveWait) => setTimeout(resolveWait, 500));

  const initial = await page.evaluate(() => ({
    title: document.title,
    heading: document.querySelector("h1")?.textContent,
    imageFormat: document.querySelector('select[name="imageFormat"]')?.value,
    pdfPaper: document.querySelector('select[name="pdfPaper"]')?.value,
    downloadDirectory: document.querySelector('input[name="downloadDirectory"]')?.value,
    smartPdfSplit: document.querySelector('input[name="smartPdfSplit"]')?.checked,
    pdfUrlDate: document.querySelector('input[name="pdfUrlDate"]')?.checked,
    saveAs: document.querySelector('input[name="saveAs"]')?.checked,
    autoDownload: document.querySelector('input[name="autoDownload"]')?.checked,
    fitGoogleDocsCopy: document.querySelector('input[name="fitGoogleDocsCopy"]')?.checked,
  }));

  await page.select('select[name="imageFormat"]', "jpeg");
  await page.select('select[name="pdfPaper"]', "letter-landscape");
  await page.$eval('input[name="downloadDirectory"]', (el) => {
    el.value = "FullSnapShots";
  });
  await page.$eval('input[name="pdfUrlDate"]', (el) => {
    el.checked = true;
  });
  await page.click('button[type="submit"]');
  await page.waitForSelector("#saved:not([hidden])");

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#optionsForm");
  await new Promise((resolveWait) => setTimeout(resolveWait, 500));

  const persisted = await page.evaluate(() => ({
    imageFormat: document.querySelector('select[name="imageFormat"]')?.value,
    pdfPaper: document.querySelector('select[name="pdfPaper"]')?.value,
    downloadDirectory: document.querySelector('input[name="downloadDirectory"]')?.value,
    pdfUrlDate: document.querySelector('input[name="pdfUrlDate"]')?.checked,
  }));

  const stored = await page.evaluate(async () => {
    const api = globalThis.browser ?? globalThis.chrome;
    return api.storage.sync.get("fullsnap-options");
  });

  console.log(JSON.stringify({ id, optionsUrl, initial, persisted, stored }, null, 2));
} finally {
  await browser.close();
}
