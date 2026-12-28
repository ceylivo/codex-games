import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (path) => readFileSync(resolve(process.cwd(), path), "utf8");
const assert = (condition, message) => {
  if (!condition) {
    console.error(`[NYXVELO verification failed] ${message}`);
    process.exitCode = 1;
  } else {
    console.log(`[ok] ${message}`);
  }
};

const html = read("index.html");
const main = read("src/main.ts");
const ui = read("src/ui.ts");
const worker = read("public/sw.js");
const manifest = JSON.parse(read("public/manifest.webmanifest"));
const app = JSON.parse(read("package.json"));

const loaderPosition = html.indexOf('id="loading"');
const uiRootPosition = html.indexOf('id="ui-root"');

assert(loaderPosition >= 0, "A static startup preloader exists in index.html.");
assert(uiRootPosition >= 0 && loaderPosition < uiRootPosition, "The preloader sits outside the dynamically replaced UI root.");
assert(main.includes('document.querySelector<HTMLElement>("#loading")'), "The application resolves the static preloader.");
assert(main.includes('preloader.classList.add("loaded")'), "The ready state dismisses the preloader.");
assert(main.includes("preloader.remove()"), "The dismissed preloader is removed from the document.");
assert(main.includes('import("./game")') && main.includes('import("@dimforge/rapier3d-compat")'), "The large 3D modules load after the HTML preloader is available.");
assert(!ui.includes('id="loading"'), "GameUI does not replace or duplicate the preloader.");
assert(!ui.includes('.hud-camera b")!.textContent = "01"'), "HUD camera selection is not reset during live telemetry updates.");
assert(ui.includes('this.root.classList.toggle("reduced-motion", this.currentSave.settings.reducedMotion)'), "Saved reduced-motion preference is applied during initial UI setup.");
assert(worker.includes('const CACHE_NAME = "nyxvelo-static-v3"'), "The service-worker cache version is refreshed.");
assert(manifest.name === "NYXVELO — Night Circuit Racing", "PWA metadata uses the official NYXVELO product name.");
assert(manifest.icons.some((icon) => icon.src === "/brand/icons/app-icon.svg"), "PWA uses the verified vector app icon.");
assert(app.name === "nyxvelo", "The package is named nyxvelo.");
assert(html.includes('/brand/social/og-image.svg'), "Social metadata uses the vector Open Graph image.");
assert(!html.includes(".png"), "HTML metadata does not reference unverified raster assets.");
assert(!worker.includes(".png"), "The service worker does not precache unverified raster assets.");

const assets = [
  "public/brand/logo/nyxvelo-primary.svg",
  "public/brand/logo/nyxvelo-secondary.svg",
  "public/brand/logo/nyxvelo-stacked.svg",
  "public/brand/logo/nyxvelo-symbol.svg",
  "public/brand/logo/nyxvelo-monochrome.svg",
  "public/brand/logo/nyxvelo-white.svg",
  "public/brand/logo/nyxvelo-black.svg",
  "public/brand/icons/favicon.svg",
  "public/brand/icons/app-icon.svg",
  "public/brand/backgrounds/brand-background.svg",
  "public/brand/backgrounds/loading-artwork.svg",
  "public/brand/social/og-image.svg",
  "docs/BRAND_GUIDELINES.md"
];

for (const asset of assets) {
  const path = resolve(process.cwd(), asset);
  assert(existsSync(path), `Brand asset exists: ${asset}`);
  if (existsSync(path) && asset.endsWith(".svg")) {
    const source = readFileSync(path, "utf8").trim();
    assert(source.startsWith("<svg") && source.includes("</svg>"), `SVG structure is valid: ${asset}`);
  }
}

const og = read("public/brand/social/og-image.svg");
assert(og.includes('width="1200"') && og.includes('height="630"'), "Open Graph artwork uses a 1200×630 canvas.");

if (process.exitCode) process.exit(process.exitCode);
console.log("\\nNYXVELO branding and startup checks passed.");
