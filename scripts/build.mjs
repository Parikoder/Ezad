// Builds binary assets (logo/icons PNG + extension zip) from source, so the
// repo stays text-only. Runs locally and as Vercel's build command.
import { deflateSync, deflateRawSync } from "node:zlib";
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = new URL("..", import.meta.url).pathname;

// --- minimal PNG encoder (RGBA) ---
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(size, pixel) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1);
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x / size, y / size);
      raw.set([r, g, b, a], row + 1 + x * 4);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0)),
  ]);
}
// Logo: dark rounded square, green shield outline, slash (blocked).
function logoPixel(u, v) {
  const r = 0.24, inX = Math.min(u, 1 - u), inY = Math.min(v, 1 - v);
  const corner = Math.hypot(Math.max(0, r - inX), Math.max(0, r - inY));
  if (inX < r && inY < r && corner > r) return [0, 0, 0, 0];
  const cx = 0.5, top = 0.20, bottom = 0.82, half = 0.26;
  const t = (v - top) / (bottom - top);
  const shieldHalf = t < 0.15 ? half * (0.55 + 3 * t) : half * (1 - Math.max(0, t - 0.45) * 1.8);
  const inShield = t >= 0 && t <= 1 && Math.abs(u - cx) <= shieldHalf;
  const inner = t >= 0.07 && t <= 0.93 && Math.abs(u - cx) <= shieldHalf - 0.055;
  const slash = Math.abs((u - cx) + (v - 0.51)) < 0.035 && Math.abs(u - cx) < 0.17 && Math.abs(v - 0.51) < 0.17;
  if (slash || (inShield && !inner)) return [52, 255, 170, 255];
  return [10, 10, 12, 255];
}

mkdirSync(join(root, "public"), { recursive: true });
mkdirSync(join(root, "extension/icons"), { recursive: true });
writeFileSync(join(root, "public/logo.png"), png(512, logoPixel));
for (const s of [16, 32, 48, 128]) writeFileSync(join(root, `extension/icons/icon${s}.png`), png(s, logoPixel));

// --- minimal ZIP writer (deflate) ---
function zip(files) {
  const parts = [], central = [];
  let offset = 0;
  for (const { name, data } of files) {
    const nameBuf = Buffer.from(name), compressed = deflateRawSync(data), crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8); local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18); local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    parts.push(local, nameBuf, compressed);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(8, 10); cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(compressed.length, 20); cen.writeUInt32LE(data.length, 24);
    cen.writeUInt16LE(nameBuf.length, 28); cen.writeUInt32LE(offset, 42);
    central.push(cen, nameBuf);
    offset += local.length + nameBuf.length + compressed.length;
  }
  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuf.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, centralBuf, end]);
}

const extDir = join(root, "extension");
const files = [];
(function walk(dir) {
  for (const entry of readdirSync(dir).sort()) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) walk(p);
    else files.push({ name: "extension/" + relative(extDir, p), data: readFileSync(p) });
  }
})(extDir);
writeFileSync(join(root, "public/ezad-extension.zip"), zip(files));
console.log(`ezad build: logo, icons, ezad-extension.zip (${files.length} files)`);
