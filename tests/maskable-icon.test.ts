// Modified by Grok Video Studio contributors, 2026-12-10 — see CHANGES.md
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const size = 512;

function glyphBounds(filename: string) {
  const file = fileURLToPath(new URL(`../public/brand/${filename}`, import.meta.url));
  const pixels = execFileSync(process.env.FFMPEG || 'ffmpeg', [
    '-v', 'error', '-i', file, '-frames:v', '1', '-threads', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1',
  ], { maxBuffer: size * size * 4 + 4096 });
  assert.equal(pixels.length, size * size * 4);
  const background = pixels.readUInt32BE(0);
  let left = size;
  let right = -1;
  let radius = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const offset = (y * size + x) * 4;
      assert.equal(pixels[offset + 3], 255, 'The icon background must be opaque to the edge');
      if (pixels.readUInt32BE(offset) === background) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      radius = Math.max(radius, Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2));
    }
  }
  return { width: right - left + 1, radius };
}

test('maskable launcher icon has an opaque background and a padded glyph inside the 80% safe circle', () => {
  const normal = glyphBounds('icon-512.png');
  const maskable = glyphBounds('icon-maskable-512.png');
  assert.ok(maskable.width > 0 && maskable.width <= normal.width * 0.8 + 2);
  assert.ok(maskable.radius <= size * 0.4);
});
