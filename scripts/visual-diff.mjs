// Pixel diff of two screenshot folders (report tool).
// Usage: node scripts/visual-diff.mjs <baselineDir> <currentDir> [--filter=<substring>]
// Prints the changed-pixel ratio and bounding box per PNG present in both folders and writes
// <currentDir>/diff/<name> for any file above 0.1 %. Exit code 1 when a file differs above
// VISUAL_DIFF_MAX (default 0.0001 = 0.01 %) or its size changed.
import { existsSync } from "node:fs";
import { mkdir, readdir } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

const [baselineDir, currentDir] = process.argv.slice(2).filter(arg => !arg.startsWith("--"));
const filter = process.argv.find(arg => arg.startsWith("--filter="))?.slice(9);
if (!baselineDir || !currentDir) {
  console.error("usage: node scripts/visual-diff.mjs <baselineDir> <currentDir>");
  process.exit(2);
}
const maxRatio = Number(process.env.VISUAL_DIFF_MAX ?? 0.0001);
const threshold = Number(process.env.VISUAL_DIFF_CHANNEL ?? 8); // per-channel tolerance for anti-aliasing
const files = (await readdir(currentDir)).filter(file => file.endsWith(".png") && (!filter || file.includes(filter)));
let failed = false;
const rows = [];
for (const file of files.sort()) {
  const basePath = join(baselineDir, file);
  if (!existsSync(basePath)) { rows.push({ file, status: "new" }); continue; }
  const [a, b] = await Promise.all([basePath, join(currentDir, file)].map(path => sharp(path).ensureAlpha().raw().toBuffer({ resolveWithObject: true })));
  if (a.info.width !== b.info.width || a.info.height !== b.info.height) {
    rows.push({ file, status: "size", base: `${a.info.width}x${a.info.height}`, current: `${b.info.width}x${b.info.height}` });
    failed = true;
    continue;
  }
  const { width, height } = a.info;
  const diff = Buffer.alloc(width * height * 4);
  let changed = 0, minX = width, minY = height, maxX = -1, maxY = -1;
  for (let i = 0, p = 0; i < a.data.length; i += 4, p++) {
    const delta = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2]), Math.abs(a.data[i + 3] - b.data[i + 3]));
    if (delta > threshold) {
      changed++;
      const x = p % width, y = (p - x) / width;
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
      diff[i] = 255; diff[i + 3] = 255;
    } else {
      const grey = Math.round((a.data[i] + a.data[i + 1] + a.data[i + 2]) / 3 * 0.25 + 190);
      diff[i] = diff[i + 1] = diff[i + 2] = grey; diff[i + 3] = 255;
    }
  }
  const ratio = changed / (width * height);
  const row = { file, status: ratio > maxRatio ? "changed" : "same", ratio: +(ratio * 100).toFixed(4) + " %", changed,
    box: changed ? { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 } : null };
  if (ratio > 0.001) {
    await mkdir(join(currentDir, "diff"), { recursive: true });
    await sharp(diff, { raw: { width, height, channels: 4 } }).png().toFile(join(currentDir, "diff", file));
    row.diff = join(currentDir, "diff", file);
  }
  if (ratio > maxRatio) failed = true;
  rows.push(row);
}
for (const row of rows) console.log(JSON.stringify(row));
console.log(failed ? "visual-diff: differences found" : "visual-diff: no differences above " + (maxRatio * 100) + " %");
process.exit(failed ? 1 : 0);
