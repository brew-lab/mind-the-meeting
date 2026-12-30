/** The pretend Meet by itself, in a browser without the extension. */
import { expect, test as base, type Page } from '@playwright/test';
import type { Look, Plumbing, Screen } from '../fixtures/meet/look';
import { LANDING_URL } from '../fixtures/meet/serve';
import { launch } from '../support/browser';
import { Meet } from '../support/meet';

const test = base.extend<{ tab: Page }>({
  tab: async ({}, use, info) => {
    const context = await launch(info.outputPath('browser'), null);
    await use(await context.newPage());
    await context.close();
  },
});

const MIC = 'button[data-promo-anchor-id="aSBQL"]';
const CAMERA = 'button[data-promo-anchor-id="yhZxwc"]';

test('every screen has the signs that are reported of the real one', async ({ tab }) => {
  const meet = await Meet.open(tab);
  const signs = async (screen: Screen, look: Partial<Look> = {}) => {
    await meet.change({ screen, ...look });
    return tab.evaluate(() => {
      const icons = [...document.querySelectorAll('i')].map((icon) => icon.textContent);
      return {
        path: location.pathname,
        toggles: document.querySelectorAll('button[data-is-muted]').length,
        leave: document.querySelectorAll('button[jsname="CQylAd"]').length,
        chat: icons.includes('chat'),
        tiles: document.querySelectorAll('[data-participant-id]').length,
        effects: icons.includes('visual_effects'),
        exit: document.querySelectorAll('h1[jsname="r4nke"]').length,
      };
    });
  };
  const none = { chat: false, tiles: 0, effects: false, exit: 0 };
  const meeting = { path: '/abc-defg-hij', toggles: 2, leave: 1, exit: 0 };
  const before = { chat: false, tiles: 1, effects: true };
  const admitted = { chat: true, effects: false };

  expect(await signs('pre-join')).toEqual({ ...meeting, ...before, leave: 0 });
  expect(await signs('waiting')).toEqual({ ...meeting, ...before });
  expect(await signs('in-call')).toEqual({ ...meeting, ...admitted, tiles: 1 });
  expect(await signs('reconnecting')).toEqual({ ...meeting, ...none });
  const others = ['Ada', 'Grace'];
  expect(await signs('in-call', { others })).toEqual({ ...meeting, ...admitted, tiles: 3 });
  for (const screen of ['left', 'removed', 'cant-join'] as const)
    expect(await signs(screen)).toEqual({ ...meeting, ...none, toggles: 0, leave: 0, exit: 1 });
  expect(await signs('landing')).toEqual({ ...meeting, ...none, toggles: 0, leave: 0 });
  expect(await signs('in-call', { redesigned: true })).toEqual({
    ...meeting,
    ...none,
    toggles: 0,
    leave: 0,
  });
});

test('its own buttons work, and every load starts before joining', async ({ tab }) => {
  const meet = await Meet.open(tab, { url: LANDING_URL });
  await meet.click('new');
  await expect(tab.locator(MIC)).toHaveAttribute('data-is-muted', 'false');
  await meet.click('join');
  await meet.click('mic');
  await meet.click('camera');
  await meet.click('leave');
  await expect(tab.locator('h1[jsname="r4nke"]')).toHaveText('You left the meeting');
  expect((await meet.history()).map(({ screen, mic, camera }) => [screen, mic, camera])).toEqual([
    ['pre-join', true, true],
    ['in-call', true, true],
    ['in-call', false, true],
    ['in-call', false, false],
    ['left', false, false],
  ]);
  await tab.reload();
  await expect(tab.locator(MIC)).toHaveCount(1);
  expect(await meet.intrusions()).toEqual([]);
  expect(meet.console).toEqual([]);
});

test('muting changes the button in place, and a redraw replaces it', async ({ tab }) => {
  const meet = await Meet.open(tab, { look: { screen: 'in-call' } });
  const old = await tab.locator(MIC).elementHandle();
  const isSame = () => tab.locator(MIC).evaluate((now, before) => now === before, old);
  await meet.click('mic');
  await expect(tab.locator(MIC)).toHaveAttribute('data-is-muted', 'true');
  await expect(tab.locator(MIC)).toHaveAttribute('aria-label', 'Turn on microphone');
  await expect(tab.locator(`${MIC} i`)).toHaveText('mic_off');
  expect(await isSame()).toBe(true);

  const redraw = meet.redraw(300, 'toggles');
  await expect(tab.locator(MIC)).toHaveCount(0);
  await expect(tab.locator('button[jsname="CQylAd"]')).toHaveCount(1);
  await redraw;
  await expect(tab.locator(MIC)).toHaveAttribute('data-is-muted', 'true');
  expect(await isSame()).toBe(false);
});

test('a device with a problem keeps saying that it is not muted', async ({ tab }) => {
  const meet = await Meet.open(tab, {
    look: { screen: 'in-call', camera: { on: true, trouble: 'broken' } },
  });
  const camera = tab.locator(CAMERA);
  await expect(camera).toHaveAttribute('data-is-muted', 'false');
  await expect(camera).toHaveAttribute('aria-label', 'Camera problem. Show more info');
  await expect(camera.locator('svg[viewBox="0 0 12 16"]')).toHaveCount(1);
  await meet.change({ camera: { on: true, trouble: 'warning' } });
  await expect(camera).toHaveAttribute('aria-label', 'Turn off camera');
  await expect(camera.locator('svg[viewBox="0 0 12 16"]')).toHaveCount(1);
});

