/**
 * Makes the zip for the Chrome Web Store in release/. `--draft` makes the one for the first, unpublished upload, which
 * is needed to learn the extension's permanent ID.
 */
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from './build';

/** Made up for development, before the store gave the extension an ID. */
const STAND_IN_ID = 'mkmmjpfkkhkefjddniepaihhmjmddidc';

/** Google's font and symbols may only be passed on together with these. */
const LICENCES = ['fonts/OFL.txt', 'symbols/LICENSE.txt'];

const root = resolve(import.meta.dir, '..');
const isDraft = process.argv.includes('--draft');

const undecided: string[] = [];
const joinPage = await Bun.file(
  resolve(root, 'custom_components/mind_the_meeting/join.html'),
).text();
if (joinPage.includes(STAND_IN_ID))
  undecided.push(
    "The store's ID and public key, in custom_components/mind_the_meeting/join.html, src/manifest.json and test/support/browser.ts.",
  );
if (undecided.length && !isDraft) {
  console.error(`Not ready for the store. Still to decide:\n- ${undecided.join('\n- ')}`);
  console.error('For a first upload that is not published: bun run package --draft');
  process.exit(1);
}

// Afresh, so without made-up translations that a test build may have left in dist/.
await build();

const { key: _, ...manifest } = (await Bun.file(resolve(root, 'src/manifest.json')).json()) as {
  key: string;
  version: string;
};
const release = resolve(root, 'release');
const zip = join(release, `mind-the-meeting-${manifest.version}${isDraft ? '-draft' : ''}.zip`);
const folder = await mkdtemp(join(tmpdir(), 'mind-the-meeting-'));
try {
  await cp(resolve(root, 'dist'), folder, { recursive: true });
  // The store has a key of its own, and does not take one from the manifest.
  await Bun.write(join(folder, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  await mkdir(release, { recursive: true });
  await rm(zip, { force: true });
  await Bun.$`python3 -m zipfile -c ${zip} .`.cwd(folder);
} finally {
  await rm(folder, { recursive: true });
}

const packed = await Bun.$`python3 -m zipfile -l ${zip}`.text();
const missing = LICENCES.filter((path) => !packed.includes(path));
if (missing.length) {
  await rm(zip);
  console.error(`Not packed, because these licences are missing:\n- ${missing.join('\n- ')}`);
  process.exit(1);
}
console.log(`packed ${zip}`);
