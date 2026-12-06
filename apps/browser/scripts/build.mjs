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

// Generate crisp PNG toolbar icons matching the Curate geometric funnel mark (zero extra deps).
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

function renderCurateIconPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter type None
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size; // 0..1
      const v = (y + 0.5) / size; // 0..1

      // Rounded square mask (radius 0.24)
      const r = 0.24;
      const dx = Math.max(0, Math.abs(u - 0.5) - (0.46 - r));
      const dy = Math.max(0, Math.abs(v - 0.5) - (0.46 - r));
      const inTile = dx * dx + dy * dy <= r * r;

      let R = 0;
      let G = 0;
      let B = 0;
      let A = 0;

      if (inTile) {
        // Blue -> Indigo diagonal gradient
        const t = (u + v) * 0.5;
        R = Math.round(59 + (99 - 59) * t);
        G = Math.round(130 + (102 - 130) * t);
        B = Math.round(246 + (241 - 246) * t);
        A = 255;

        // White filter funnel shape
        const inFunnelTop =
          v >= 0.28 && v <= 0.51 && Math.abs(u - 0.5) <= 0.26 - ((v - 0.28) / 0.23) * 0.18;
        const inFunnelStem =
          v > 0.51 && v <= 0.72 && Math.abs(u - 0.5) <= 0.08 && v <= 0.65 + (u - 0.42) * 0.45;

        if (inFunnelTop || inFunnelStem) {
          R = 255;
          G = 255;
          B = 255;
        }

        // Sky-cyan accent spark dot bottom-right
        const sdx = u - 0.73;
        const sdy = v - 0.69;
        if (sdx * sdx + sdy * sdy <= 0.095 * 0.095) {
          R = 56;
          G = 189;
          B = 248;
        }
      }

      const px = rowStart + 1 + x * 4;
      raw[px] = R;
      raw[px + 1] = G;
      raw[px + 2] = B;
      raw[px + 3] = A;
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

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

for (const size of [16, 48, 128]) {
  writeFileSync(resolve(iconsDir, `icon-${size}.png`), renderCurateIconPng(size));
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
