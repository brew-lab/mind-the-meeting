/** Handles for tests on one tab with the pretend Meet in it. */
import type { ConsoleMessage, Page } from '@playwright/test';
import type { Look, Plumbing, ToggleName } from '../fixtures/meet/look';
import type { PretendMeet } from '../fixtures/meet/page';
import { MEETING_URL, serveMeet } from '../fixtures/meet/serve';

export interface MeetOptions {
  look?: Partial<Look>;
  plumbing?: Partial<Plumbing>;
  url?: string;
}

type Button = ToggleName | 'join' | 'ask' | 'leave' | 'rejoin' | 'home' | 'new';

export class Meet {
  /** Everything that ended up in this tab's console, errors that nobody caught included. */
  readonly console: string[] = [];

  private constructor(readonly page: Page) {
    page.on('console', (message: ConsoleMessage) =>
      this.console.push(`${message.type()}: ${message.text()} (${message.location().url})`),
    );
    page.on('pageerror', (error) => this.console.push(`uncaught: ${error.stack ?? error.message}`));
  }

  static async open(page: Page, options: MeetOptions = {}): Promise<Meet> {
    const { look = {}, plumbing = {}, url = MEETING_URL } = options;
    const meet = new Meet(page);
    await serveMeet(page, { look, plumbing });
    await page.goto(url);
    await meet.settled();
    return meet;
  }

  /** Clicks a button as a person would. */
  async click(button: Button): Promise<void> {
    // Of two visible pairs of toggles, the last one is the real one.
    await this.page.locator(`[data-pretend="${button}"]`).filter({ visible: true }).last().click();
  }

  /** Changes what cannot be clicked, such as being let in or losing a device. */
  async change(look: Partial<Look>): Promise<void> {
    await this.page.evaluate((next) => window.pretendMeet.change(next), look);
  }

  async redraw(gone = 0, what: 'everything' | 'toggles' = 'everything'): Promise<void> {
    await this.page.evaluate(([ms, part]) => window.pretendMeet.redraw(ms, part), [
      gone,
      what,
    ] as const);
  }

  /** Opens the floating window. */
  float(): Promise<void> {
    return this.page.evaluate(() => window.pretendMeet.float());
  }

  sound(on: boolean): Promise<void> {
    return this.page.evaluate((value) => window.pretendMeet.sound(value), on);
  }

  busy(on: boolean): Promise<void> {
    return this.page.evaluate((value) => window.pretendMeet.busy(value), on);
  }

  /** Meet looking for a headset. True when it found one. */
  connectHeadset(ask: boolean): Promise<boolean> {
    return this.page.evaluate((value) => window.pretendMeet.connectHeadset(value), ask);
  }

  /** Waits until microphone, camera and connections have caught up with the clicks. */
  settled(): Promise<void> {
    return this.page.evaluate(() => window.pretendMeet.settled());
  }

  history(): Promise<PretendMeet['history']> {
    return this.page.evaluate(() => window.pretendMeet.history);
  }

  /** What was done to the page by someone other than the page and the user. */
  intrusions(): Promise<string[]> {
    return this.page.evaluate(() => window.pretendMeet.intrusions);
  }

  surroundings(): Promise<ReturnType<PretendMeet['surroundings']>> {
    return this.page.evaluate(() => window.pretendMeet.surroundings());
  }

  html(): Promise<string> {
    return this.page.evaluate(() => document.documentElement.outerHTML);
  }

  /** What the page sends per second, measured over a moment. */
  async sending(ms = 1000): Promise<{ audioPackets: number; loud: boolean; videoFrames: number }> {
    const sent = () => this.page.evaluate(() => window.pretendMeet.sent());
    const before = await sent();
    await this.page.waitForTimeout(ms);
    const after = await sent();
    if (!before || !after) throw new Error('Open this page with { plumbing: { media: true } }');
    const seconds = ms / 1000;
    return {
      audioPackets: (after.audioPackets - before.audioPackets) / seconds,
      loud: after.audioEnergy - before.audioEnergy > 1e-6,
      videoFrames: (after.videoFrames - before.videoFrames) / seconds,
    };
  }
}
