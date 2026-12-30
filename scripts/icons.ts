/**
 * Draws the icons of the extension and of the Home Assistant integration: a studio lamp with a broadcast sign, unlit. Red belongs to a live camera or microphone, so
 * the icon has none, and it must stay readable on light and dark toolbars. Run with `bun scripts/icons.ts`.
 */
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const HOUSING = '#3a3532';
const GLASS = '#f3f1ef';

/** Drawn pixel by pixel, because a shrunken large one turns to mush. */
const tiny = `
  <rect x="0" y="2" width="16" height="12" rx="2.5" fill="${HOUSING}"/>
  <rect x="1" y="3" width="14" height="10" rx="1.5" fill="${GLASS}"/>
  <path fill="${HOUSING}" shape-rendering="crispEdges"
    d="M7 7h2v2H7zM4 6h1v4H4zM5 5h1v1H5zM5 10h1v1H5zM11 6h1v4h-1zM10 5h1v1h-1zM10 10h1v1h-1z"/>`;

const small = `
  <rect x="0" y="2" width="16" height="12" rx="2.5" fill="${HOUSING}"/>
  <rect x="1.5" y="3.5" width="13" height="9" rx="1.25" fill="${GLASS}"/>
  <circle cx="8" cy="8" r="1.5" fill="${HOUSING}"/>
  <path d="M5.2 5.4a3.8 3.8 0 0 0 0 5.2M10.8 5.4a3.8 3.8 0 0 1 0 5.2" stroke="${HOUSING}" stroke-width="1.25"/>`;

const large = `
  <rect x="4" y="18" width="120" height="92" rx="18" fill="${HOUSING}"/>
  <rect x="13" y="27" width="102" height="74" rx="10" fill="${GLASS}"/>
  <circle cx="64" cy="64" r="9" fill="${HOUSING}"/>
  <path d="M48.4 48.4a22 22 0 0 0 0 31.2M79.6 48.4a22 22 0 0 1 0 31.2M37.1 37.1a38 38 0 0 0 0 53.8M90.9 37.1a38 38 0 0 1 0 53.8"
    stroke="${HOUSING}" stroke-width="7" stroke-linecap="round"/>`;

const BRAND = 'custom_components/mind_the_meeting/brand';

const icons = [
  { file: 'static/icons/16.png', size: 16, viewBox: '0 0 16 16', drawing: tiny },
  { file: 'static/icons/32.png', size: 32, viewBox: '0 0 16 16', drawing: small },
  { file: 'static/icons/48.png', size: 48, viewBox: '0 0 128 128', drawing: large },
  { file: 'static/icons/128.png', size: 128, viewBox: '0 0 128 128', drawing: large },
  { file: `${BRAND}/icon.png`, size: 256, viewBox: '0 0 128 128', drawing: large },
  { file: `${BRAND}/icon@2x.png`, size: 512, viewBox: '0 0 128 128', drawing: large },
];

const root = resolve(import.meta.dir, '..');

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const { file, size, viewBox, drawing } of icons) {
    await mkdir(dirname(resolve(root, file)), { recursive: true });
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(
      `<body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"
        viewBox="${viewBox}" fill="none" style="display:block">${drawing}</svg>`,
    );
    await page.screenshot({ path: resolve(root, file), omitBackground: true });
  }
} finally {
  await browser.close();
}
console.log(`drew ${icons.length} icons`);
