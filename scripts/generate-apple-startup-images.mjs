import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { appleStartupImages } from "../lib/apple-startup-images.ts";

const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
const background = css.match(/^\s*--pf-page-blue:\s*(#[\da-f]{6});/im)?.[1];
if (!background) throw new Error("Could not find --pf-page-blue in app/globals.css.");

const mark = fileURLToPath(
  new URL("../public/branding/pingisligan-fantasy-mark-transparent-v2.png", import.meta.url),
);
await mkdir(new URL("../public/branding/apple-startup/", import.meta.url), { recursive: true });

const logos = new Map();
for (const { url, pixelWidth, pixelHeight, pixelRatio } of appleStartupImages) {
  if (!logos.has(pixelRatio)) {
    const size = 112 * pixelRatio;
    logos.set(pixelRatio, await sharp(mark)
      .trim()
      .resize(size, size, { fit: "inside" })
      .png()
      .toBuffer());
  }

  const output = fileURLToPath(new URL(`../public${url}`, import.meta.url));
  await sharp({ create: { width: pixelWidth, height: pixelHeight, channels: 3, background } })
    .composite([{ input: logos.get(pixelRatio), gravity: "centre" }])
    .png({ compressionLevel: 9 })
    .toFile(output);
}
