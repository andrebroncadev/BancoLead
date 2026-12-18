// Gera os PNGs do favicon (ondinhas ≈) sem dependências — o snapshot de
// publicação só aceita texto, então os PNGs nascem no prebuild.
// Uso: node scripts/gen-favicon.mjs <bi|bl|cg> <dir-de-saida>
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

const NAVY = [23, 52, 91], GOLD = [180, 147, 80], CREAM = [247, 245, 239], GOLDL = [201, 168, 106];
const VAR = { bi: [NAVY, GOLDL, null], bl: [NAVY, CREAM, GOLD], cg: [CREAM, NAVY, GOLD] };

function inRounded(x, y, inset, radius) {
  const cx = Math.min(Math.max(x, inset + radius), 1 - inset - radius);
  const cy = Math.min(Math.max(y, inset + radius), 1 - inset - radius);
  if (x < inset || x > 1 - inset || y < inset || y > 1 - inset) return false;
  return (x - cx) ** 2 + (y - cy) ** 2 <= radius * radius || (x >= inset + radius && x <= 1 - inset - radius) || (y >= inset + radius && y <= 1 - inset - radius);
}
function sample(variant, x, y) {
  const [bg, wave, dot] = VAR[variant];
  if (!inRounded(x, y, 0, 0.22)) return [0, 0, 0, 0];
  let c = bg;
  if (variant === 'cg' && inRounded(x, y, 0.035, 0.19) && !inRounded(x, y, 0.08, 0.155)) c = GOLD;
  for (const yc of [0.40, 0.60]) {
    const t = (x - 0.20) / 0.60;
    if (t >= 0 && t <= 1) {
      const yy = yc + Math.sin(t * Math.PI * 2) * 0.055;
      if (Math.abs(y - yy) <= 0.0425) c = wave;
    } else {
      const ex = t < 0 ? 0.20 : 0.80;
      if ((x - ex) ** 2 + (y - yc) ** 2 <= 0.0425 ** 2) c = wave;
    }
  }
  if (dot && (x - 0.80) ** 2 + (y - 0.20) ** 2 <= 0.055 ** 2) c = dot;
  return [c[0], c[1], c[2], 255];
}
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  let crc = 0xffffffff;
  for (const b of body) crc = CRC[(crc ^ b) & 0xff] ^ (crc >>> 8);
  const tail = Buffer.alloc(4); tail.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([len, body, tail]);
}
export function pngBuffer(variant, size) {
  const SS = 4, raw = Buffer.alloc(size * (size * 4 + 1));
  for (let py = 0; py < size; py++) {
    let o = py * (size * 4 + 1) + 1;
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const s = sample(variant, (px + (sx + 0.5) / SS) / size, (py + (sy + 0.5) / SS) / size);
        r += s[0] * s[3]; g += s[1] * s[3]; b += s[2] * s[3]; a += s[3];
      }
      const n = SS * SS;
      raw[o++] = a ? Math.round(r / a) : 0; raw[o++] = a ? Math.round(g / a) : 0;
      raw[o++] = a ? Math.round(b / a) : 0; raw[o++] = Math.round(a / n);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const [variant, out] = process.argv.slice(2);
  mkdirSync(out, { recursive: true });
  for (const [name, size] of [['favicon-32.png', 32], ['apple-touch-icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512]])
    writeFileSync(`${out}/${name}`, pngBuffer(variant, size));
  console.log('favicon pngs', variant, out);
}
