import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..");
const distDir = resolve(rootDir, "dist");

mkdirSync(distDir, { recursive: true });

await esbuild.build({
  entryPoints: {
    background: resolve(rootDir, "src/background/index.ts"),
    content: resolve(rootDir, "src/content/index.ts"),
    popup: resolve(rootDir, "src/popup/index.ts"),
  },
  outdir: distDir,
  bundle: true,
  format: "esm",
  target: ["chrome120"],
  sourcemap: true,
  minify: false,
});

copyFileSync(resolve(rootDir, "manifest.json"), resolve(distDir, "manifest.json"));
copyFileSync(resolve(rootDir, "src/popup/popup.html"), resolve(distDir, "popup.html"));
copyFileSync(resolve(rootDir, "src/popup/popup.css"), resolve(distDir, "popup.css"));

console.log(`Built Curate Chrome MV3 extension into ${distDir}`);
