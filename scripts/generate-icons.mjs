import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "public", "icons");
mkdirSync(outDir, { recursive: true });

function crc32(buf) {
  let crc = 0xffffffff;
  for (const byte of buf) {
    crc ^= byte;
    for (let i = 0; i < 8; i += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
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

function writePng(size, pixels) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    pixels.copy(raw, rowStart + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  writeFileSync(join(outDir, `icon${size}.png`), png);
}

function setPixel(pixels, size, x, y, r, g, b, a = 255) {
  if (x < 0 || y < 0 || x >= size || y >= size) return;
  const i = (y * size + x) * 4;
  pixels[i] = r;
  pixels[i + 1] = g;
  pixels[i + 2] = b;
  pixels[i + 3] = a;
}

function fillRect(pixels, size, x0, y0, x1, y1, color) {
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      setPixel(pixels, size, x, y, ...color);
    }
  }
}

function drawIcon(size) {
  const pixels = Buffer.alloc(size * size * 4);
  const radius = Math.max(2, Math.round(size * 0.18));
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = x < radius ? radius - x : x >= size - radius ? x - (size - radius - 1) : 0;
      const dy = y < radius ? radius - y : y >= size - radius ? y - (size - radius - 1) : 0;
      if (dx * dx + dy * dy <= radius * radius || (dx === 0 || dy === 0)) {
        setPixel(pixels, size, x, y, 15, 118, 110);
      }
    }
  }

  const pad = Math.round(size * 0.22);
  fillRect(pixels, size, pad, pad, size - pad, size - pad, [236, 253, 245, 255]);
  const inner = Math.max(1, Math.round(size * 0.06));
  fillRect(pixels, size, pad + inner, pad + inner, size - pad - inner, size - pad - inner, [15, 118, 110, 255]);

  const midY = Math.round(size * 0.5);
  const arrowW = Math.max(1, Math.round(size * 0.08));
  fillRect(pixels, size, Math.round(size * 0.46), Math.round(size * 0.3), Math.round(size * 0.46) + arrowW, Math.round(size * 0.7), [236, 253, 245, 255]);
  for (let i = 0; i < Math.round(size * 0.16); i += 1) {
    fillRect(
      pixels,
      size,
      Math.round(size * 0.5) - i,
      Math.round(size * 0.62) + i,
      Math.round(size * 0.5) + i + 1,
      Math.round(size * 0.62) + i + 1,
      [236, 253, 245, 255],
    );
  }
  fillRect(pixels, size, Math.round(size * 0.32), midY - inner, Math.round(size * 0.68), midY + inner, [45, 212, 191, 255]);
  return pixels;
}

for (const size of [16, 32, 48, 128]) {
  writePng(size, drawIcon(size));
}

console.log("Generated FullSnap icons");
