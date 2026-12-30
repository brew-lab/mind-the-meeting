/** Handles for tests on a browser that runs the extension. */
import { expect, type BrowserContext, type Page } from '@playwright/test';
import type { Answers, Settings, Status, ToBackground } from '../../src/shared/contract';
import { FILES, KEYS } from '../../src/shared/contract';
import { addPseudoLanguages } from '../../scripts/pseudo';
import { copyExtension, DRIVER_PAGE, launch, type ExtensionCopy } from './browser';
import { Meet, type MeetOptions } from './meet';
import { SEALED } from './sealed-home';

declare global {
  namespace chrome {
    /** What the browser's own extensions page can do. Only there, and not in Chrome's published types. */
    const developerPrivate: {
      updateProfileConfiguration(change: { inDeveloperMode: boolean }): Promise<void>;
      updateExtensionConfiguration(change: {
        extensionId: string;
        hostAccess?: 'ON_CLICK' | 'ON_ALL_SITES';
        errorCollection?: boolean;
      }): Promise<void>;
      getExtensionInfo(id: string): Promise<{ runtimeErrors: { message: string }[] }>;
    };
  }
}

export const KEY = SEALED.browser;

/** The content script for Meet, as the background registers it. */
const READER = 'reader';

/** Changes some settings and leaves the rest. `page` is any page of the extension. */
export async function changeSettings(page: Page, settings: Partial<Settings>): Promise<void> {
  await page.evaluate(
    async ([where, change, key, homeKey, reader]) => {
      const stored = (await chrome.storage.local.get(where))[where] as
        Partial<Settings> | undefined;
      const next: Settings = {
        haUrl: '',
        outsideUrl: '',
        name: 'Anna',
        homeKey,
        key,
        enabled: true,
        trying: false,
      };
      Object.assign(next, stored, change);
      await chrome.storage.local.set({ [where]: next });
      // From here on, pages that load are read, or no longer are.
      for (let tries = 0; tries < 100; tries++) {
        const scripts = await chrome.scripting.getRegisteredContentScripts({ ids: [reader] });
        if (scripts.length > 0 === (next.haUrl !== '' || next.trying)) return;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      throw new Error('The background did not notice the settings');
    },
    [KEYS.settings, settings, KEY, SEALED.home.open, READER] as const,
  );
}

export class Extension {
  /** What the extension wrote to consoles of its own: the service worker's and its pages'. */
  readonly console: string[] = [];
  private context!: BrowserContext;
  /** The empty extension page through which tests use chrome.*. */
  private driver!: Page;

  private constructor(
    private readonly folder: string,
    private readonly files: ExtensionCopy,
    private readonly language?: string,
  ) {}

  /** With a `language`, the extension gets the made-up translations, and the browser speaks that one. */
  static async start(folder: string, language?: string): Promise<Extension> {
    const files = await copyExtension(folder);
    if (language) await addPseudoLanguages(files.path);
    const extension = new Extension(folder, files, language);
    await extension.launch({ installed: true });
    return extension;
  }

  /** How often the starting page opened by itself. */
  welcomes = 0;

  /** The open tabs and windows with one of the extension's own pages. */
  pagesOf(file: string): Page[] {
    const url = `chrome-extension://${this.files.id}/${file}`;
    return this.context.pages().filter((page) => page.url() === url);
  }

  private async launch({ installed = false } = {}): Promise<void> {
    this.context = await launch(this.folder, this.files, this.language);
    this.context.on('console', (message) => {
      const from = message.location().url;
      if (from.startsWith('chrome-extension:')) this.console.push(message.text());
    });
    this.context.on('page', (page) => {
      if (page.url().endsWith(`/${FILES.options}`)) this.welcomes++;
    });
    if (installed) {
      // Before anything else is opened, because Chrome likes to put it into an empty tab. No other test needs it.
      await expect.poll(() => this.pagesOf(FILES.options).length).toBe(1);
      this.welcomes = 1;
      const [starting] = this.pagesOf(FILES.options);
      await this.context.newPage();
      await starting!.close();
    }
    this.driver = await this.openPage(DRIVER_PAGE);
  }

  /** Ends the browser at once, as in a crash or a shutdown. */
  close(): Promise<void> {
    return this.context.close();
  }

  /** A new browser on the same profile. Session storage is empty and the extension starts from the beginning. */
  async restart(): Promise<void> {
    await this.close();
    await this.launch();
  }

  /** What happens on an update: a new worker with empty session storage, while Meet's tabs stay as they are. */
  async reload(): Promise<void> {
    // Without developer mode Chrome turns an unpacked extension off instead of starting it again.
    const settings = await this.openExtensionsPage();
    await settings.evaluate(() =>
      chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }),
    );
    const gone = this.driver.waitForEvent('close');
    // Its page goes away with the extension, so there is no answer to wait for.
    void this.driver.evaluate(() => chrome.runtime.reload()).catch(() => undefined);
    await gone;
    this.driver = settings;
    await expect(async () => {
      await settings.goto(`chrome-extension://${this.files.id}/${DRIVER_PAGE}`);
    }).toPass({ timeout: 10_000 });
  }

  /** Gives or takes back access to Meet, as the user can under the extension's "site access". */
  async letIntoMeet(allowed: boolean): Promise<void> {
    const settings = await this.openExtensionsPage();
    await settings.evaluate(
      (change) => chrome.developerPrivate.updateExtensionConfiguration(change),
      {
        extensionId: this.files.id,
        hostAccess: allowed ? 'ON_ALL_SITES' : 'ON_CLICK',
      } as const,
    );
    await settings.close();
  }

  /** From here on, what the browser lists under "Errors" on its extensions page. It only does so for developers. */
  async watchErrors(): Promise<() => Promise<string[]>> {
    const settings = await this.openExtensionsPage();
    await settings.evaluate(async (extensionId) => {
      await chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true });
      await chrome.developerPrivate.updateExtensionConfiguration({
        extensionId,
        errorCollection: true,
      });
    }, this.files.id);
    return () =>
      settings.evaluate(async (id) => {
        const { runtimeErrors } = await chrome.developerPrivate.getExtensionInfo(id);
        return runtimeErrors.map(({ message }) => message);
      }, this.files.id);
  }

  private async openExtensionsPage(): Promise<Page> {
    const page = await this.context.newPage();
    await page.goto('chrome://extensions');
    return page;
  }

  async openMeet(options?: MeetOptions): Promise<Meet> {
    return Meet.open(await this.context.newPage(), options);
  }

  newPage(): Promise<Page> {
    return this.context.newPage();
  }

  /** Opens one of the extension's own pages in a tab. */
  async openPage(file: string): Promise<Page> {
    const page = await this.context.newPage();
    await page.goto(`chrome-extension://${this.files.id}/${file}`);
    return page;
  }

  /**
   * Opens the popup itself, as a click on the button does, and closes it again. Returns the sizes that it was seen in, which
   * are none when it never appeared.
   */
  async peekAtPopup(): Promise<{ width: number; height: number }[]> {
    return this.driver.evaluate(async () => {
      const popup = () => chrome.extension.getViews({ type: 'popup' })[0];
      const seen: { width: number; height: number }[] = [];
      // Never answers for a popup that does not appear.
      void chrome.action.openPopup().catch(() => undefined);
      for (const start = performance.now(); performance.now() - start < 700;) {
        const view = popup();
        const last = seen.at(-1);
        if (view?.document.visibilityState === 'visible') {
          const { innerWidth: width, innerHeight: height } = view;
          if (width !== last?.width || height !== last.height) seen.push({ width, height });
        }
        await new Promise((resolve) => setTimeout(resolve, 2));
      }
      popup()?.close();
      while (popup()) await new Promise((resolve) => setTimeout(resolve, 10));
      return seen;
    });
  }

  configure(settings: Partial<Settings>): Promise<void> {
    return changeSettings(this.driver, settings);
  }

  /** Sends one of the messages in the contract, as the extension's own pages do. */
  async ask<T extends ToBackground['type']>(
    message: Extract<ToBackground, { type: T }>,
  ): Promise<Answers[T]> {
    // Wrapped, because Playwright turns `undefined`, which is no answer, into `null`, which can be one.
    const [answer] = await this.driver.evaluate(async (sent) => {
      const received = (await chrome.runtime.sendMessage(sent)) as unknown;
      return received === undefined ? [] : [received];
    }, message as ToBackground);
    if (answer === undefined) throw new Error(`The background failed to answer "${message.type}"`);
    return answer as Answers[T];
  }

  status(): Promise<Status> {
    return this.ask({ type: 'get-status' });
  }

  /**
   * Makes the alarms that are set go off now instead of in half a minute, and keeps their interval. Returns how many
   * there were, which is none when the extension has nothing to repeat. Works while the service worker is stopped.
   */
  tick(): Promise<number> {
    return this.driver.evaluate(async () => {
      const alarms = await chrome.alarms.getAll();
      for (const { name, periodInMinutes } of alarms)
        await chrome.alarms.create(name, { when: Date.now(), periodInMinutes });
      return alarms.length;
    });
  }

  /** The scripts of the guided check. */
  async registeredScripts(): Promise<{ id: string }[]> {
    const all = await this.driver.evaluate(() => chrome.scripting.getRegisteredContentScripts());
    return all.filter(({ id }) => id !== READER);
  }

  /** Makes the guided check look as if it had started this much earlier. */
  async ageCheck(ms: number): Promise<void> {
    await this.driver.evaluate(
      async ([key, by]) => {
        const check = (await chrome.storage.local.get(key))[key] as { startedAt: number };
        await chrome.storage.local.set({ [key]: { ...check, startedAt: check.startedAt - by } });
      },
      [KEYS.diag, ms] as const,
    );
  }

  /** Moves the window with this page to the right, until so much of it is over the edge of the screen. */
  async hangOver(page: Page, over: number): Promise<void> {
    await page.evaluate(async (beyond) => {
      const { id } = await chrome.windows.getCurrent();
      const width = 700;
      // The screen of a headless Chromium is 800 wide. Pages are told otherwise, to go with the size of their viewport.
      const left = 800 - width + beyond;
      await chrome.windows.update(id!, { left, top: 0, width, height: 500 });
    }, over);
  }

  /** Stops the service worker, as Chrome does whenever it likes. What it had in memory is gone. */
  async stopWorker(): Promise<void> {
    const session = await this.context.newCDPSession(this.driver);
    await session.send('ServiceWorker.enable');
    await session.send('ServiceWorker.stopAllWorkers');
    await session.detach();
  }

  /** Everything the extension keeps or shows outside a page, as text. */
  async everythingKept(): Promise<string> {
    const kept = await this.driver.evaluate(async () => ({
      local: await chrome.storage.local.get(),
      session: await chrome.storage.session.get(),
      sync: await chrome.storage.sync.get(),
      alarms: await chrome.alarms.getAll(),
      badge: await chrome.action.getBadgeText({}),
      title: await chrome.action.getTitle({}),
    }));
    return JSON.stringify(kept);
  }
}
