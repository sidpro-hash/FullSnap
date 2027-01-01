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
  ignoreDefaultArgs: ["--disable-extensions"],
  args: [
    "--enable-unsafe-extension-debugging",
    "--no-first-run",
    "--no-default-browser-check",
  ],
});

try {
  const session = await browser.target().createCDPSession();
  const loaded = await session.send("Extensions.loadUnpacked", { path: extensionPath });
  console.log("loaded", loaded);

  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:8765/long-page.html", { waitUntil: "networkidle0" });

  const workerTarget = await browser.waitForTarget(
    (target) => target.type() === "service_worker" && target.url().includes("background.js"),
    { timeout: 15000 },
  );
  const extensionId = new URL(workerTarget.url()).host;
  console.log("extensionId", extensionId);

  await page.bringToFront();
  await page.keyboard.down("Alt");
  await page.keyboard.down("Shift");
  await page.keyboard.press("KeyP");
  await page.keyboard.up("Shift");
  await page.keyboard.up("Alt");

  const resultTarget = await browser.waitForTarget(
    (target) => target.url().includes(`chrome-extension://${extensionId}/result.html`),
    { timeout: 30000 },
  );
  const resultPage = await resultTarget.page();
  if (!resultPage) throw new Error("Result page did not open.");
  await resultPage.waitForSelector("#preview img", { timeout: 20000 });
  const title = await resultPage.$eval("#title", (el) => el.textContent);
  const meta = await resultPage.$eval("#meta", (el) => el.textContent);
  const errorHidden = await resultPage.$eval("#error", (el) => el.hidden);
  console.log(JSON.stringify({ title, meta, errorHidden }, null, 2));

  await resultPage.click("#editBtn");
  const editorTarget = await browser.waitForTarget(
    (target) => target.url().includes("editor.html"),
    { timeout: 15000 },
  );
  const editorPage = await editorTarget.page();
  if (!editorPage) throw new Error("Editor page did not open.");
  await editorPage.waitForSelector("#canvas", { timeout: 10000 });
  const canvasSize = await editorPage.$eval("#canvas", (el) => ({
    width: el.width,
    height: el.height,
  }));
  console.log("editorCanvas", canvasSize);

  const optionsPage = await browser.newPage();
  await optionsPage.goto(`chrome-extension://${extensionId}/options.html`, { waitUntil: "domcontentloaded" });
  await optionsPage.waitForSelector("#optionsForm");
  await optionsPage.select('select[name="imageFormat"]', "jpeg");
  await optionsPage.click('button[type="submit"]');
  await optionsPage.waitForSelector("#saved:not([hidden])");
  console.log("optionsSaved", true);
} catch (error) {
  console.error("targets", browser.targets().map((target) => `${target.type()} ${target.url()}`));
  throw error;
} finally {
  await browser.close();
}
