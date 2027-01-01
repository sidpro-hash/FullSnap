// Checks a built dist/chrome in real Chrome: capture, page restore, large pages, blur, and downloads.
// Uses a temporary profile and download folder. Run `npm run build:chrome` first.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import puppeteer from "puppeteer-core";

const STRIPES = "background:repeating-linear-gradient(90deg,#f00 0 4px,#00f 4px 8px)";
const HEADER = '<header id="h" style="position:fixed;top:0;left:0;right:0;height:40px;background:#0a0">Header</header>';
const pageHtml = (height, script = "") =>
  `<!doctype html><title>FullSnap check</title><body style="margin:0;${STRIPES}">${HEADER}` +
  `<div id="c" style="height:${height}px"></div><script>${script}</script>`;
const PAGES = {
  "/short": pageHtml(1500),
  "/photo": pageHtml(
    1500,
    `const v=document.createElement("canvas");v.width=1100;v.height=1400;const x=v.getContext("2d"),d=x.createImageData(1100,1400);for(let i=0;i<d.data.length;i++)d.data[i]=i%4===3?255:(i/9000+Math.random()*60)&255;x.putImageData(d,0,0);c.append(v)`,
  ),
  // Grows once, only after the bottom has been reached.
  "/grow": pageHtml(
    2500,
    `let done=false;addEventListener("scroll",()=>{if(!done&&scrollY+innerHeight>=document.documentElement.scrollHeight-2){done=true;setTimeout(()=>{c.style.height="6000px"},300)}})`,
  ),
  "/endless": pageHtml(
    3000,
    `addEventListener("scroll",()=>{if(scrollY+innerHeight*2>=c.offsetHeight)c.style.height=c.offsetHeight+4000+"px"})`,
  ),
};

const temp = mkdtempSync(join(tmpdir(), "fullsnap-check-"));
const downloads = join(temp, "downloads");
mkdirSync(downloads);
mkdirSync(join(temp, "profile", "Default"), { recursive: true });
writeFileSync(
  join(temp, "profile", "Default", "Preferences"),
  JSON.stringify({ download: { default_directory: downloads, prompt_for_download: false } }),
);

const server = createServer((req, res) => {
  res.writeHead(PAGES[req.url] ? 200 : 404, { "content-type": "text/html" });
  res.end(PAGES[req.url] ?? "");
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: false,
  userDataDir: join(temp, "profile"),
  enableExtensions: true,
  defaultViewport: null,
  args: ["--window-size=1200,1000", "--no-first-run", "--no-default-browser-check"],
});

