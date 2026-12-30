/** The `test` of every spec: a pretend Home Assistant, and a browser with the extension that is set up to tell it. */
import { test as base } from '@playwright/test';
import { PretendHomeAssistant } from './home-assistant';
import { OnAir } from './on-air';

interface Fixtures {
  home: PretendHomeAssistant;
  onAir: OnAir;
}

export const test = base.extend<Fixtures>({
  // Playwright reads what a fixture needs from its first argument, which must therefore be written as an object.
  home: async ({}, use) => {
    const home = await PretendHomeAssistant.start();
    await use(home);
    await home.goAway();
  },

  onAir: async ({ home }, use, info) => {
    const onAir = await OnAir.start(info.outputPath('browser'));
    await onAir.configure({ haUrl: home.url });
    await use(onAir);
    await onAir.close();
  },
});

export { expect } from '@playwright/test';
