import { Buffer } from "node:buffer";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import * as esbuild from "esbuild";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..");
const distDir = resolve(rootDir, "dist");
const iconsDir = resolve(distDir, "icons");

mkdirSync(iconsDir, { recursive: true });

// Generate crisp 4x-supersampled monochrome "Surgical Shear" PNG icons (16, 48, 128).
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function sdRoundRect(x, y, cx, cy, hw, hh, r) {
  const dx = Math.abs(x - cx) - (hw - r);
  const dy = Math.abs(y - cy) - (hh - r);
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

function renderSurgicalShearPng(size) {
  const SS = 4;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const isSmallOptical = size <= 24;

  // Optical tuning: widen the diagonal cut at 16px so it reads as a crisp slash instead of aliased dots.
  const inset = isSmallOptical ? 5.2 : 5.6;
  const outer = 24 - inset;
  const cutLow = isSmallOptical ? 21.6 : 22.4;
  const cutHigh = isSmallOptical ? 26.4 : 25.6;
  const rimWidth = isSmallOptical ? 1.35 : 0.85;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;

    for (let x = 0; x < size; x++) {
      let cSum = 0;
      let aSum = 0;

      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const vx = ((x + (sx + 0.5) / SS) / size) * 24;
          const vy = ((y + (sy + 0.5) / SS) / size) * 24;

          const tileD = sdRoundRect(vx, vy, 12, 12, 10.9, 10.9, 5.6);
          if (tileD <= 0) {
            // Alabaster tile + crisp dark outer rim + obsidian shards: pops on BOTH dark and light Chrome toolbars
            const isRim = tileD > -rimWidth;
            const inTopLeftShard = vx >= inset && vy >= inset && vx + vy <= cutLow;
            const inBotRightShard = vx <= outer && vy <= outer && vx + vy >= cutHigh;

            const shade = isRim ? 32 : inTopLeftShard || inBotRightShard ? 9 : 250;
            cSum += shade;
            aSum += 255;
          }
        }
      }

      const px = rowStart + 1 + x * 4;
      if (aSum === 0) {
        raw[px] = 0;
        raw[px + 1] = 0;
        raw[px + 2] = 0;
        raw[px + 3] = 0;
      } else {
        const samples = SS * SS;
        const avgColor = Math.round(cSum / (aSum / 255));
        const avgAlpha = Math.round(aSum / samples);
        raw[px] = avgColor;
        raw[px + 1] = avgColor;
        raw[px + 2] = avgColor;
        raw[px + 3] = avgAlpha;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

for (const size of [16, 48, 128]) {
  writeFileSync(resolve(iconsDir, `icon-${size}.png`), renderSurgicalShearPng(size));
}

await esbuild.build({
  entryPoints: {
    background: resolve(rootDir, "src/background/index.ts"),
    popup: resolve(rootDir, "src/popup/index.ts"),
  },
  outdir: distDir,
  bundle: true,
  format: "esm",
  target: ["chrome120"],
  sourcemap: true,
  minify: false,
});

// Chrome MV3 content scripts run as classic scripts, so bundle as IIFE.
await esbuild.build({
  entryPoints: {
    content: resolve(rootDir, "src/content/index.ts"),
  },
  outdir: distDir,
  bundle: true,
  format: "iife",
  target: ["chrome120"],
  sourcemap: true,
  minify: false,
});

copyFileSync(resolve(rootDir, "manifest.json"), resolve(distDir, "manifest.json"));
copyFileSync(resolve(rootDir, "src/popup/popup.html"), resolve(distDir, "popup.html"));
copyFileSync(resolve(rootDir, "src/popup/popup.css"), resolve(distDir, "popup.css"));

console.log(`Built Curate Chrome MV3 extension into ${distDir}`);