let failed = 0;
function check(name, ok, detail) {
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail === undefined ? "" : `  (${detail})`}`);
}
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

try {
  const extension = await browser.installExtension(resolve("dist/chrome"));
  const { id } = extension;
  // A click sent before the worker has started is lost.
  const workerTarget = await browser.waitForTarget((t) => t.type() === "service_worker" && t.url().includes(id), { timeout: 15000 });
  await (await workerTarget.worker()).evaluate(() => chrome.action.onClicked.hasListeners());

  async function capture(path, resultPage, timeout) {
    const page = await browser.newPage();
    await page.goto(base + path);
    await page.bringToFront();
    await page.triggerExtensionAction(extension);
    const target = await browser.waitForTarget(
      (t) => t.type() === "page" && t.url().includes(`${id}/${resultPage}`) && !seen.has(t),
      { timeout },
    );
    seen.add(target);
    return { page, result: resultPage === "result.html" ? await target.page() : null };
  }
  const seen = new Set();

  async function waitForDownloads(page, count) {
    for (let i = 0; i < 60; i += 1) {
      const items = await page.evaluate(() => chrome.downloads.search({}));
      if (items.length >= count && items.every((item) => item.state === "complete")) return items;
      await wait(500);
    }
    throw new Error(`Expected ${count} finished downloads.`);
  }

  // 1.1: progress badge, cancel, double-click, switching tabs
  const worker = await workerTarget.worker();
  const badge = () => worker.evaluate(() => chrome.action.getBadgeText({}));
  const resultTabs = () => browser.targets().filter((t) => t.type() === "page" && t.url().includes(`${id}/result.html`)).length;
  async function untilIdle(timeout = 20000) {
    const texts = new Set();
    for (const end = Date.now() + timeout; Date.now() < end; await wait(100)) {
      const text = await badge();
      if (!text) return [...texts];
      texts.add(text);
    }
    throw new Error("The badge was not cleared.");
  }
  async function openPage(path) {
    const page = await browser.newPage();
    await page.goto(base + path);
    await page.bringToFront();
    return page;
  }
  const pageState = (page) =>
    page.evaluate(() => ({ scroll: scrollY, header: getComputedStyle(h).visibility, style: !!document.getElementById("fullsnap-capture-style") }));
  const restored = (state) => state.scroll === 100 && state.header === "visible" && !state.style;

  for (const [name, cancel] of [
    ["Esc", (page) => page.keyboard.press("Escape")],
    ["a second click", (page) => page.triggerExtensionAction(extension)],
  ]) {
    const page = await openPage("/endless");
    await page.evaluate(() => scrollTo(0, 100));
    await page.triggerExtensionAction(extension);
    await wait(3000);
    const during = await badge();
    await cancel(page);
    await untilIdle();
    const state = await pageState(page);
    check(`1.1 ${name} cancels and restores the page`, /^\d+%$/.test(during) && restored(state) && resultTabs() === 0, `badge ${during}, ${JSON.stringify(state)}`);
    await page.close();
  }

  const switched = await openPage("/endless");
  await switched.triggerExtensionAction(extension);
  await wait(2500);
  const other = await openPage("/short");
  const stopped = await browser.waitForTarget((t) => t.type() === "page" && t.url().includes("result.html?error="), { timeout: 8000 });
  check("1.1 switching tabs stops with a message", decodeURIComponent(stopped.url()).includes("switched tabs"));
  await untilIdle();
  await (await stopped.page()).close();
  await switched.close();
  await other.close();

  const twice = await openPage("/short");
  await twice.triggerExtensionAction(extension);
  await twice.triggerExtensionAction(extension);
  const texts = await untilIdle();
  await wait(1500);
  check("1.1 double-click makes one capture", resultTabs() === 1, `${resultTabs()} result tab, badge ${texts.join(" ")}`);
  for (const target of browser.targets()) {
    if (target.type() === "page" && target.url().includes(`${id}/result.html`)) await (await target.page()).close();
  }
  await twice.close();

  // 1.1: visible area, selected area, delayed. The browser's own menu cannot be clicked from here, so an
  // icon click grants access to the page and the menu event is then sent straight to the extension.
  const modes = await openPage("/short");
  await modes.triggerExtensionAction(extension);
  await wait(400);
  await modes.keyboard.press("Escape");
  await untilIdle();
  const choose = (menuItemId) =>
    worker.evaluate(async (item) => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      chrome.contextMenus.onClicked.dispatch({ menuItemId: item }, tab);
    }, menuItemId);
  async function nextResult() {
    const target = await browser.waitForTarget(
      (t) => t.type() === "page" && t.url().includes(`${id}/result.html`) && !seen.has(t),
      { timeout: 15000 },
    );
    seen.add(target);
    const page = await target.page();
    await page.waitForSelector("#preview img, #error:not([hidden])", { timeout: 15000 });
    const shot = await page.evaluate(async () => {
      const img = document.querySelector("#preview img");
      if (!img) return { error: document.querySelector("#error").textContent };
      await img.decode();
      const canvas = new OffscreenCanvas(img.naturalWidth, img.naturalHeight);
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let pure = 0;
      for (let i = 0; i < data.length; i += 4) {
        const color = `${data[i]},${data[i + 1]},${data[i + 2]}`;
        if (color === "255,0,0" || color === "0,0,255") pure += 1;
      }
      const middle = (Math.floor(canvas.height / 2) * canvas.width + Math.floor(canvas.width / 2)) * 4;
      return { width: canvas.width, height: canvas.height, pure: pure / (data.length / 4), middle: [...data.slice(middle, middle + 3)].join() };
    });
    await page.close();
    await modes.bringToFront();
    return shot;
  }
  const near = (a, b) => Math.abs(a - b) <= 1;
  const viewport = await modes.evaluate(() => ({
    width: document.documentElement.clientWidth,
    height: innerHeight,
    scale: devicePixelRatio,
  }));

  await choose("visible");
  const visible = await nextResult();
  check(
    "1.1 visible area matches the window",
    near(visible.width, viewport.width * viewport.scale) && near(visible.height, viewport.height * viewport.scale),
    JSON.stringify(visible),
  );

  await choose("region");
  await modes.waitForSelector("#fullsnap-select", { timeout: 5000 });
  await modes.keyboard.press("Escape");
  await wait(300);
  check("1.1 Esc closes the area selection", (await modes.$("#fullsnap-select")) === null);

  await choose("region");
  await modes.waitForSelector("#fullsnap-select", { timeout: 5000 });
  await modes.mouse.move(500, 400);
  await modes.mouse.down();
  await modes.mouse.move(300, 300, { steps: 5 });
  await modes.screenshot({ path: join(temp, "select.png") });
  await modes.mouse.move(260, 280, { steps: 2 });
  await modes.mouse.up();
  const region = await nextResult();
  check(
    "1.1 selected area is captured without the overlay",
    near(region.width, 240 * viewport.scale) && near(region.height, 120 * viewport.scale) && region.pure > 0.7,
    JSON.stringify(region),
  );

  await choose("delayed");
  await wait(1200);
  const count = await badge();
  // Shown only after the countdown has started, like a menu the user opens.
  await modes.evaluate(() => {
    document.body.insertAdjacentHTML("beforeend", '<div id="late" style="position:fixed;inset:0;background:rgb(1,200,3)"></div>');
  });
  const delayed = await nextResult();
  check("1.1 delayed capture shows what appeared during the wait", delayed.middle === "1,200,3" && /^[123]$/.test(count), `badge ${count}, ${delayed.middle}`);
  await choose("delayed");
  await wait(1200);
  await modes.keyboard.press("Escape");
  await untilIdle();
  await wait(500);
  check("1.1 Esc cancels the countdown", resultTabs() === 0);
  await modes.close();

  // F1, F2
  const grow = await capture("/grow", "result.html", 60000);
  await grow.result.waitForSelector("#preview img", { timeout: 30000 });
  await wait(500);
  const header = await grow.page.$eval("#h", (el) => getComputedStyle(el).visibility);
  check("F1 header is visible after capture", header === "visible", header);
  const scan = await grow.result.evaluate(async () => {
    const img = document.querySelector("#preview img");
    await img.decode();
    const canvas = new OffscreenCanvas(img.naturalWidth, img.naturalHeight);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const column = ctx.getImageData(Math.floor(canvas.width / 2), 0, 1, canvas.height).data;
    let white = 0;
    for (let i = 0; i < column.length; i += 4) {
      if (column[i] > 240 && column[i + 1] > 240 && column[i + 2] > 240) white += 1;
    }
    return { white, height: canvas.height, scale: devicePixelRatio };
  });
  check("F2 page grew during capture", scan.height >= 5990 * scan.scale, `${scan.height}px`);
  check("F2 no blank rows", scan.white === 0, `${scan.white} blank`);

  // F4
  const cdp = await grow.result.createCDPSession();
  await cdp.send("Emulation.setLocaleOverride", { locale: "ko-KR" });
  await grow.result.evaluate(() => chrome.storage.sync.set({ "fullsnap-options": { pdfUrlDate: true } }));
  await grow.result.reload();
  await grow.result.waitForSelector("#preview img");
  const koreanDate = await grow.result.evaluate(() => new Date().toLocaleString());
  await grow.result.click("#downloadPdf");
  let items = await waitForDownloads(grow.result, 1);
  const pdf = items.find((item) => item.filename.endsWith(".pdf"));
  check("F4 PDF exports with a Korean date", /[^\x00-\x7f]/.test(koreanDate) && pdf?.fileSize > 1000, koreanDate);

  // F6
  await grow.result.bringToFront();
  await grow.result.click("#editBtn");
  await grow.result.waitForFunction(() => location.pathname.endsWith("editor.html") && document.querySelector("#canvas").height > 1000);
  const box = await grow.result.$eval("#canvas", (el) => {
    const rect = el.getBoundingClientRect();
    return { left: rect.left, top: rect.top, zoom: rect.width / el.width };
  });
  await grow.result.keyboard.press("b");
  // Starts at the image's left edge, where there is nothing further left to sample.
  await grow.result.mouse.move(box.left, box.top + 200);
  await grow.result.mouse.down();
  await grow.result.mouse.move(box.left + 300, box.top + 400, { steps: 4 });
  await grow.result.mouse.up();
  const blur = await grow.result.evaluate(({ zoom }) => {
    const canvas = document.querySelector("#canvas");
    const left = 0;
    const top = Math.ceil(200 / zoom) + 1;
    const width = Math.floor(300 / zoom) - 2;
    const height = Math.floor(200 / zoom) - 3;
    const ctx = canvas.getContext("2d");
    const contrast = (x, y, w, h) => {
      const data = ctx.getImageData(x, y, w, h).data;
      let max = 0;
      for (let row = 0; row < h; row += 1) {
        for (let col = 1; col < w; col += 1) {
          const i = (row * w + col) * 4;
          max = Math.max(max, Math.abs(data[i] - data[i - 4]));
        }
      }
      return max;
    };
    return { inside: contrast(left, top, width, height), outside: contrast(left, top + height + 20, width, 50) };
  }, box);
  check("F6 no sharp content inside the blur", blur.inside < 40 && blur.outside > 200, JSON.stringify(blur));
  await grow.result.screenshot({ path: join(temp, "editor-blur.png") });

  // F7
  await grow.result.click("#downloadBtn");
  items = await waitForDownloads(grow.result, 2);
  const folders = items.map((item) => relative(downloads, item.filename));
  check("F7 editor download uses the folder option", folders.every((name) => name.startsWith("FullSnap")), folders.join(", "));

  // 1.1: redact, pixelate, editor copy and PDF, file names, smaller PDFs
  const editor = grow.result;
  const drawBox = async (key, top) => {
    await editor.keyboard.press(key);
    await editor.mouse.move(box.left + 350, box.top + top);
    await editor.mouse.down();
    await editor.mouse.move(box.left + 550, box.top + top + 100, { steps: 4 });
    await editor.mouse.up();
  };
  await drawBox("x", 120);
  await drawBox("m", 300);
  const hidden = await editor.evaluate((zoom) => {
    const ctx = document.querySelector("#canvas").getContext("2d");
    const read = (top) => {
      const w = Math.floor(200 / zoom) - 2;
      const h = Math.floor(100 / zoom) - 2;
      const data = ctx.getImageData(Math.ceil(350 / zoom) + 1, Math.ceil(top / zoom) + 1, w, h).data;
      let changes = 0;
      let brightest = 0;
      for (let i = 0; i < data.length; i += 4) {
        brightest = Math.max(brightest, data[i], data[i + 1], data[i + 2]);
        if (i >= 4 && i < w * 4 && (data[i] !== data[i - 4] || data[i + 2] !== data[i - 2])) changes += 1;
      }
      return { brightest, changes, w };
    };
    return { redact: read(120), pixelate: read(300) };
  }, box.zoom);
  check("1.1 redact is solid black", hidden.redact.brightest === 0);
  check("1.1 pixelate leaves only large blocks", hidden.pixelate.changes <= hidden.pixelate.w / 16 + 1, JSON.stringify(hidden.pixelate));
  await editor.screenshot({ path: join(temp, "editor-tools.png") });

  await editor.bringToFront();
  await editor.click("#copyBtn");
  await editor.waitForFunction(() => /^Copied/.test(document.querySelector("#exportStatus").textContent), { timeout: 20000 });
  const pasted = await editor.evaluate(async (zoom) => {
    const [item] = await navigator.clipboard.read();
    const bitmap = await createImageBitmap(await item.getType("image/png"));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(bitmap, 0, 0);
    const source = document.querySelector("#canvas");
    return {
      sameSize: bitmap.width === source.width && bitmap.height === source.height,
      redacted: [...ctx.getImageData(Math.round(450 / zoom), Math.round(170 / zoom), 1, 1).data],
    };
  }, box.zoom);
  check("1.1 editor copy includes the edits", pasted.sameSize && pasted.redacted.join() === "0,0,0,255", JSON.stringify(pasted));

  await editor.evaluate(() => chrome.storage.sync.set({ "fullsnap-options": { filenameTemplate: "{title} {date}" } }));
  await editor.click("#pdfBtn");
  items = await waitForDownloads(editor, 3);
  const flatPdf = items.find((item) => /FullSnap check \d{8}\.pdf$/.test(item.filename));
  check("1.1 editor PDF uses the file name template", Boolean(flatPdf), items.map((item) => relative(downloads, item.filename)).join(", "));
  check("1.1 flat pages stay lossless in PDFs", flatPdf && !readFileSync(flatPdf.filename).includes("DCTDecode"));

  const photo = await capture("/photo", "result.html", 60000);
  await photo.result.waitForSelector("#preview img", { timeout: 30000 });
  await photo.result.click("#downloadPdf");
  items = await waitForDownloads(photo.result, 4);
  await photo.result.evaluate(() => chrome.storage.sync.set({ "fullsnap-options": { filenameTemplate: "lossless", smallerPdfs: false } }));
  await photo.result.reload();
  await photo.result.waitForSelector("#preview img");
  await photo.result.click("#downloadPdf");
  items = await waitForDownloads(photo.result, 5);
  const lossless = items.find((item) => item.filename.endsWith("lossless.pdf"));
  const smaller = items.find((item) => /check \d{8} \(1\)\.pdf$/.test(item.filename));
  check(
    "1.1 photo pages make smaller PDFs",
    smaller && lossless && smaller.fileSize < lossless.fileSize * 0.8 && readFileSync(smaller.filename).includes("DCTDecode"),
    `${Math.round(smaller?.fileSize / 1024)}KB instead of ${Math.round(lossless?.fileSize / 1024)}KB`,
  );

  const settings = await browser.newPage();
  await settings.goto(`chrome-extension://${id}/options.html`);
  await settings.waitForFunction(() => document.querySelector("#filenamePreview").textContent);
  await settings.$eval('[name="jpegQuality"]', (el) => {
    el.value = "70";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settings.$eval('[name="filenameTemplate"]', (el) => {
    el.value = "{site} {title}";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const hint = await settings.$eval("#filenamePreview", (el) => el.textContent);
  await settings.click('button[type="submit"]');
  await settings.waitForSelector("#saved:not([hidden])");
  const stored = await settings.evaluate(async () => (await chrome.storage.sync.get("fullsnap-options"))["fullsnap-options"]);
  check(
    "1.1 options save quality and file name",
    stored.jpegQuality === 0.7 && stored.filenameTemplate === "{site} {title}" && hint === "example.com Today's news.png",
    hint,
  );
  await settings.screenshot({ path: join(temp, "options.png"), fullPage: true });
  await settings.evaluate(() => chrome.storage.sync.clear());
  await settings.close();
  const before = items.length;

  // F3, F5
  const started = Date.now();
  const endless = await capture("/endless", "result.html", 240000);
  await endless.result.waitForSelector("#preview img", { timeout: 60000 });
  const meta = await endless.result.$eval("#meta", (el) => el.textContent);
  check("F3 endless page stops and says so", meta.includes("stopped early"), `${Math.round((Date.now() - started) / 1000)}s, ${meta}`);
  const partCount = await endless.result.$$eval("#preview img", (list) => list.length);
  await endless.result.bringToFront();
  await endless.result.click("#copyBtn");
  await endless.result.waitForFunction(() => document.querySelector("#meta").textContent.includes("copied"), { timeout: 30000 });
  const copied = await endless.result.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const bitmap = await createImageBitmap(await item.getType("image/png"));
    return { width: bitmap.width, height: bitmap.height };
  }).catch((error) => ({ error: error.message }));
  const [, w, h] = meta.match(/(\d+)×(\d+)px/).map(Number);
  check(
    "F5 copy includes the whole page",
    Math.abs(copied.height / copied.width / (h / w) - 1) < 0.01,
    JSON.stringify(copied),
  );
  await endless.result.click("#editBtn");
  await endless.result.waitForFunction(() => document.querySelector("#partSelect")?.options.length > 0, { timeout: 30000 });
  const options = await endless.result.$$eval("#partSelect option", (list) => list.length);
  check("F5 editor offers every part", partCount > 1 && options === partCount, `${options} of ${partCount}`);
  await endless.result.click("#downloadBtn");
  items = await waitForDownloads(endless.result, before + partCount);
  check("F5 editor downloads every part", items.filter((item) => /-part\d+of\d+/.test(item.filename)).length === partCount);

  // F8
  const manifest = JSON.parse(readFileSync("dist/chrome/manifest.json", "utf8"));
  await endless.result.evaluate(() => chrome.storage.sync.set({ "fullsnap-options": { autoDownload: true } }));
  await capture("/short", "download.html", 60000);
  items = await waitForDownloads(endless.result, before + partCount + 1);
  check(
    "F8 auto-download works without the offscreen permission",
    !manifest.permissions.includes("offscreen") && items.every((item) => existsSync(item.filename) && item.fileSize > 0),
  );
} catch (error) {
  failed += 1;
  console.error("ERROR", error);
} finally {
  await browser.close();
  server.close();
  if (process.env.KEEP_TEMP) console.log(`Kept ${temp}`);
  else rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
console.log(failed ? `${failed} check(s) failed` : "All checks passed");
process.exitCode = failed ? 1 : 0;
