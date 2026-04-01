/**
 * generate-icons.ts
 * Generates PWA icons for GEX Tracker from an SVG string using sharp.
 * Run with: npx tsx scripts/generate-icons.ts
 */

import sharp from "sharp";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(__dirname, "../client/public");

// Icon SVG — dark navy background, gamma wave (blue stroke), amber dot, GEX text
function buildIconSvg(size: number): string {
  // Scale factor relative to 512
  const s = size / 512;
  const r = Math.round(72 * s); // corner radius
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <!-- Background -->
  <rect width="${size}" height="${size}" rx="${r}" fill="#0a0f1a"/>

  <!-- Inner subtle gradient overlay -->
  <defs>
    <radialGradient id="bg-glow" cx="50%" cy="40%" r="60%">
      <stop offset="0%" stop-color="#1a2a4a" stop-opacity="0.8"/>
      <stop offset="100%" stop-color="#0a0f1a" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${size}" height="${size}" rx="${r}" fill="url(#bg-glow)"/>

  <!-- Gamma wave path — scaled to fit the icon -->
  <path
    d="M ${Math.round(64 * s)} ${Math.round(290 * s)}
       C ${Math.round(120 * s)} ${Math.round(180 * s)},
         ${Math.round(180 * s)} ${Math.round(340 * s)},
         ${Math.round(240 * s)} ${Math.round(220 * s)}
       C ${Math.round(275 * s)} ${Math.round(150 * s)},
         ${Math.round(310 * s)} ${Math.round(310 * s)},
         ${Math.round(370 * s)} ${Math.round(190 * s)}
       C ${Math.round(400 * s)} ${Math.round(140 * s)},
         ${Math.round(430 * s)} ${Math.round(230 * s)},
         ${Math.round(460 * s)} ${Math.round(160 * s)}"
    stroke="#3b82f6"
    stroke-width="${Math.max(2, Math.round(22 * s))}"
    stroke-linecap="round"
    stroke-linejoin="round"
    fill="none"
  />

  <!-- Amber accent dot at gamma flip point -->
  <circle
    cx="${Math.round(240 * s)}"
    cy="${Math.round(220 * s)}"
    r="${Math.round(22 * s)}"
    fill="#f59e0b"
  />

  <!-- GEX text label -->
  <text
    x="${Math.round(size / 2)}"
    y="${Math.round(400 * s)}"
    text-anchor="middle"
    dominant-baseline="auto"
    font-family="system-ui, -apple-system, 'Segoe UI', Arial, sans-serif"
    font-size="${Math.round(80 * s)}"
    font-weight="700"
    letter-spacing="${Math.round(8 * s)}"
    fill="white"
    opacity="0.95"
  >GEX</text>
</svg>`;
}

async function generateIcon(size: number, filename: string) {
  const svg = Buffer.from(buildIconSvg(size));
  const outPath = path.join(outDir, filename);
  await sharp(svg)
    .png({ quality: 100, compressionLevel: 9 })
    .toFile(outPath);
  console.log(`✓ Generated ${filename} (${size}×${size})`);
}

async function main() {
  console.log("Generating GEX Tracker PWA icons…\n");

  await generateIcon(192, "icon-192.png");
  await generateIcon(512, "icon-512.png");
  await generateIcon(180, "apple-touch-icon.png");

  console.log("\nDone. Icons saved to client/public/");
}

main().catch((e) => {
  console.error("Icon generation failed:", e);
  process.exit(1);
});
