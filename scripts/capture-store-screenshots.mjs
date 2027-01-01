import puppeteer from "puppeteer-core";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { deflateSync, inflateSync } from "node:zlib";

const extensionPath = resolve("dist/chrome");
const profile = resolve("tmp-store-profile");
const outDir = resolve("store/chrome");
mkdirSync(outDir, { recursive: true });
rmSync(profile, { recursive: true, force: true });
mkdirSync(profile, { recursive: true });

function crc32(buf) {
  let crc = 0xffffffff;
  for (const byte of buf) {
    crc ^= byte;
    for (let i = 0; i < 8; i += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function pngToRgb(buffer) {
  if (buffer[0] !== 137) throw new Error("Not a PNG");
  let offset = 8;
  let width = 0;
  let height = 0;
  let colorType = 0;
  const idat = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString();
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      colorType = data[9];
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset += 12 + length;
  }
  const inflated = inflateSync(Buffer.concat(idat));
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : 0;
  if (!bpp) throw new Error(`Unsupported PNG color type ${colorType}`);
  const stride = width * bpp;
  const rgba = Buffer.alloc(width * height * 4);
  let src = 0;
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y += 1) {
    const filter = inflated[src];
    src += 1;
    const row = Buffer.from(inflated.subarray(src, src + stride));
    src += stride;
    for (let i = 0; i < stride; i += 1) {
      const left = i >= bpp ? row[i - bpp] : 0;
      const up = prev[i];
      const upLeft = i >= bpp ? prev[i - bpp] : 0;
      if (filter === 1) row[i] = (row[i] + left) & 255;
      else if (filter === 2) row[i] = (row[i] + up) & 255;
      else if (filter === 3) row[i] = (row[i] + Math.floor((left + up) / 2)) & 255;
      else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        const pr = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
        row[i] = (row[i] + pr) & 255;
      }
    }
    for (let x = 0; x < width; x += 1) {
      const di = (y * width + x) * 4;
      const si = x * bpp;
      rgba[di] = row[si];
      rgba[di + 1] = row[si + 1];
      rgba[di + 2] = row[si + 2];
      rgba[di + 3] = bpp === 4 ? row[si + 3] : 255;
    }
    prev = row;
  }
  return { width, height, rgba };
}

function writeRgbPng(path, width, height, rgba) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 3 + 1);
    raw[row] = 0;
    for (let x = 0; x < width; x += 1) {
      const si = (y * width + x) * 4;
      const di = row + 1 + x * 3;
      const alpha = rgba[si + 3] / 255;
      raw[di] = Math.round(rgba[si] * alpha + 255 * (1 - alpha));
      raw[di + 1] = Math.round(rgba[si + 1] * alpha + 255 * (1 - alpha));
      raw[di + 2] = Math.round(rgba[si + 2] * alpha + 255 * (1 - alpha));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  writeFileSync(
    path,
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", ihdr),
      chunk("IDAT", deflateSync(raw)),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
}

function fitToStore(buffer, dest) {
  const { width, height, rgba } = pngToRgb(buffer);
  const targetW = 1280;
  const targetH = 800;
  const out = Buffer.alloc(targetW * targetH * 4, 255);
  const scale = Math.min(targetW / width, targetH / height);
  const drawW = Math.round(width * scale);
  const drawH = Math.round(height * scale);
  const ox = Math.floor((targetW - drawW) / 2);
  const oy = Math.floor((targetH - drawH) / 2);
  for (let y = 0; y < drawH; y += 1) {
    const sy = Math.min(height - 1, Math.floor(y / scale));
    for (let x = 0; x < drawW; x += 1) {
      const sx = Math.min(width - 1, Math.floor(x / scale));
      const si = (sy * width + sx) * 4;
      const di = ((oy + y) * targetW + (ox + x)) * 4;
      out[di] = rgba[si];
      out[di + 1] = rgba[si + 1];
      out[di + 2] = rgba[si + 2];
      out[di + 3] = rgba[si + 3];
    }
  }
  writeRgbPng(dest, targetW, targetH, out);
}

const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: false,
  userDataDir: profile,
  defaultViewport: { width: 1280, height: 800 },
  ignoreDefaultArgs: ["--disable-extensions"],
  args: ["--enable-unsafe-extension-debugging", "--no-first-run", "--no-default-browser-check", "--window-size=1280,860"],
});

