// Derives web-ready Dala AI brand files from the ORIGINAL supplied assets.
// The logo artwork is not redrawn, recoloured, distorted or regenerated:
// we only trim the empty margin around it and re-encode losslessly to WebP.
//
// Inputs  (originals, kept byte-for-byte):
//   apps/web/public/brand/original/dala-ai-full-original.jpeg
//   apps/web/public/brand/original/dala-ai-symbol-original.png
// Outputs:
//   apps/web/public/brand/dala-ai-full.webp
//   apps/web/public/brand/dala-ai-symbol.webp
//   apps/web/app/icon.png  (favicon: symbol centred on a square canvas, aspect preserved)
//
// If official WebP files are supplied later, copy them over the outputs instead.
import sharp from "sharp";
import { existsSync } from "node:fs";
import path from "node:path";

const dir = path.resolve("apps/web/public/brand");
const src = {
  full: path.join(dir, "original/dala-ai-full-original.jpeg"),
  symbol: path.join(dir, "original/dala-ai-symbol-original.png"),
};

for (const [name, file] of Object.entries(src)) {
  if (!existsSync(file)) {
    console.error(`[brand] Missing original asset: ${file}\nCopy the official Dala AI files into public/brand/original/.`);
    process.exit(1);
  }
  const out = path.join(dir, `dala-ai-${name}.webp`);
  const trimmed = await sharp(file).trim({ background: "#ffffff", threshold: 40 }).toBuffer({ resolveWithObject: true });
  const pad = Math.round(Math.max(trimmed.info.width, trimmed.info.height) * 0.02);
  await sharp(trimmed.data)
    .extend({ top: pad, bottom: pad, left: pad, right: pad, background: "#ffffff" })
    .webp({ lossless: true })
    .toFile(out);
  const meta = await sharp(out).metadata();
  console.log(`[brand] ${path.basename(out)} ${meta.width}x${meta.height}`);
}

// Favicon from the standalone symbol (no distortion: "contain" on a square canvas).
await sharp(path.join(dir, "dala-ai-symbol.webp"))
  .resize(256, 256, { fit: "contain", background: "#ffffff" })
  .png()
  .toFile(path.resolve("apps/web/app/icon.png"));
console.log("[brand] app/icon.png 256x256");
