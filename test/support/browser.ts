/** How every test browser is started, and the copy of the extension that it loads. */
import { existsSync } from 'node:fs';
import { cp, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type BrowserContext } from '@playwright/test';
import { FILES } from '../../src/shared/contract';

const DIST = fileURLToPath(new URL('../../dist', import.meta.url));

/**
 * What each page is shown in. The browser makes a popup 600 high at most. On Windows, the frame of a window takes 16 of its
 * width and up to 80 of its height, so a window of 480 x 760 has about this much inside.
 */
export const SIZES = {
  [FILES.popup]: { width: 320, height: 600 },
  [FILES.options]: { width: 720, height: 760 },
  [FILES.connect]: { width: 464, height: 680 },
  [FILES.check]: { width: 404, height: 560 },
};

/** An empty page inside the extension from which tests can use chrome.* without any of our own pages running. */
export const DRIVER_PAGE = 'driver.html';

/** Stands for this computer, as Home Assistant's own name does at home. Unlike 127.0.0.1, others could use it. */
export const HOME_NAME = 'homeassistant.local';
/** Somebody's website, which is on this computer as well. */
export const FOREIGN_NAME = 'some-news.example';

/** Flags that keep a test away from real devices, real speakers and the real internet. */
export const SAFE_FLAGS = [
  '--use-fake-device-for-media-stream',
  '--use-fake-ui-for-media-stream',
  // Silent, but tabs still count as audible. With Playwright's own --mute-audio they do not.
  '--disable-audio-output',
  '--autoplay-policy=no-user-gesture-required',
  `--host-resolver-rules=MAP ${HOME_NAME} 127.0.0.1 , MAP ${FOREIGN_NAME} 127.0.0.1 , MAP * ~NOTFOUND , EXCLUDE 127.0.0.1`,
];

/** A second lock on the speakers, should the flag above ever stop working: there is no sound server here. */
export const SAFE_ENVIRONMENT = { ...process.env, PULSE_SERVER: 'unix:/nonexistent' };

/** Flags of Playwright's own that hide what a real browser does to tabs, sound and extensions. */
const UNWANTED_FLAGS = [
  '--mute-audio',
  '--disable-background-timer-throttling',
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
];

export interface ExtensionCopy {
  id: string;
  path: string;
}

/** From the key in the manifest, so that it is the same wherever the extension is. A unit test compares the two. */
export const EXTENSION_ID = 'anpojpipfdjgaipfhnhfpolhhmkjlfme';

/** Copies dist/ to where a test can change it, and adds the page for tests. Everything else stays as people get it. */
export async function copyExtension(folder: string): Promise<ExtensionCopy> {
  if (!existsSync(join(DIST, 'manifest.json')))
    throw new Error('There is no dist/ to test. Run "bun run build" first.');
  const path = join(folder, 'extension');
  await mkdir(folder, { recursive: true });
  await cp(DIST, path, { recursive: true });
  await writeFile(join(path, DRIVER_PAGE), '<!doctype html><title>Test driver</title>');
  return { path, id: EXTENSION_ID };
}

export function extensionFlags({ path }: ExtensionCopy): string[] {
  return [`--disable-extensions-except=${path}`, `--load-extension=${path}`];
}

/**
 * Starts Chromium in its new headless mode, which runs extensions. The same `folder` gives the same profile. The language
 * is that of the browser itself, as its user has it.
 */
export function launch(
  folder: string,
  extension: ExtensionCopy | null,
  language = 'en-US',
): Promise<BrowserContext> {
  return chromium.launchPersistentContext(join(folder, 'profile'), {
    channel: 'chromium',
    // How Chromium learns it on Linux, where the tests run.
    env: { ...SAFE_ENVIRONMENT, LANGUAGE: language },
    // Otherwise Playwright tells pages that it is American English.
    locale: language,
    args: [...SAFE_FLAGS, ...(extension ? extensionFlags(extension) : [])],
    ignoreDefaultArgs: UNWANTED_FLAGS,
  });
}