try {
  const session = await browser.target().createCDPSession();
  const loaded = await session.send("Extensions.loadUnpacked", { path: extensionPath });
  const id = loaded.id;
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  await page.goto(`chrome-extension://${id}/options.html`, { waitUntil: "networkidle0" });

  const captureId = "store-demo";
  await page.evaluate(async (captureId) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1100;
    canvas.height = 1800;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#0f766e";
    ctx.fillRect(0, 0, canvas.width, 72);
    ctx.fillStyle = "#ecfdf5";
    ctx.font = "28px Segoe UI";
    ctx.fillText("FullSnap sample page", 32, 46);
    const sections = [
      ["Overview", "A full-page capture of this article."],
      ["Features", "Download PNG, JPEG, or PDF after capture."],
      ["Editor", "Crop, annotate, blur, and add stickers."],
      ["Export", "Add the page URL and capture date."],
    ];
    sections.forEach((section, index) => {
      const y = 120 + index * 400;
      ctx.fillStyle = index % 2 ? "#f4f7f7" : "#ffffff";
      ctx.fillRect(0, y, canvas.width, 400);
      ctx.fillStyle = "#12211f";
      ctx.font = "36px Segoe UI";
      ctx.fillText(section[0], 40, y + 70);
      ctx.fillStyle = "#5b6b68";
      ctx.font = "22px Segoe UI";
      ctx.fillText(section[1], 40, y + 120);
      ctx.fillStyle = "#d7e2df";
      ctx.fillRect(40, y + 160, 640, 18);
      ctx.fillRect(40, y + 196, 520, 18);
      ctx.fillRect(40, y + 232, 580, 18);
    });
    const blob = await new Promise((resolveBlob) => canvas.toBlob(resolveBlob, "image/png"));
    await new Promise((resolveDb, rejectDb) => {
      const request = indexedDB.open("fullsnap", 2);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("captures")) db.createObjectStore("captures", { keyPath: "id" });
        if (!db.objectStoreNames.contains("jobs")) db.createObjectStore("jobs", { keyPath: "id" });
      };
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("captures", "readwrite");
        tx.objectStore("captures").put({
          id: captureId,
          createdAt: Date.now(),
          url: "https://example.com/article",
          title: "FullSnap sample page",
          width: canvas.width,
          height: canvas.height,
          mimeType: "image/png",
          blob,
        });
        tx.oncomplete = () => {
          db.close();
          resolveDb();
        };
        tx.onerror = () => rejectDb(tx.error);
      };
      request.onerror = () => rejectDb(request.error);
    });
  }, captureId);

  const shots = [
    ["screenshot-result-1280x800.png", `chrome-extension://${id}/result.html?id=${captureId}`, "#preview img"],
    ["screenshot-editor-1280x800.png", `chrome-extension://${id}/editor.html?id=${captureId}`, "#canvas"],
    ["screenshot-options-1280x800.png", `chrome-extension://${id}/options.html`, "#optionsForm"],
  ];

  for (const [filename, url, selector] of shots) {
    await page.goto(url, { waitUntil: "networkidle0" });
    await page.waitForSelector(selector, { timeout: 15000 });
    if (filename.includes("editor")) {
      await page.click("#shapesBtn");
      await page.click('[data-tool="rect"]');
      const canvas = await page.$("#canvas");
      const box = await canvas.boundingBox();
      if (box) {
        await page.mouse.move(box.x + 20, box.y + 130);
        await page.mouse.down();
        await page.mouse.move(box.x + 340, box.y + 228);
        await page.mouse.up();
        await page.keyboard.press("x");
        await page.mouse.move(box.x + 30, box.y + 245);
        await page.mouse.down();
        await page.mouse.move(box.x + 420, box.y + 305);
        await page.mouse.up();
      }
    }
    const raw = await page.screenshot({ type: "png" });
    fitToStore(Buffer.from(raw), resolve(outDir, filename));
    console.log("wrote", filename);
  }
} finally {
  await browser.close();
}
