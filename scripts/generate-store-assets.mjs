import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const outDir = join(dirname(fileURLToPath(import.meta.url)), "..", "store", "chrome");
mkdirSync(outDir, { recursive: true });

const TEAL = [15, 118, 110];
const INK = [18, 33, 31];
const MINT = [236, 253, 245];
const WHITE = [255, 255, 255];
const PAPER = [244, 247, 247];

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

function writeRgbPng(path, width, height, paint) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 3 + 1);
    raw[row] = 0;
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = paint(x, y);
      const i = row + 1 + x * 3;
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  writeFileSync(path, png);
}

function fill(pixels, width, x0, y0, x1, y1, color) {
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) pixels[y * width + x] = color;
  }
}

function rounded(width, height, radius, color) {
  const pixels = new Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const dx = x < radius ? radius - x : x >= width - radius ? x - (width - radius - 1) : 0;
      const dy = y < radius ? radius - y : y >= height - radius ? y - (height - radius - 1) : 0;
      pixels[y * width + x] = dx * dx + dy * dy <= radius * radius ? color : WHITE;
    }
  }
  return pixels;
}

function icon128() {
  const pixels = rounded(128, 128, 24, TEAL);
  fill(pixels, 128, 28, 28, 100, 100, MINT);
  fill(pixels, 128, 36, 36, 92, 92, TEAL);
  fill(pixels, 128, 58, 40, 70, 88, MINT);
  fill(pixels, 128, 46, 78, 82, 86, [45, 212, 191]);
  return (x, y) => pixels[y * 128 + x];
}

function screenshot() {
  const w = 1280;
  const h = 800;
  const pixels = new Array(w * h).fill(PAPER);
  fill(pixels, w, 0, 0, w, 72, INK);
  fill(pixels, w, 24, 20, 56, 52, TEAL);
  fill(pixels, w, 0, 96, 260, h, WHITE);
  fill(pixels, w, 284, 120, 1232, 760, WHITE);
  fill(pixels, w, 308, 148, 1208, 212, TEAL);
  fill(pixels, w, 308, 248, 620, 292, [226, 232, 240]);
  fill(pixels, w, 308, 320, 980, 360, [226, 232, 240]);
  fill(pixels, w, 308, 390, 760, 620, [236, 253, 245]);
  fill(pixels, w, 820, 420, 980, 560, [254, 226, 226]);
  return (x, y) => pixels[y * w + x];
}

function tile(width, height) {
  const pixels = new Array(width * height).fill(TEAL);
  const margin = Math.round(width * 0.08);
  fill(pixels, width, margin, margin, width - margin, height - margin, MINT);
  fill(pixels, width, margin + 16, margin + 16, width - margin - 16, height - margin - 16, TEAL);
  return (x, y) => pixels[y * width + x];
}

writeRgbPng(join(outDir, "store-icon-128.png"), 128, 128, icon128());
writeRgbPng(join(outDir, "screenshot-1280x800.png"), 1280, 800, screenshot());
writeRgbPng(join(outDir, "small-promo-440x280.png"), 440, 280, tile(440, 280));
writeRgbPng(join(outDir, "marquee-1400x560.png"), 1400, 560, tile(1400, 560));
console.log("Wrote store assets to", outDir);
