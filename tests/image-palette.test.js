const assert = require("node:assert/strict");
const { test } = require("node:test");
const { analyzeBitmapPalette, contrastRatio, hexToRgb } = require("../electron/image-palette");

function createBitmap(width, height, colors) {
  const bitmap = Buffer.alloc(width * height * 4);
  const total = width * height;
  let pixel = 0;
  for (const { color, ratio } of colors) {
    const count = Math.min(total - pixel, Math.round(total * ratio));
    for (let index = 0; index < count; index += 1) {
      const offset = (pixel + index) * 4;
      bitmap[offset] = color.b;
      bitmap[offset + 1] = color.g;
      bitmap[offset + 2] = color.r;
      bitmap[offset + 3] = color.a ?? 255;
    }
    pixel += count;
  }
  while (pixel < total) {
    const offset = pixel * 4;
    const color = colors[0].color;
    bitmap[offset] = color.b;
    bitmap[offset + 1] = color.g;
    bitmap[offset + 2] = color.r;
    bitmap[offset + 3] = color.a ?? 255;
    pixel += 1;
  }
  return bitmap;
}

test("derives a readable light palette from a rose image", () => {
  const bitmap = createBitmap(80, 50, [
    { color: { r: 249, g: 222, b: 229 }, ratio: 0.72 },
    { color: { r: 232, g: 111, b: 146 }, ratio: 0.28 },
  ]);
  const result = analyzeBitmapPalette(bitmap, 80, 50);

  assert.equal(result.appearance, "light");
  for (const key of ["background", "panel", "panelAlt", "accent", "accentAlt", "secondary", "highlight", "text", "muted", "line"]) {
    assert.match(result.palette[key], /^#[0-9A-F]{6}$/);
  }
  const accent = hexToRgb(result.palette.accent);
  assert.ok(accent.r > accent.g && accent.r > accent.b, "accent should retain the rose hue");
  assert.ok(contrastRatio(result.palette.text, result.palette.background) >= 7);
  assert.ok(result.diagnostics.sampledPixels > 0);
});

test("derives a readable dark palette from a dark cyan image", () => {
  const bitmap = createBitmap(80, 50, [
    { color: { r: 10, g: 29, b: 49 }, ratio: 0.76 },
    { color: { r: 38, g: 202, b: 194 }, ratio: 0.24 },
  ]);
  const result = analyzeBitmapPalette(bitmap, 80, 50);

  assert.equal(result.appearance, "dark");
  const accent = hexToRgb(result.palette.accent);
  assert.ok(accent.g > accent.r && accent.b > accent.r, "accent should retain the cyan hue");
  assert.ok(contrastRatio(result.palette.text, result.palette.background) >= 7);
  assert.ok(contrastRatio(result.palette.muted, result.palette.background) >= 3);
});

test("keeps a vivid blossom-and-cyan illustration light instead of muddy", () => {
  const bitmap = createBitmap(100, 60, [
    { color: { r: 224, g: 175, b: 184 }, ratio: 0.55 },
    { color: { r: 53, g: 122, b: 146 }, ratio: 0.25 },
    { color: { r: 53, g: 46, b: 67 }, ratio: 0.20 },
  ]);
  const result = analyzeBitmapPalette(bitmap, 100, 60);

  assert.equal(result.appearance, "light");
  assert.equal(result.diagnostics.appearanceSource, "bright-dominant");
  const accent = hexToRgb(result.palette.accent);
  const accentAlt = hexToRgb(result.palette.accentAlt);
  assert.ok(accent.r > accent.b, "accent should retain the blossom hue");
  assert.ok(accentAlt.b > accentAlt.r, "secondary accent should retain the cyan hue");
  assert.ok(contrastRatio(result.palette.text, result.palette.panel) >= 7);
  assert.ok(contrastRatio(result.palette.muted, result.palette.panel) >= 3);
});

test("rejects a fully transparent bitmap", () => {
  assert.throws(() => analyzeBitmapPalette(Buffer.alloc(4 * 4 * 4), 4, 4), /透明区域过多/);
});
