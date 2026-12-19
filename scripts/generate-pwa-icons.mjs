// PWA ve iPhone ana ekran ikonlarını src/app/icon.svg'den üretir.
// Çalıştırma: node scripts/generate-pwa-icons.mjs (Playwright Chromium gerekir).
//
// - public/icons/icon-192.png, icon-512.png: köşeleri yuvarlak, olduğu gibi
// - public/icons/maskable-512.png: tam kare zemin, çizim güvenli alanın (%80) içinde;
//   Android ikonu daire/damla gibi kırptığında kenarlar kesilmez
// - src/app/apple-icon.png (180): iOS köşeleri kendisi yuvarlar ve saydamlığı
//   siyaha boyar, bu yüzden tam kare ve saydamsız
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const svg = await readFile(root("src/app/icon.svg"), "utf8");
const BG = "#0d0c0b";
const inner = svg.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
// Yuvarlak köşeli zemin dikdörtgeni olmadan yalnızca çizim.
const drawing = inner.replace(/<rect width="64" height="64"[^>]*\/>/, "");

function square(scale) {
  const offset = (64 - 64 * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
    <rect width="64" height="64" fill="${BG}"/>
    <g transform="translate(${offset} ${offset}) scale(${scale})">${drawing}</g>
  </svg>`;
}

const variants = [
  { out: "public/icons/icon-192.png", size: 192, markup: svg, transparent: true },
  { out: "public/icons/icon-512.png", size: 512, markup: svg, transparent: true },
  { out: "public/icons/maskable-512.png", size: 512, markup: square(0.8) },
  { out: "src/app/apple-icon.png", size: 180, markup: square(0.9) },
];

await mkdir(root("public/icons"), { recursive: true });
const browser = await chromium.launch();
try {
  for (const v of variants) {
    const page = await browser.newPage({ viewport: { width: v.size, height: v.size } });
    const sized = v.markup.replace("<svg ", `<svg width="${v.size}" height="${v.size}" `);
    await page.setContent(`<html><body style="margin:0;background:transparent">${sized}</body></html>`);
    await page.screenshot({
      path: root(v.out),
      omitBackground: Boolean(v.transparent),
      clip: { x: 0, y: 0, width: v.size, height: v.size },
    });
    await page.close();
    console.log(v.out);
  }
} finally {
  await browser.close();
}
