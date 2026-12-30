/**
 * PulseYT Music — Album Art Muted Palette Extractor
 * Authored by Roshan Panday
 * Copyright (c) 2026 Roshan Panday (MIT License)
 */

export type AmbientPalette = [string, string, string];

export const NEUTRAL_FALLBACK_PALETTE: AmbientPalette = [
  '#262936',
  '#1b1d28',
  '#13141c',
];

const paletteCache = new Map<string, AmbientPalette>();
const MAX_PALETTE_CACHE = 40;

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h / 6, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  let r: number;
  let g: number;
  let b: number;
  if (s === 0) {
    r = g = b = l;
  } else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  const toHex = (x: number) =>
    Math.round(Math.max(0, Math.min(255, x * 255)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function muteColor(r: number, g: number, b: number, targetL: number): string {
  const [h, s] = rgbToHsl(r, g, b);
  const mutedS = Math.min(0.46, Math.max(0.08, s * 0.65));
  const clampedL = Math.max(0.16, Math.min(0.4, targetL));
  return hslToHex(h, mutedS, clampedL);
}

export async function extractMutedPalette(artworkUrl?: string): Promise<AmbientPalette> {
  if (!artworkUrl || !artworkUrl.startsWith('https://')) {
    return NEUTRAL_FALLBACK_PALETTE;
  }

  const cached = paletteCache.get(artworkUrl);
  if (cached) return cached;

  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';

    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Image load failed'));
      img.src = artworkUrl;
    });

    const size = 28;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return NEUTRAL_FALLBACK_PALETTE;

    ctx.drawImage(img, 0, 0, size, size);
    const pixels = ctx.getImageData(0, 0, size, size).data;

    interface Bucket {
      r: number;
      g: number;
      b: number;
      count: number;
      score: number;
    }

    const buckets = new Map<number, Bucket>();

    for (let i = 0; i < pixels.length; i += 4) {
      const a = pixels[i + 3];
      if (a < 180) continue;
      const r = pixels[i];
      const g = pixels[i + 1];
      const b = pixels[i + 2];
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (luma < 18 || luma > 235) continue;

      const [, s] = rgbToHsl(r, g, b);
      // 4-bit quantization per channel into hue/brightness buckets
      const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
      const weight = 1 + s * 1.4;
      const existing = buckets.get(key);
      if (existing) {
        existing.r += r;
        existing.g += g;
        existing.b += b;
        existing.count += 1;
        existing.score += weight;
      } else {
        buckets.set(key, { r, g, b, count: 1, score: weight });
      }
    }

    const sorted = Array.from(buckets.values()).sort((a, b) => b.score - a.score);
    if (sorted.length === 0) {
      return NEUTRAL_FALLBACK_PALETTE;
    }

    const picked: Array<{ r: number; g: number; b: number }> = [];
    for (const bucket of sorted) {
      const avg = {
        r: bucket.r / bucket.count,
        g: bucket.g / bucket.count,
        b: bucket.b / bucket.count,
      };
      const isDistinct = picked.every((p) => {
        const dist = Math.hypot(p.r - avg.r, p.g - avg.g, p.b - avg.b);
        return dist > 38;
      });
      if (isDistinct || picked.length === 0) {
        picked.push(avg);
      }
      if (picked.length === 3) break;
    }

    const c1 = muteColor(picked[0].r, picked[0].g, picked[0].b, 0.34);
    const second = picked[1] ?? picked[0];
    const c2 = muteColor(second.r, second.g, second.b, 0.26);
    const third = picked[2] ?? second;
    const c3 = muteColor(third.r, third.g, third.b, 0.19);

    const palette: AmbientPalette = [c1, c2, c3];
    if (paletteCache.size >= MAX_PALETTE_CACHE) {
      const oldestKey = paletteCache.keys().next().value;
      if (oldestKey) paletteCache.delete(oldestKey);
    }
    paletteCache.set(artworkUrl, palette);
    return palette;
  } catch {
    return NEUTRAL_FALLBACK_PALETTE;
  }
}
