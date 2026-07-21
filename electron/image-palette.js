"use strict";

const MAX_ANALYSIS_DIMENSION = 192;
const TARGET_SAMPLE_COUNT = 8000;
const HUE_BIN_COUNT = 24;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function toByte(value) {
  return Math.round(clamp(Number(value) || 0, 0, 255));
}

function rgbToHex(color) {
  return `#${[color.r, color.g, color.b]
    .map((value) => toByte(value).toString(16).padStart(2, "0"))
    .join("")}`.toUpperCase();
}

function hexToRgb(hex) {
  const normalized = String(hex || "").trim().replace(/^#/, "");
  if (!/^[0-9a-f]{6}$/i.test(normalized)) throw new Error("颜色格式无效。");
  return {
    r: Number.parseInt(normalized.slice(0, 2), 16),
    g: Number.parseInt(normalized.slice(2, 4), 16),
    b: Number.parseInt(normalized.slice(4, 6), 16),
  };
}

function mixRgb(from, to, amount) {
  const ratio = clamp(amount, 0, 1);
  return {
    r: toByte(from.r + (to.r - from.r) * ratio),
    g: toByte(from.g + (to.g - from.g) * ratio),
    b: toByte(from.b + (to.b - from.b) * ratio),
  };
}

function rgbToHsl(color) {
  const red = color.r / 255;
  const green = color.g / 255;
  const blue = color.b / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const lightness = (max + min) / 2;
  const delta = max - min;

  if (delta === 0) return { h: 0, s: 0, l: lightness };

  const saturation = delta / (1 - Math.abs(2 * lightness - 1));
  let hue;
  if (max === red) hue = ((green - blue) / delta) % 6;
  else if (max === green) hue = (blue - red) / delta + 2;
  else hue = (red - green) / delta + 4;

  return { h: ((hue * 60) + 360) % 360, s: saturation, l: lightness };
}

function hslToRgb(hue, saturation, lightness) {
  const h = ((Number(hue) % 360) + 360) % 360;
  const s = clamp(saturation, 0, 1);
  const l = clamp(lightness, 0, 1);
  const chroma = (1 - Math.abs(2 * l - 1)) * s;
  const segment = h / 60;
  const second = chroma * (1 - Math.abs((segment % 2) - 1));
  let red = 0;
  let green = 0;
  let blue = 0;

  if (segment < 1) [red, green, blue] = [chroma, second, 0];
  else if (segment < 2) [red, green, blue] = [second, chroma, 0];
  else if (segment < 3) [red, green, blue] = [0, chroma, second];
  else if (segment < 4) [red, green, blue] = [0, second, chroma];
  else if (segment < 5) [red, green, blue] = [second, 0, chroma];
  else [red, green, blue] = [chroma, 0, second];

  const offset = l - chroma / 2;
  return { r: toByte((red + offset) * 255), g: toByte((green + offset) * 255), b: toByte((blue + offset) * 255) };
}

function channelLuminance(value) {
  const channel = value / 255;
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(color) {
  return 0.2126 * channelLuminance(color.r) + 0.7152 * channelLuminance(color.g) + 0.0722 * channelLuminance(color.b);
}

function contrastRatio(first, second) {
  const firstColor = typeof first === "string" ? hexToRgb(first) : first;
  const secondColor = typeof second === "string" ? hexToRgb(second) : second;
  const brighter = Math.max(relativeLuminance(firstColor), relativeLuminance(secondColor));
  const darker = Math.min(relativeLuminance(firstColor), relativeLuminance(secondColor));
  return (brighter + 0.05) / (darker + 0.05);
}

function hueDistance(first, second) {
  const distance = Math.abs(first - second) % 360;
  return Math.min(distance, 360 - distance);
}

function averageBucket(bucket) {
  if (!bucket || bucket.weight <= 0) return null;
  return {
    r: toByte(bucket.r / bucket.weight),
    g: toByte(bucket.g / bucket.weight),
    b: toByte(bucket.b / bucket.weight),
  };
}

function colorFromHue(hue, saturation, lightness) {
  return hslToRgb(hue, clamp(saturation, 0, 1), clamp(lightness, 0, 1));
}

function createPalette(average, dominant, alternate, appearance) {
  const averageHsl = rgbToHsl(average);
  const dominantHsl = rgbToHsl(dominant || average);
  const fallbackHue = averageHsl.s >= 0.12 ? averageHsl.h : 215;
  const hue = dominantHsl.s >= 0.12 ? dominantHsl.h : fallbackHue;
  const saturation = clamp(Math.max(dominantHsl.s, averageHsl.s * 0.82), 0.42, 0.76);
  const accentLightness = appearance === "dark"
    ? clamp(dominantHsl.l || averageHsl.l, 0.58, 0.72)
    : clamp(dominantHsl.l || averageHsl.l, 0.38, 0.58);
  const accent = colorFromHue(hue, saturation, accentLightness);
  const alternateHsl = rgbToHsl(alternate || accent);
  const alternateHue = alternateHsl.s >= 0.12 && hueDistance(hue, alternateHsl.h) >= 24
    ? alternateHsl.h
    : (hue + (appearance === "dark" ? 28 : 18)) % 360;
  const accentAlt = colorFromHue(
    alternateHue,
    clamp(Math.max(alternateHsl.s * 0.9, saturation * 0.76), 0.34, 0.68),
    appearance === "dark" ? 0.7 : 0.66,
  );

  if (appearance === "dark") {
    return {
      background: rgbToHex(mixRgb(average, { r: 7, g: 10, b: 16 }, 0.76)),
      panel: rgbToHex(mixRgb(average, { r: 16, g: 20, b: 30 }, 0.72)),
      panelAlt: rgbToHex(mixRgb(average, { r: 31, g: 36, b: 47 }, 0.69)),
      accent: rgbToHex(accent),
      accentAlt: rgbToHex(accentAlt),
      secondary: rgbToHex(mixRgb(average, { r: 9, g: 13, b: 22 }, 0.78)),
      highlight: rgbToHex(mixRgb(accent, { r: 24, g: 28, b: 39 }, 0.63)),
      text: rgbToHex(colorFromHue(hue, Math.min(0.18, saturation * 0.25), 0.94)),
      muted: rgbToHex(colorFromHue(hue, Math.min(0.2, saturation * 0.3), 0.72)),
      line: rgbToHex(mixRgb(accent, { r: 55, g: 62, b: 76 }, 0.62)),
    };
  }

  return {
    background: rgbToHex(mixRgb(average, { r: 255, g: 255, b: 255 }, 0.84)),
    panel: rgbToHex(mixRgb(average, { r: 255, g: 255, b: 255 }, 0.93)),
    panelAlt: rgbToHex(mixRgb(average, { r: 255, g: 255, b: 255 }, 0.98)),
    accent: rgbToHex(accent),
    accentAlt: rgbToHex(accentAlt),
    secondary: rgbToHex(mixRgb(average, { r: 255, g: 255, b: 255 }, 0.76)),
    highlight: rgbToHex(mixRgb(accent, { r: 255, g: 255, b: 255 }, 0.84)),
    text: rgbToHex(colorFromHue(hue, Math.min(0.28, saturation * 0.42), 0.2)),
    muted: rgbToHex(colorFromHue(hue, Math.min(0.25, saturation * 0.34), 0.42)),
    line: rgbToHex(mixRgb(accent, { r: 255, g: 255, b: 255 }, 0.74)),
  };
}

function resolveAppearance(average, dominant) {
  const averageLuminance = relativeLuminance(average);
  if (averageLuminance >= 0.46) return "light";

  // Illustration-style wallpapers often combine a dark subject/background with
  // a large area of bright floral or pastel artwork.  Treating their arithmetic
  // average as "dark" creates muddy lavender panels and weak white text.  A
  // bright, saturated dominant color plus a mid-tone overall canvas is a more
  // useful signal for a readable poster-like light palette.
  const dominantHsl = rgbToHsl(dominant || average);
  const brightDominant = relativeLuminance(dominant || average) >= 0.38 && dominantHsl.s >= 0.24;
  if (averageLuminance >= 0.22 && brightDominant) return "light";

  return "dark";
}

function analyzeBitmapPalette(bitmap, width, height) {
  const sourceWidth = Math.floor(Number(width));
  const sourceHeight = Math.floor(Number(height));
  if (!bitmap || typeof bitmap.length !== "number" || sourceWidth < 1 || sourceHeight < 1) {
    throw new Error("图片像素数据无效。");
  }

  const pixelCount = Math.min(sourceWidth * sourceHeight, Math.floor(bitmap.length / 4));
  if (pixelCount < 1) throw new Error("图片不含可分析的像素。");

  const step = Math.max(1, Math.floor(Math.sqrt(pixelCount / TARGET_SAMPLE_COUNT)));
  const buckets = Array.from({ length: HUE_BIN_COUNT }, () => ({ weight: 0, r: 0, g: 0, b: 0 }));
  let sampledPixels = 0;
  let totalWeight = 0;
  let totalRed = 0;
  let totalGreen = 0;
  let totalBlue = 0;

  for (let pixel = 0; pixel < pixelCount; pixel += step) {
    const offset = pixel * 4;
    const alpha = bitmap[offset + 3];
    if (alpha < 144) continue;
    const alphaWeight = alpha / 255;
    const color = { r: bitmap[offset + 2], g: bitmap[offset + 1], b: bitmap[offset] };
    const hsl = rgbToHsl(color);
    const luminance = relativeLuminance(color);

    sampledPixels += 1;
    totalWeight += alphaWeight;
    totalRed += color.r * alphaWeight;
    totalGreen += color.g * alphaWeight;
    totalBlue += color.b * alphaWeight;

    if (hsl.s < 0.12 || luminance < 0.035 || luminance > 0.97) continue;
    const bucket = buckets[Math.min(HUE_BIN_COUNT - 1, Math.floor(hsl.h / (360 / HUE_BIN_COUNT)))];
    const balance = 1 - Math.min(1, Math.abs(luminance - 0.52) / 0.52);
    const weight = alphaWeight * (0.25 + hsl.s ** 2) * (0.65 + balance * 0.35);
    bucket.weight += weight;
    bucket.r += color.r * weight;
    bucket.g += color.g * weight;
    bucket.b += color.b * weight;
  }

  if (!sampledPixels || !totalWeight) throw new Error("图片透明区域过多，无法提取颜色。");

  const average = {
    r: toByte(totalRed / totalWeight),
    g: toByte(totalGreen / totalWeight),
    b: toByte(totalBlue / totalWeight),
  };
  const orderedBuckets = buckets.filter((bucket) => bucket.weight > 0).sort((first, second) => second.weight - first.weight);
  const dominant = averageBucket(orderedBuckets[0]) || average;
  const dominantHue = rgbToHsl(dominant).h;
  const alternateBucket = orderedBuckets.find((bucket, index) => {
    if (index === 0) return false;
    const color = averageBucket(bucket);
    return color && hueDistance(dominantHue, rgbToHsl(color).h) >= 24;
  });
  const alternate = averageBucket(alternateBucket);
  const luminance = relativeLuminance(average);
  const appearance = resolveAppearance(average, dominant);

  return {
    appearance,
    palette: createPalette(average, dominant, alternate, appearance),
    diagnostics: {
      width: sourceWidth,
      height: sourceHeight,
      sampledPixels,
      dominant: rgbToHex(dominant),
      average: rgbToHex(average),
      luminance: Number(luminance.toFixed(3)),
      appearanceSource: appearance === "light" && luminance < 0.46 ? "bright-dominant" : "average-luminance",
    },
  };
}

function analyzeNativeImagePalette(image) {
  if (!image || typeof image.getSize !== "function" || typeof image.toBitmap !== "function") {
    throw new Error("图片读取失败。");
  }
  const sourceSize = image.getSize();
  if (!sourceSize || sourceSize.width < 1 || sourceSize.height < 1) throw new Error("图片尺寸无效。");

  const scale = Math.min(1, MAX_ANALYSIS_DIMENSION / Math.max(sourceSize.width, sourceSize.height));
  const sampledImage = scale < 1
    ? image.resize({
      width: Math.max(1, Math.round(sourceSize.width * scale)),
      height: Math.max(1, Math.round(sourceSize.height * scale)),
      quality: "good",
    })
    : image;
  const sampledSize = sampledImage.getSize();
  const result = analyzeBitmapPalette(sampledImage.toBitmap(), sampledSize.width, sampledSize.height);
  return {
    ...result,
    diagnostics: {
      ...result.diagnostics,
      sourceWidth: sourceSize.width,
      sourceHeight: sourceSize.height,
    },
  };
}

module.exports = {
  analyzeBitmapPalette,
  analyzeNativeImagePalette,
  contrastRatio,
  hexToRgb,
  resolveAppearance,
};
