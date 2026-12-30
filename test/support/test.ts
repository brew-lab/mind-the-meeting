/** The `test` of every spec: a pretend Home Assistant, and a browser with the extension that is set up to tell it. */
import { test as base } from '@playwright/test';
import { PretendHomeAssistant } from './home-assistant';
import { Extension } from './extension';

interface Fixtures {
  home: PretendHomeAssistant;
  extension: Extension;
}

export const test = base.extend<Fixtures>({
  // Playwright reads what a fixture needs from its first argument, which must therefore be written as an object.
  home: async ({}, use) => {
    const home = await PretendHomeAssistant.start();
    await use(home);
    await home.goAway();
  },

  extension: async ({ home }, use, info) => {
    const extension = await Extension.start(info.outputPath('browser'));
    await extension.configure({ haUrl: home.url });
    await use(extension);
    await extension.close();
  },
});

export { expect } from '@playwright/test';
