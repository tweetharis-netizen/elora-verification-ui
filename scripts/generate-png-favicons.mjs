import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Helper function to create a PNG buffer
function createPng(width, height, rgbaBuffer) {
  // PNG signature
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  // IHDR chunk
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData.writeUInt8(8, 8); // bit depth 8
  ihdrData.writeUInt8(6, 9); // color type 6 (RGBA)
  ihdrData.writeUInt8(0, 10); // compression
  ihdrData.writeUInt8(0, 11); // filter
  ihdrData.writeUInt8(0, 12); // interlace
  const ihdrChunk = createChunk('IHDR', ihdrData);

  // Raw image scanlines with filter byte 0 (None)
  const rawScanlines = Buffer.alloc(height * (1 + width * 4));
  let srcOffset = 0;
  let dstOffset = 0;
  for (let y = 0; y < height; y++) {
    rawScanlines[dstOffset++] = 0; // Filter: None
    for (let x = 0; x < width; x++) {
      rawScanlines[dstOffset++] = rgbaBuffer[srcOffset++];
      rawScanlines[dstOffset++] = rgbaBuffer[srcOffset++];
      rawScanlines[dstOffset++] = rgbaBuffer[srcOffset++];
      rawScanlines[dstOffset++] = rgbaBuffer[srcOffset++];
    }
  }

  // IDAT chunk (compressed scanlines)
  const compressed = zlib.deflateSync(rawScanlines, { level: 9 });
  const idatChunk = createChunk('IDAT', compressed);

  // IEND chunk
  const iendChunk = createChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

function createChunk(type, data) {
  const length = data.length;
  const chunk = Buffer.alloc(12 + length);
  chunk.writeUInt32BE(length, 0);
  chunk.write(type, 4, 4, 'ascii');
  data.copy(chunk, 8);
  const crc = crc32(chunk.subarray(4, 8 + length));
  chunk.writeInt32BE(crc, 8 + length);
  return chunk;
}

// CRC32 implementation
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let j = 0; j < 8; j++) {
      c = (c >>> 1) ^ (-(c & 1) & 0xedb88320);
    }
  }
  return (c ^ 0xffffffff) | 0;
}

// Scale helper
function scalePoint(x, y, s = 0.82) {
  return [
    (x - 250) * s + 250,
    (y - 250) * s + 250
  ];
}

const rawPoints = {
  v0: [250, 50],
  v1: [423.205, 150],
  v2: [423.205, 350],
  v3: [250, 450],
  v4: [76.7949, 350],
  v5: [76.7949, 150],
  c_top: [250, 180],
  c_tl: [190, 215],
  c_tr: [310, 215],
  c_mid: [250, 250],
  c_bl: [190, 285],
  c_br: [310, 285],
  c_bot: [250, 320],
};

const pts = {};
for (const [k, [x, y]] of Object.entries(rawPoints)) {
  pts[k] = scalePoint(x, y);
}

const segments = [
  // Outer hexagon
  [pts.v0, pts.v1],
  [pts.v1, pts.v2],
  [pts.v2, pts.v3],
  [pts.v3, pts.v4],
  [pts.v4, pts.v5],
  [pts.v5, pts.v0],
  // Connectors
  [pts.v0, pts.c_top],
  [pts.v5, pts.c_tl],
  [pts.v1, pts.c_tr],
  [pts.v4, pts.c_bl],
  [pts.v2, pts.c_br],
  [pts.v3, pts.c_bot],
  // Inner cube outline
  [pts.c_tl, pts.c_bl],
  [pts.c_bl, pts.c_bot],
  [pts.c_bot, pts.c_br],
  [pts.c_br, pts.c_tr],
  [pts.c_tr, pts.c_top],
  [pts.c_top, pts.c_tl],
  // Inner ribs
  [pts.c_tl, pts.c_mid],
  [pts.c_tr, pts.c_mid],
  [pts.c_mid, pts.c_bot],
];

