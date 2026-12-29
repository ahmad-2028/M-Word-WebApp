import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

// Zero-dependency CRC32 & PNG encoder for crisp anti-aliased M-Word icons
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
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const c1 = vx * wx + vy * wy;
  if (c1 <= 0) return Math.hypot(px - ax, py - ay);
  const c2 = vx * vx + vy * vy;
  if (c2 <= c1) return Math.hypot(px - bx, py - by);
  const t = c1 / c2;
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

function roundedRectSdf(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - hw + r;
  const qy = Math.abs(py - cy) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function blend(bg, fg, alpha) {
  const a = Math.max(0, Math.min(1, alpha));
  return [
    Math.round(bg[0] * (1 - a) + fg[0] * a),
    Math.round(bg[1] * (1 - a) + fg[1] * a),
    Math.round(bg[2] * (1 - a) + fg[2] * a),
    Math.round(Math.min(255, bg[3] + fg[3] * a)),
  ];
}

function renderIcon(size, { maskable = false, radiusRatio = 0.22 } = {}) {
  const BLUE = [0x31, 0x5c, 0xeb, 255]; // #315CEB
  const DARK_BLUE = [0x25, 0x4b, 0xd0, 255]; // subtle bottom shade
  const WHITE = [255, 255, 255, 255];
  const GOLD = [0xf2, 0xbd, 0x52, 255]; // #F2BD52
  const TRANSPARENT = [0, 0, 0, 0];

  const pad = maskable ? size * 0.14 : 0;
  const inner = size - pad * 2;
  const cx = size / 2;
  const cy = size / 2;

  // Map 32x32 SVG coordinates onto icon canvas
  const s = (v) => pad + (v / 32) * inner;
  const strokeHalf = (1.95 / 32) * inner;

  const segs = [
    [s(6.5), s(24), s(6.5), s(8.5)],
    [s(6.5), s(8.5), s(9.4), s(8.5)],
    [s(9.4), s(8.5), s(16), s(21)],
    [s(16), s(21), s(22.6), s(8.5)],
    [s(22.6), s(8.5), s(25.5), s(8.5)],
    [s(25.5), s(8.5), s(25.5), s(24)],
  ];
  const dotX = s(24.5);
  const dotY = s(23.5);
  const dotR = (3.1 / 32) * inner;

  const raw = Buffer.alloc(size * (1 + size * 4));
  const aa = 1.2;

  for (let y = 0; y < size; y++) {
    const rowOff = y * (1 + size * 4);
    raw[rowOff] = 0; // PNG filter none
    const gradT = y / size;
    const bgTone = [
      Math.round(BLUE[0] * (1 - gradT * 0.15) + DARK_BLUE[0] * (gradT * 0.15)),
      Math.round(BLUE[1] * (1 - gradT * 0.15) + DARK_BLUE[1] * (gradT * 0.15)),
      Math.round(BLUE[2] * (1 - gradT * 0.15) + DARK_BLUE[2] * (gradT * 0.15)),
      255,
    ];

    for (let x = 0; x < size; x++) {
      let col = maskable ? bgTone : TRANSPARENT;
      if (!maskable) {
        const dBg = roundedRectSdf(x + 0.5, y + 0.5, cx, cy, size / 2, size / 2, size * radiusRatio);
        const bgAlpha = Math.max(0, Math.min(1, 0.5 - dBg / aa));
        if (bgAlpha > 0) col = [bgTone[0], bgTone[1], bgTone[2], Math.round(bgAlpha * 255)];
      }

      if (col[3] > 0) {
        let minSeg = Infinity;
        for (const [ax, ay, bx, by] of segs) {
          const d = distToSegment(x + 0.5, y + 0.5, ax, ay, bx, by);
          if (d < minSeg) minSeg = d;
        }
        const mAlpha = Math.max(0, Math.min(1, 0.5 - (minSeg - strokeHalf) / aa));
        if (mAlpha > 0) col = blend(col, WHITE, mAlpha);

        const dDot = Math.hypot(x + 0.5 - dotX, y + 0.5 - dotY) - dotR;
        const dotAlpha = Math.max(0, Math.min(1, 0.5 - dDot / aa));
        if (dotAlpha > 0) col = blend(col, GOLD, dotAlpha);
      }

      const pxOff = rowOff + 1 + x * 4;
      raw[pxOff] = col[0];
      raw[pxOff + 1] = col[1];
      raw[pxOff + 2] = col[2];
      raw[pxOff + 3] = col[3];
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

const outDir = path.join(process.cwd(), "public", "icons");
fs.mkdirSync(outDir, { recursive: true });

fs.writeFileSync(path.join(outDir, "icon-192.png"), renderIcon(192));
fs.writeFileSync(path.join(outDir, "icon-512.png"), renderIcon(512));
fs.writeFileSync(path.join(outDir, "icon-maskable-512.png"), renderIcon(512, { maskable: true }));
fs.writeFileSync(path.join(outDir, "apple-touch-icon.png"), renderIcon(180, { radiusRatio: 0.2 }));

console.log("Generated M-Word PWA icons in public/icons/");