test('variations: languages, missing attributes, a misleading second pair', async ({ tab }) => {
  const meet = await Meet.open(tab, { look: { screen: 'in-call', language: 'de' } });
  await expect(tab.locator(MIC)).toHaveAttribute('aria-label', 'Mikrofon ausschalten');
  await meet.change({ language: 'ja' });
  await expect(tab.locator('html')).toHaveAttribute('lang', 'ja');
  await expect(tab.locator(CAMERA)).toHaveAttribute('aria-label', 'カメラをオフにする');

  await meet.change({ without: ['data-promo-anchor-id', 'jsname', 'data-is-muted'] });
  await expect(tab.locator('button[data-mute-button]')).toHaveCount(2);
  for (const gone of ['button[data-is-muted]', MIC, 'button[jsname="CQylAd"]'])
    await expect(tab.locator(gone)).toHaveCount(0);

  await meet.change({ without: [], duplicates: 'hidden' });
  await expect(tab.locator(MIC)).toHaveCount(2);
  await expect(tab.locator(MIC).first()).toBeHidden();
  await expect(tab.locator(MIC).first()).toHaveAttribute('data-is-muted', 'true');
  await expect(tab.locator(MIC).last()).toBeVisible();
  await expect(tab.locator(MIC).last()).toHaveAttribute('data-is-muted', 'false');
});

test('enforces Trusted Types, and notices what others do to it', async ({ tab }) => {
  const meet = await Meet.open(tab);
  const attempt = await tab.evaluate(() => {
    try {
      document.body.innerHTML = '<b>no</b>';
      return 'allowed';
    } catch (error) {
      return (error as Error).name;
    }
  });
  expect(attempt).toBe('TypeError');
  await tab.evaluate(() => {
    document.body.append(document.createElement('b'));
    document.querySelector<HTMLElement>('[data-pretend="mic"]')?.click();
  });
  expect(await meet.intrusions()).toEqual([
    expect.stringContaining('blocked by policy: require-trusted-types-for'),
    'untrusted click',
    'foreign node b',
  ]);
});

test('its floating window has buttons of its own', async ({ tab }) => {
  const meet = await Meet.open(tab, { look: { screen: 'in-call' } });
  await meet.float();
  await meet.click('mic');
  const muted = await tab.evaluate(() => {
    const { window } = documentPictureInPicture;
    return window?.document.querySelector('[jsname="hw0c9"]')?.getAttribute('data-is-muted');
  });
  expect(muted).toBe('true');
  await expect(tab.locator(MIC)).toHaveAttribute('data-is-muted', 'true');
});

test('a busy page changes hundreds of times per second', async ({ tab }) => {
  const meet = await Meet.open(tab, { look: { screen: 'in-call' } });
  await meet.busy(true);
  const changes = await tab.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let seen = 0;
        new MutationObserver((records) => (seen += records.length)).observe(document.body, {
          subtree: true,
          childList: true,
          attributes: true,
          characterData: true,
        });
        setTimeout(() => resolve(seen), 1000);
      }),
  );
  expect(changes).toBeGreaterThan(500);
  expect(await meet.intrusions()).toEqual([]);
});

const ways: Partial<Plumbing>[] = [
  { muteBy: 'enabled', cameraOffBy: 'enabled' },
  { muteBy: 'replace-track', cameraOffBy: 'replace-track' },
  { muteBy: 'gain', cameraOffBy: 'stop' },
];
for (const plumbing of ways)
  test(`really mutes by ${plumbing.muteBy} and turns the camera off by ${plumbing.cameraOffBy}`, async ({
    tab,
  }) => {
    const meet = await Meet.open(tab, { plumbing: { media: true, ...plumbing } });
    await meet.click('join');
    await meet.settled();
    // Chromium's synthetic microphone beeps once a second, so listen for longer than that.
    await expect.poll(() => meet.sending(1500), { timeout: 20_000 }).toMatchObject({ loud: true });
    expect((await meet.sending()).videoFrames).toBeGreaterThan(2);

    await meet.click('mic');
    await meet.click('camera');
    await meet.settled();
    await tab.waitForTimeout(500);
    const off = await meet.sending(1500);
    expect(off.loud).toBe(false);
    // Only taking the track away ends the packets. The other ways keep sending silence and black pictures.
    expect(off.audioPackets > 10).toBe(plumbing.muteBy !== 'replace-track');
    expect(off.videoFrames > 1).toBe(plumbing.cameraOffBy === 'enabled');

    await meet.click('mic');
    await meet.click('camera');
    await meet.settled();
    await tab.waitForTimeout(500);
    const on = await meet.sending(1500);
    expect(on.loud).toBe(true);
    expect(on.videoFrames).toBeGreaterThan(2);

    await meet.click('leave');
    await meet.settled();
    expect(meet.console).toEqual([]);
  });
