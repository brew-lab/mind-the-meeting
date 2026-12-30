/**
 * A browser that tests can let go of. While Playwright is attached to a browser, no tab in it is ever hidden and no
 * service worker goes to sleep. Here a test connects, sets things up, and disconnects; the browser then runs exactly as
 * it would on someone's desk, and the pretend Home Assistant writes down what comes out.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, type BrowserContext } from '@playwright/test';
import {
  copyExtension,
  extensionFlags,
  SAFE_ENVIRONMENT,
  SAFE_FLAGS,
  type ExtensionCopy,
} from './browser';
import { pause } from './expected';

export class UnattendedBrowser {
  private constructor(
    private readonly child: ChildProcess,
    private readonly address: string,
    readonly extension: ExtensionCopy,
  ) {}

  static async start(folder: string): Promise<UnattendedBrowser> {
    const extension = await copyExtension(folder);
    const profile = join(folder, 'profile');
    await mkdir(profile, { recursive: true });
    const child = spawn(
      chromium.executablePath(),
      [
        '--headless=new',
        '--remote-debugging-port=0',
        `--user-data-dir=${profile}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--no-sandbox',
        // Otherwise it waits 25 seconds for this computer's keyring before it opens the first website.
        '--password-store=basic',
        ...SAFE_FLAGS,
        ...extensionFlags(extension),
      ],
      { env: SAFE_ENVIRONMENT, stdio: 'ignore' },
    );
    process.once('exit', () => child.kill());
    try {
      return new UnattendedBrowser(child, await addressIn(profile), extension);
    } catch (error) {
      child.kill();
      throw error;
    }
  }

  /** Connects for as long as `work` takes. Tabs stay open afterwards. */
  async attached<T>(work: (context: BrowserContext) => Promise<T>): Promise<T> {
    const browser = await chromium.connectOverCDP(this.address);
    try {
      const [context] = browser.contexts();
      if (!context) throw new Error('This browser has no window');
      return await work(context);
    } finally {
      await browser.close(); // Only disconnects, because Playwright did not start it.
    }
  }

  /**
   * Puts a tab to sleep, as Chrome does with a tab that has been in the background for minutes. Only from the outside,
   * because a tab that Playwright is attached to stays awake. It sleeps for as long as the returned connection is open.
   */
  async freeze(url: string): Promise<WebSocket> {
    const targets = (await (await fetch(`${this.address}/json/list`)).json()) as {
      url: string;
      webSocketDebuggerUrl: string;
    }[];
    const target = targets.find((each) => each.url === url);
    if (!target) throw new Error(`No tab with ${url}`);
    const connection = new WebSocket(target.webSocketDebuggerUrl);
    await once(connection, 'open');
    const params = { state: 'frozen' };
    connection.send(JSON.stringify({ id: 1, method: 'Page.setWebLifecycleState', params }));
    await once(connection, 'message');
    return connection;
  }

  async stop(): Promise<void> {
    if (this.child.exitCode !== null || this.child.signalCode !== null) return;
    const exited = new Promise((resolve) => this.child.once('exit', resolve));
    this.child.kill();
    await exited;
  }
}

function once(connection: WebSocket, event: 'open' | 'message'): Promise<void> {
  return new Promise((resolve, reject) => {
    connection.addEventListener(event, () => resolve(), { once: true });
    connection.addEventListener('close', () => reject(new Error('The tab went away')));
  });
}

/** Chromium writes the port that it chose into its profile. */
async function addressIn(profile: string): Promise<string> {
  for (let attempt = 0; attempt < 100; attempt++) {
    const text = await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '');
    const [port] = text.split('\n');
    if (port) return `http://127.0.0.1:${port}`;
    await pause(100);
  }
  throw new Error('Chromium did not start');
}