function distToSegment(px, py, [x1, y1], [x2, y2]) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function renderFavicon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const strokeRadius = 14.5; // ~29px stroke in 500x500
  const cornerRadius = 110;
  const samples = 4; // 4x4 subpixel sampling for buttery smooth anti-aliasing

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let bgCount = 0;
      let strokeCoverage = 0;
      let gradTTotal = 0;

      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const fx = ((px + (sx + 0.5) / samples) / size) * 500;
          const fy = ((py + (sy + 0.5) / samples) / size) * 500;

          // Check squircle background
          const qx = Math.max(0, Math.abs(fx - 250) - (250 - cornerRadius));
          const qy = Math.max(0, Math.abs(fy - 250) - (250 - cornerRadius));
          const bgDist = Math.hypot(qx, qy);

          if (bgDist <= cornerRadius) {
            bgCount++;
            const t = Math.max(0, Math.min(1, (fx + fy) / 1000));
            gradTTotal += t;

            // Check stroke distance
            let minDist = Infinity;
            for (const [p1, p2] of segments) {
              const d = distToSegment(fx, fy, p1, p2);
              if (d < minDist) minDist = d;
            }

            if (minDist <= strokeRadius) {
              const edgeAlpha = Math.max(0, Math.min(1, (strokeRadius - minDist + 1)));
              strokeCoverage += edgeAlpha;
            }
          }
        }
      }

      const totalSamples = samples * samples;
      const bgAlpha = bgCount / totalSamples;
      const fgAlpha = Math.min(1, strokeCoverage / totalSamples);

      if (bgAlpha > 0) {
        const avgT = bgCount > 0 ? gradTTotal / bgCount : 0.5;
        // Gradient: #2f1c48 (47, 28, 72) -> #1b112c (27, 17, 44)
        const bgR = 47 * (1 - avgT) + 27 * avgT;
        const bgG = 28 * (1 - avgT) + 17 * avgT;
        const bgB = 72 * (1 - avgT) + 44 * avgT;

        // Composite white stroke over gradient background
        const finalR = Math.round((255 * fgAlpha + bgR * (1 - fgAlpha)));
        const finalG = Math.round((255 * fgAlpha + bgG * (1 - fgAlpha)));
        const finalB = Math.round((255 * fgAlpha + bgB * (1 - fgAlpha)));
        const finalA = Math.round(255 * bgAlpha);

        const idx = (py * size + px) * 4;
        rgba[idx] = finalR;
        rgba[idx + 1] = finalG;
        rgba[idx + 2] = finalB;
        rgba[idx + 3] = finalA;
      }
    }
  }

  return createPng(size, size, rgba);
}

const targets = [
  { name: 'favicon-48x48.png', size: 48 },
  { name: 'favicon-96x96.png', size: 96 },
  { name: 'favicon-192x192.png', size: 192 },
  { name: 'favicon-512x512.png', size: 512 },
  { name: 'apple-touch-icon.png', size: 180 },
  { name: 'favicon.png', size: 96 },
];

for (const { name, size } of targets) {
  const buf = renderFavicon(size);
  const outPath = path.resolve(__dirname, `../public/${name}`);
  fs.writeFileSync(outPath, buf);
  console.log(`Wrote ${name} (${size}x${size}, ${buf.length} bytes)`);
}

// Write standard favicon.ico (copy of 48x48 PNG or ICO header)
// Modern browsers & search engines accept 48x48 PNG directly inside or as favicon.ico
const icoPath = path.resolve(__dirname, '../public/favicon.ico');
const png48 = fs.readFileSync(path.resolve(__dirname, '../public/favicon-48x48.png'));
// Wrap PNG into valid .ico container format
const icoHeader = Buffer.alloc(6 + 16);
icoHeader.writeUInt16LE(0, 0); // reserved
icoHeader.writeUInt16LE(1, 2); // icon type 1
icoHeader.writeUInt16LE(1, 4); // 1 image
// Directory entry
icoHeader.writeUInt8(48, 6); // width 48
icoHeader.writeUInt8(48, 7); // height 48
icoHeader.writeUInt8(0, 8);  // color palette 0
icoHeader.writeUInt8(0, 9);  // reserved
icoHeader.writeUInt16LE(1, 10); // color planes
icoHeader.writeUInt16LE(32, 12); // bpp
icoHeader.writeUInt32LE(png48.length, 14); // byte size
icoHeader.writeUInt32LE(22, 18); // offset to data
const icoBuf = Buffer.concat([icoHeader, png48]);
fs.writeFileSync(icoPath, icoBuf);
console.log(`Wrote favicon.ico (${icoBuf.length} bytes)`);
