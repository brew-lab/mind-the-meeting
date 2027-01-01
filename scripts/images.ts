/**
 * Draws every icon and picture from its source in brand/ and puts it where it is used. Run with `bun scripts/images.ts`.
 * With ImageMagick the files get smaller. brand/images/social.<language>.html becomes a social image of its own.
 */
import { copyFile, mkdir, readdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import { PAINT } from '../brand/draw';
import { lockup, mark, marquee, social, tile } from '../brand/scenes';
import { framePicture } from '../brand/things';

const root = resolve(import.meta.dir, '..');
const brand = resolve(root, 'brand');
const INTEGRATION = 'custom_components/mind_the_meeting/brand';

// ---- What brand/*.ts draws ------------------------------------------------------------------------------------------

const letters = await Bun.file(resolve(brand, 'letters.svg')).text();
const drawn = {
  'mark.svg': mark(96),
  'mark-48.svg': mark(48, { width: 18 }),
  'mark-32.svg': mark(32, { width: 22 }),
  'touch-icon.svg': mark(180, { square: true }),
  'lockup.svg': lockup(letters, '#1d1c1b'),
  'lockup-dark.svg': lockup(letters, '#ebe9e6'),
  'images/parts/social.svg': social(),
  'images/parts/marquee.svg': marquee(),
  'images/parts/tile.svg': tile(),
};
for (const [file, picture] of Object.entries(drawn)) await Bun.write(resolve(brand, file), picture);

/** The stylesheets that have the frame of a notice in them, first for light and then for dark. */
for (const file of [
  'src/ui/style.css',
  'site/src/styles/style.css',
  'custom_components/mind_the_meeting/join.html',
]) {
  const path = resolve(root, file);
  const frames = [PAINT.light, PAINT.dark].map(
    ({ line }) => `url("data:image/svg+xml,${framePicture(line).replaceAll('#', '%23')}")`,
  );
  const text = await Bun.file(path).text();
  await Bun.write(
    path,
    text.replace(/(?<=--frame: )url\("[^"]*"\)/g, () => frames.shift()!),
  );
}

// ---- Pictures of them ------------------------------------------------------------------------------------------------

/** `edge` is empty room on each side: the store wants 96 pixels of icon in 128. */
const icons = [
  { file: 'static/icons/16.png', from: 'mark-16.svg', size: 16 },
  { file: 'static/icons/32.png', from: 'mark-32.svg', size: 32 },
  { file: 'static/icons/48.png', from: 'mark-48.svg', size: 48 },
  { file: 'static/icons/128.png', from: 'mark.svg', size: 128, edge: 16 },
  { file: `${INTEGRATION}/icon.png`, from: 'mark.svg', size: 256 },
  { file: `${INTEGRATION}/icon@2x.png`, from: 'mark.svg', size: 512 },
  { file: 'site/public/touch-icon.png', from: 'touch-icon.svg', size: 180, solid: true },
];

const pictures = [
  { file: 'docs/store/tile-440x280.png', from: 'parts/tile.svg', width: 440, height: 280 },
  { file: 'docs/store/marquee-1400x560.png', from: 'parts/marquee.svg', width: 1400, height: 560 },
  ...(await readdir(resolve(brand, 'images')))
    .filter((name) => /^social.*\.html$/.test(name))
    .map((from) => ({
      file: `site/public/${from.replace('.html', '.png')}`,
      from,
      width: 1280,
      height: 640,
    })),
];

/** Real screens, photographed by hand, with a line of ours. The store shows them in this order. */
const screens = ['popup', 'start', 'connect', 'sensors', 'automation'];

/** Used as they are. */
const copies = [
  ['brand/mark.svg', 'static/mark.svg'],
  ['brand/mark.svg', 'site/public/mark.svg'],
  ['brand/mark-32.svg', 'site/public/favicon.svg'],
  ['brand/lockup.svg', 'site/public/lockup.svg'],
  ['brand/lockup-dark.svg', 'site/public/lockup-dark.svg'],
  ['site/public/social.png', 'docs/images/social.png'],
] as const;

const browser = await chromium.launch();

async function shoot(file: string, url: string, width: number, height: number, solid: boolean) {
  const path = resolve(root, file);
  await mkdir(dirname(path), { recursive: true });
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path, omitBackground: !solid });
  await page.close();
  if (Bun.which('magick')) {
    // Home Assistant asks for interlaced icons.
    const interlace = file.startsWith(INTEGRATION) ? ['-interlace', 'PNG'] : [];
    const kind = solid ? ['-alpha', 'off', `PNG24:${path}`] : [`PNG32:${path}`];
    await Bun.$`magick ${path} -strip -define png:compression-level=9 ${interlace} ${kind}`;
  }
  console.log(file);
}

for (const { file, from, size, edge = 0, solid = false } of icons) {
  const drawing = Buffer.from(await Bun.file(resolve(brand, from)).arrayBuffer()).toString(
    'base64',
  );
  const page = `<body style="margin:${edge}px"><img src="data:image/svg+xml;base64,${drawing}" width="${size - 2 * edge}" style="display:block">`;
  await shoot(file, `data:text/html,${encodeURIComponent(page)}`, size, size, solid);
}
for (const { file, from, width, height } of pictures)
  await shoot(file, pathToFileURL(resolve(brand, 'images', from)).href, width, height, true);

for (const [index, name] of screens.entries()) {
  const url = `${pathToFileURL(resolve(brand, 'images/store.html')).href}#${name}`;
  await shoot(`docs/store/screenshot-${index + 1}-${name}.png`, url, 1280, 800, true);
}

await browser.close();
for (const [from, to] of copies) await copyFile(resolve(root, from), resolve(root, to));
