import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const screens = JSON.parse(await readFile(new URL("../src/features/pwa/iphone-screens.json", import.meta.url), "utf8"));
const output = new URL("../public/splash/", import.meta.url);
const source = fileURLToPath(new URL("../public/icons/icon-512.png", import.meta.url));
await mkdir(output, { recursive: true });

async function roundedIcon(scale) {
  const size = 96 * scale;
  const mask = Buffer.from(`<svg width="${size}" height="${size}" viewBox="0 0 96 96">
    <rect width="96" height="96" rx="21" fill="white"/>
  </svg>`);
  return sharp(source).resize(size, size).ensureAlpha()
    .composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
}

const icons = new Map();
for (const [w, h, scale] of screens) {
  if (!icons.has(scale)) icons.set(scale, await roundedIcon(scale));
  const width = w * scale;
  const height = h * scale;
  for (const [theme, background] of Object.entries({ light: "#f2ede5", dark: "#16130f" })) {
    const file = new URL(`${width}x${height}-${theme}.png`, output);
    await sharp({ create: { width, height, channels: 3, background } })
      .composite([{ input: icons.get(scale), gravity: "centre" }])
      .removeAlpha().png({ compressionLevel: 9 }).toFile(fileURLToPath(file));
  }
}
