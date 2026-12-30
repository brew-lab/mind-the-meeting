/**
 * Makes the zip for the Chrome Web Store in release/. `--draft` makes the one for the first, unpublished upload, which
 * is needed to learn the extension's permanent ID.
 */
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { INSTALL } from '../src/ui/install';
import { build } from './build';

/** Made up for development, before the store gave the extension an ID. */
const STAND_IN_ID = 'mkmmjpfkkhkefjddniepaihhmjmddidc';

const root = resolve(import.meta.dir, '..');
const isDraft = process.argv.includes('--draft');

const undecided: string[] = [];
if (INSTALL.includes('to-be-decided'))
  undecided.push('The owner of the public repository, in src/ui/install.ts.');
const joinPage = await Bun.file(resolve(root, 'custom_components/onair/join.html')).text();
if (joinPage.includes(STAND_IN_ID))
  undecided.push(
    "The store's ID and public key, in custom_components/onair/join.html, src/manifest.json and test/support/browser.ts.",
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
const zip = join(release, `onair-${manifest.version}${isDraft ? '-draft' : ''}.zip`);
const folder = await mkdtemp(join(tmpdir(), 'onair-'));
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
console.log(`packed ${zip}`);
