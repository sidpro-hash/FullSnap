/** Block size for a pixelated box. Large enough that normal text cannot be read back. */
export function pixelBlockSize(width: number, height: number): number {
  return Math.max(16, Math.round(Math.min(width, height) / 6));
}

/** Replaces every block of RGBA pixels with its average color, in place. */
export function pixelate(data: Uint8ClampedArray, width: number, height: number, block: number): void {
  for (let top = 0; top < height; top += block) {
    const bottom = Math.min(height, top + block);
    for (let left = 0; left < width; left += block) {
      const right = Math.min(width, left + block);
      let r = 0;
      let g = 0;
      let b = 0;
      for (let y = top; y < bottom; y += 1) {
        for (let i = (y * width + left) * 4; i < (y * width + right) * 4; i += 4) {
          r += data[i];
          g += data[i + 1];
          b += data[i + 2];
        }
      }
      const count = (bottom - top) * (right - left);
      r = Math.round(r / count);
      g = Math.round(g / count);
      b = Math.round(b / count);
      for (let y = top; y < bottom; y += 1) {
        for (let i = (y * width + left) * 4; i < (y * width + right) * 4; i += 4) {
          data[i] = r;
          data[i + 1] = g;
          data[i + 2] = b;
          data[i + 3] = 255;
        }
      }
    }
  }
}
