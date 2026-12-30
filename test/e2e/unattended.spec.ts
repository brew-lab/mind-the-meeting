/**
 * One call in real time, in a browser that nobody is attached to, with Meet in a tab that is not in front.
 *
 * The pretend Meet draws every change at once. The real one may wait with that until its tab is shown, unless its floating
 * window is open. No extension can read what is not drawn, so that is a known limit and not tested here.
 */
import type { BrowserContext } from '@playwright/test';
import { FILES, type DiagReport } from '../../src/shared/contract';
import { firstToldAt, hears, inCall, NOTHING, pause, story } from '../support/expected';
import { DRIVER_PAGE } from '../support/browser';
import { Meet } from '../support/meet';
import { changeSettings } from '../support/extension';
import { UnattendedBrowser } from '../support/unattended';
import { expect, test } from '../support/test';

/** Opens a page of the extension, with Home Assistant's address set. */
async function openDriver(browser: UnattendedBrowser, context: BrowserContext, haUrl: string) {
  // The starting page comes first, or Chrome puts it into the empty tab that is opened here.
  await expect
    .poll(() => context.pages().some((page) => page.url().endsWith(FILES.options)))
    .toBe(true);
  const driver = await context.newPage();
  await driver.goto(`chrome-extension://${browser.extension.id}/${DRIVER_PAGE}`);
  await changeSettings(driver, { haUrl });
  return driver;
}

test('a hidden tab is followed, and a heartbeat arrives every half minute', async ({
  home,
}, info) => {
  test.setTimeout(150_000);
  const browser = await UnattendedBrowser.start(info.outputPath('browser'));
  try {
    await browser.attached(async (context) => {
      const front = await openDriver(browser, context, home.url);
      const meet = await Meet.open(await context.newPage(), {
        look: { screen: 'in-call', others: ['Ada'] },
      });
      // Someone is talking all the time, which must not look like a call that cannot be read.
      await meet.sound(true);
      await front.bringToFront();
      await hears(home, inCall(true, true));
      await meet.page.evaluate(() => {
        window.pretendMeet.later(20_000, { mic: { on: false, trouble: 'none' } });
        window.pretendMeet.later(45_000, { camera: { on: false, trouble: 'none' } });
        window.pretendMeet.later(70_000, { screen: 'left' });
      });
    });
    await pause(78_000);

    const history = await browser.attached(async (context) => {
      const page = context.pages().find((each) => each.url().includes('meet.google.com'));
      return page?.evaluate(() => window.pretendMeet.history);
    });
    const later = history?.slice(-3) ?? [];
    expect(later.map(({ hidden }) => hidden)).toEqual([true, true, true]);

    const expected = [inCall(true, true), inCall(false, true), inCall(false, false), NOTHING];
    expect(story(home)).toEqual(expected);
    // Timers of hidden tabs run once a second, and being over takes 1.5 s to believe.
    later.forEach(({ at }, index) => {
      const delay = firstToldAt(home, expected[index + 1] ?? NOTHING) - at;
      expect(delay).toBeGreaterThan(index === 2 ? 1400 : -1);
      expect(delay).toBeLessThan(index === 2 ? 6000 : 3000);
    });

    const beats = home.arrivals.filter(({ payload }) => payload?.reason === 'heartbeat');
    expect(beats.length).toBeGreaterThanOrEqual(2);
    beats.slice(1).forEach(({ at }, index) => {
      const gap = at - (beats[index]?.at ?? 0);
      expect(gap).toBeGreaterThan(25_000);
      expect(gap).toBeLessThan(35_000);
    });
  } finally {
    await browser.stop();
  }
});

test('the guided check records that Meet was hidden, and what its floating window showed', async ({
  home,
}, info) => {
  test.setTimeout(120_000);
  const browser = await UnattendedBrowser.start(info.outputPath('browser'));
  try {
    await browser.attached(async (context) => {
      const front = await openDriver(browser, context, home.url);
      const meet = await Meet.open(await context.newPage(), { look: { screen: 'in-call' } });
      await hears(home, inCall(true, true));
      await meet.float();
      await front.bringToFront();
      // Done by itself once nobody is attached, because until then no tab is hidden.
      await front.evaluate(async () => {
        await chrome.runtime.sendMessage({ type: 'diag-start', pretendHeadset: false });
        setTimeout(
          () => void chrome.runtime.sendMessage({ type: 'diag-step', step: 'background' }),
          3000,
        );
      });
    });
    await pause(6000);
    const report = await browser.attached(async (context) => {
      const driver = context.pages().find((each) => each.url().endsWith(DRIVER_PAGE));
      return driver?.evaluate(async () => {
        const answer: unknown = await chrome.runtime.sendMessage({ type: 'diag-report' });
        return answer as DiagReport;
      });
    });
    const [step] = report?.steps ?? [];
    expect(step?.matched).toBe(true);
    expect(step?.signs.map((each) => [each?.page.window, each?.page.hidden])).toEqual([
      ['tab', true],
      ['floating', false],
    ]);
    // As on the real call: the tab keeps its buttons, but the tiles move to the floating window.
    expect(step?.signs[0]).toMatchObject({ shown: { leaveButton: 1, chat: 1, person: 0 } });
    expect(step?.signs[1]).toMatchObject({ shown: { leaveButton: 1, chat: 0, person: 1 } });
    expect(step?.signs[1]?.toggles.map(({ device, muted }) => [device, muted])).toEqual([
      ['mic', 'false'],
      ['camera', 'false'],
    ]);
  } finally {
    await browser.stop();
  }
});

test('an old tab that the browser has put to sleep holds nothing up after an update', async ({
  home,
}, info) => {
  test.setTimeout(120_000);
  const browser = await UnattendedBrowser.start(info.outputPath('browser'));
  try {
    const old = await browser.attached(async (context) => {
      const driver = await openDriver(browser, context, home.url);
      const settings = await context.newPage();
      await settings.goto('chrome://extensions');
      await settings.evaluate(() =>
        chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }),
      );
      const left = await Meet.open(await context.newPage(), {
        url: 'https://meet.google.com/old-exit-tab',
        look: { screen: 'left' },
      });
      const meet = await Meet.open(await context.newPage(), { look: { screen: 'in-call' } });
      await hears(home, inCall(true, true));
      await meet.page.evaluate(() => {
        window.pretendMeet.later(8000, { mic: { on: false, trouble: 'none' } });
        window.pretendMeet.later(20_000, { screen: 'left' });
      });
      await driver.evaluate(() => void setTimeout(() => chrome.runtime.reload(), 3000));
      return left.page.url();
    });
    const asleep = await browser.freeze(old);
    await hears(home, inCall(false, true), { within: 15_000 });
    // Nothing runs in the old tab, so it leaves no doubt about whether the call is over.
    await hears(home, NOTHING, { within: 20_000 });
    asleep.close();
  } finally {
    await browser.stop();
  }
});
