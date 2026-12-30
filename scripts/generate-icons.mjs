import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const buildDir = path.resolve(__dirname, '..', 'build');
fs.mkdirSync(buildDir, { recursive: true });

// CRC32 table for PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter type 0
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function sdRoundedRect(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function sdCircle(px, py, r) {
  return Math.hypot(px, py) - r;
}

function sdTriangle(px, py, r) {
  // Right-pointing equilateral-ish play triangle centered slightly right
  const k = Math.sqrt(3);
  // Rotate/orient pointing right: use (py, -px) in standard upward triangle SDF
  let x = Math.abs(py);
  let y = -px;
  x = x - r;
  if (x + k * y > 0) {
    const nx = (x - k * y) / 2;
    const ny = (-k * x - y) / 2;
    x = nx;
    y = ny;
  }
  x -= Math.max(-2 * r, Math.min(0, x));
  return -Math.hypot(x, y) * Math.sign(y);
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const aa = 1.5 / size;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Normalized coords in [-1, 1]
      const u = ((x + 0.5) / size) * 2 - 1;
      const v = ((y + 0.5) / size) * 2 - 1;

      // Outer rounded square squircle
      const bgDist = sdRoundedRect(u, v, 0.88, 0.88, 0.34);
      const bgAlpha = 1 - smoothstep(-aa, aa, bgDist);

      // Deep obsidian gradient background
      const gradT = (u * 0.5 + v * 0.5 + 1) * 0.5;
      let r = 16 + gradT * 14;
      let g = 16 + gradT * 10;
      let b = 24 + gradT * 18;

      // Subtle crimson ambient glow at center
      const glow = Math.exp(-Math.hypot(u, v) * 2.3);
      r += glow * 95;
      g += glow * 14;
      b += glow * 32;

      // Outer pulse ring
      const ringDist = Math.abs(sdCircle(u, v, 0.56)) - 0.045;
      const ringAlpha = 1 - smoothstep(-aa, aa, ringDist);

      // Vibrant gradient on ring (crimson -> coral -> rose)
      const ringMix = Math.max(0, Math.min(1, (u + 0.6) / 1.2));
      const rr = 255;
      const rg = 42 + ringMix * 56;
      const rb = 82 + ringMix * 44;

      r = r * (1 - ringAlpha * 0.92) + rr * (ringAlpha * 0.92);
      g = g * (1 - ringAlpha * 0.92) + rg * (ringAlpha * 0.92);
      b = b * (1 - ringAlpha * 0.92) + rb * (ringAlpha * 0.92);

      // Inner vibrant disc
      const discDist = sdCircle(u, v, 0.42);
      const discAlpha = 1 - smoothstep(-aa, aa, discDist);
      const dr = 245 - v * 20;
      const dg = 36 + (1 - v) * 24;
      const db = 74 + u * 20;

      r = r * (1 - discAlpha) + dr * discAlpha;
      g = g * (1 - discAlpha) + dg * discAlpha;
      b = b * (1 - discAlpha) + db * discAlpha;

      // Crisp white play triangle inside disc
      const triDist = sdTriangle(u - 0.04, v, 0.21);
      const triAlpha = 1 - smoothstep(-aa, aa, triDist);

      r = r * (1 - triAlpha) + 255 * triAlpha;
      g = g * (1 - triAlpha) + 255 * triAlpha;
      b = b * (1 - triAlpha) + 255 * triAlpha;

      const idx = (y * size + x) * 4;
      rgba[idx] = Math.max(0, Math.min(255, Math.round(r)));
      rgba[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      rgba[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      rgba[idx + 3] = Math.max(0, Math.min(255, Math.round(bgAlpha * 255)));
    }
  }

  return encodePng(size, size, rgba);
}

function buildIco(pngBuffersWithSizes) {
  const count = pngBuffersWithSizes.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // ICO type
  header.writeUInt16LE(count, 4);

  const entries = [];
  let offset = 6 + count * 16;

  for (const { size, buf } of pngBuffersWithSizes) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0; // color palette
    entry[3] = 0; // reserved
    entry.writeUInt16LE(1, 4); // color planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(buf.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += buf.length;
  }

  return Buffer.concat([header, ...entries, ...pngBuffersWithSizes.map((x) => x.buf)]);
}

const icon512 = renderIcon(512);
const icon256 = renderIcon(256);
const icon48 = renderIcon(48);
const icon32 = renderIcon(32);
const icon16 = renderIcon(16);

fs.writeFileSync(path.join(buildDir, 'icon.png'), icon512);
fs.writeFileSync(path.join(buildDir, 'tray-icon.png'), icon32);
fs.writeFileSync(
  path.join(buildDir, 'icon.ico'),
  buildIco([
    { size: 16, buf: icon16 },
    { size: 32, buf: icon32 },
    { size: 48, buf: icon48 },
    { size: 256, buf: icon256 },
  ])
);

console.log('Generated build/icon.png, build/tray-icon.png, build/icon.ico');
