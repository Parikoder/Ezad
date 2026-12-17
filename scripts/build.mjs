// Builds binary assets (logo/icons PNG + extension zip) from source, so the
// repo stays text-only. Runs locally and as Vercel's build command.
import { deflateSync, deflateRawSync, inflateSync } from "node:zlib";
import { LOGO_PNG_BASE64 } from "./logo-data.mjs";
import { FRAME_RAISE, FRAME_SLASH } from "./frames-data.mjs";
import { MOTM_LOGO_JPEG_BASE64 } from "./motm-logo-data.mjs";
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
// Logo: black samurai slashing an AD sign, ukiyo-e floating world style.
// Embedded as base64 (scripts/logo-data.mjs); decoded and resized here.
function decodePng(buf) {
  let pos = 8, width, height, colorType, palette = null;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos), type = buf.toString("ascii", pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") { width = data.readUInt32BE(0); height = data.readUInt32BE(4); colorType = data[9]; }
    else if (type === "PLTE") palette = data;
    else if (type === "IDAT") idat.push(data);
    pos += 12 + len;
  }
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : 1;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels, out = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const prev = y ? out.subarray((y - 1) * stride, y * stride) : Buffer.alloc(stride);
    const cur = out.subarray(y * stride, (y + 1) * stride);
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? cur[i - channels] : 0, b = prev[i], c = i >= channels ? prev[i - channels] : 0;
      let v = row[i];
      if (filter === 1) v += a; else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      cur[i] = v & 0xff;
    }
  }
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    if (colorType === 3) { const p = out[i] * 3; rgba.set([palette[p], palette[p + 1], palette[p + 2], 255], i * 4); }
    else if (colorType === 2) rgba.set([out[i * 3], out[i * 3 + 1], out[i * 3 + 2], 255], i * 4);
    else rgba.set(out.subarray(i * 4, i * 4 + 4), i * 4);
  }
  return { width, height, rgba };
}
const logo = decodePng(Buffer.from(LOGO_PNG_BASE64.replace(/\s/g, ""), "base64"));
function logoPixel(u, v) {
  const x = Math.min(logo.width - 1, Math.floor(u * logo.width));
  const y = Math.min(logo.height - 1, Math.floor(v * logo.height));
  const i = (y * logo.width + x) * 4;
  return [logo.rgba[i], logo.rgba[i + 1], logo.rgba[i + 2], logo.rgba[i + 3]];
}

mkdirSync(join(root, "public"), { recursive: true });
mkdirSync(join(root, "extension/icons"), { recursive: true });
writeFileSync(join(root, "public/logo.png"), Buffer.from(LOGO_PNG_BASE64.replace(/\s/g, ""), "base64"));
writeFileSync(join(root, "public/frame-raise.png"), Buffer.from(FRAME_RAISE.replace(/\s/g, ""), "base64"));
writeFileSync(join(root, "public/frame-slash.png"), Buffer.from(FRAME_SLASH.replace(/\s/g, ""), "base64"));
writeFileSync(join(root, "public/man-on-the-moon-logo.jpg"), Buffer.from(MOTM_LOGO_JPEG_BASE64.replace(/\s/g, ""), "base64"));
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
