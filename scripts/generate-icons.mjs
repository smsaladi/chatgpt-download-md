// generate-icons.mjs
// Converts extension/icons/icon.svg to PNG icons at 16, 48, and 128 sizes.
// Usage: node scripts/generate-icons.mjs
//
// Requires the "sharp" npm package:
//   npm install --save-dev sharp

import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const iconsDir = join(root, "extension", "icons");
const svgPath = join(iconsDir, "icon.svg");

const sizes = [16, 48, 128];

async function main() {
  let sharp;
  try {
    sharp = (await import("sharp")).default;
  } catch {
    console.error(
      "Error: 'sharp' is not installed. Run:\n\n  npm install --save-dev sharp\n\nThen re-run this script."
    );
    process.exit(1);
  }

  const svgBuffer = readFileSync(svgPath);

  for (const size of sizes) {
    const outPath = join(iconsDir, `icon${size}.png`);
    await sharp(svgBuffer)
      .resize(size, size)
      .png()
      .toFile(outPath);
    console.log(`Created ${outPath}`);
  }

  console.log("\nDone. Icons written to extension/icons/");
}

main();
