/** What moves and what must not, what is lit, and what has to be in sight. */
import type { Page } from '@playwright/test';
import { FILES, type Invitation } from '../../src/shared/contract';
import { DRIVER_PAGE, SIZES } from '../support/browser';
import type { Extension } from '../support/extension';
import { expect, test } from '../support/test';

/** Opens the popup during a call and notes every movement of its two devices, from before anything is drawn. */
async function openPopup(
  extension: Extension,
): Promise<{ popup: Page; moved: () => Promise<string[]> }> {
  const popup = await extension.openPage(FILES.popup);
  await popup.addInitScript(() => {
    const moved: string[] = [];
    document.addEventListener('transitionrun', ({ target, propertyName }) => {
      const device = (target as Element).closest('.device');
      if (device) moved.push(`${device.id} ${propertyName}`);
    });
    Object.assign(window, { moved });
  });
  await popup.reload();
  await expect(popup.locator('#camera .light')).toBeVisible();
  const moved = () => popup.evaluate(() => (window as unknown as { moved: string[] }).moved);
  return { popup, moved };
}

test('a light comes on when something changes, but not when the popup opens', async ({
  extension,
}) => {
  const meet = await extension.openMeet({ look: { screen: 'in-call' } });
  await meet.settled();
  await meet.click('mic');
  await expect.poll(async () => (await extension.status()).state.mic).toBe('off');
  const { popup, moved } = await openPopup(extension);
  await expect(popup.locator('#mic .light')).toBeHidden();
  await popup.waitForTimeout(400);
  expect(await moved()).toEqual([]);

  await meet.click('mic');
  await expect(popup.locator('#mic .light')).toBeVisible();
  await expect.poll(moved).toContain('mic scale');
  expect((await moved()).filter((what) => what.startsWith('camera'))).toEqual([]);
  await expect(popup.locator('#mic .light')).toHaveCSS('scale', 'none');
});

test('screen readers get the new word at once, and not both while the light comes on', async ({
  extension,
}) => {
  const meet = await extension.openMeet({ look: { screen: 'in-call' } });
  await meet.settled();
  const popup = await extension.openPage(FILES.popup);
  const reading = popup.getByRole('status');
  await expect(popup.locator('#mic')).toHaveAttribute('data-live');
  // So slow that it is always on its way.
  await popup.addStyleTag({ content: ':root { --spatial-fast: 60s linear !important }' });
  for (const [word, other] of [
    ['Off', 'On'],
    ['On', 'Off'],
  ] as const) {
    await meet.click('mic');
    await expect(popup.locator('#mic .light')).toBeVisible();
    await expect(reading).toMatchAriaSnapshot(`
      - status:
        - heading "In a call"
        - list:
          - listitem: Camera On
          - listitem: Microphone ${word}
    `);
    expect(await popup.locator('#mic').ariaSnapshot()).not.toContain(other);
  }
});

test('the popup opens at its full height, and its devices stay where they are', async ({
  extension,
}) => {
  const meet = await extension.openMeet();
  await meet.settled();
  const popup = await extension.openPage(FILES.popup);
  await popup.addInitScript(() => {
    const heights: number[] = [];
    addEventListener('DOMContentLoaded', () =>
      new ResizeObserver(() => {
        if (document.querySelector('#content')!.checkVisibility())
          heights.push(document.body.offsetHeight);
      }).observe(document.body),
    );
    Object.assign(window, { heights });
  });
  const heights = () =>
    popup.evaluate(() => (window as unknown as { heights: number[] }).heights.length);
  for (let opened = 0; opened < 10; opened++) {
    await popup.reload();
    await expect(popup.getByRole('heading', { name: 'About to join' })).toBeVisible();
    await popup.waitForTimeout(150);
    expect(await heights()).toBe(1);
  }

  const place = () => popup.locator('.devices').boundingBox();
  const before = await place();
  await meet.click('join');
  await expect(popup.getByRole('heading', { name: 'In a call' })).toBeVisible();
  expect(await place()).toEqual(before);
});

test('the popup under the button appears at every click, and never as a dot', async ({
  extension,
}) => {
  for (let click = 0; click < 15; click++) {
    if (click % 3 === 0) await extension.stopWorker();
    const sizes = await extension.peekAtPopup();
    expect(sizes.length, `click ${click}`).toBeGreaterThan(0);
    for (const { width, height } of sizes) {
      expect(width).toBe(320);
      expect(height).toBeGreaterThan(280);
    }
  }
});

test('with long words the two links stay apart, and beside each other', async ({ extension }) => {
  const popup = await extension.openPage(FILES.popup);
  await expect(popup.locator('#open-check')).toBeVisible();
  const hit = await popup.evaluate(() => {
    const [settings, check] = ['open-settings', 'open-check'].map((id) =>
      document.getElementById(id)!,
    );
    // As long as in German.
    settings!.querySelector('span')!.textContent = 'Einstellungen';
    check!.querySelector('span')!.textContent = 'Geführte Überprüfung';
    const { left, right, top, bottom } = settings!.getBoundingClientRect();
    const corners = [left, right].flatMap((x) => [top, bottom].map((y) => [x, y] as const));
    const middle = [(left + right) / 2, (top + bottom) / 2] as const;
    const inside = corners.map(
      ([x, y]) => [x + Math.sign(middle[0] - x) * 9, y + Math.sign(middle[1] - y)] as const,
    );
    return {
      buttons: inside.map(([x, y]) => document.elementFromPoint(x, y)?.closest('button')?.id),
      isBeside: check!.getBoundingClientRect().left >= right,
      lines: settings!.querySelector('span')!.getClientRects().length,
    };
  });
  expect(hit).toEqual({ buttons: Array(4).fill('open-settings'), isBeside: true, lines: 1 });
});

test('what somebody agrees to is never covered, and in English it is all in sight', async ({
  extension,
}) => {
  const driver = await extension.openPage(DRIVER_PAGE);
  const page = await extension.openPage(FILES.connect);
  const { width, height } = SIZES[FILES.connect];
  for (const haUrl of ['', 'http://homeassistant.local:8123'])
    for (const origin of [
      'https://home.example.org',
      'http://homeassistant.local:8123',
      'http://home.example.org:8123',
    ])
      // The last two are as if the page were enlarged.
      for (const zoom of [1, 1.1, 1.25]) {
        await extension.configure({ haUrl, trying: true });
        const invitation: Invitation = { origin, code: 'ABCDEFGH23' };
        await driver.evaluate(
          (kept) => chrome.storage.session.set({ invitation: kept }),
          invitation,
        );
        await page.setViewportSize({
          width: Math.round(width / zoom),
          height: Math.round(height / zoom),
        });
        await page.reload();
        await expect(page.getByRole('heading', { name: 'Connect to' })).toBeFocused();
        const { covered, below } = await page.evaluate(() => {
          const form = document.querySelector('#form')!.getBoundingClientRect();
          const texts = [...document.querySelectorAll('#ask > :not(form)')];
          return {
            covered: texts
              .filter((text) => text.getBoundingClientRect().bottom > form.top)
              .map((text) => text.textContent),
            below: document.querySelector('#connect')!.getBoundingClientRect().bottom > innerHeight,
          };
        });
        expect({ haUrl, origin, zoom, covered }).toEqual({ haUrl, origin, zoom, covered: [] });
        if (zoom === 1) expect({ haUrl, origin, below }).toEqual({ haUrl, origin, below: false });
      }
});

test('the button of the guided check stays where it is, and the next step is read out', async ({
  extension,
}) => {
  const check = await extension.openPage(FILES.check);
  await check.setViewportSize(SIZES[FILES.check]);
  const top = async (id: string) => (await check.locator(id).boundingBox())!.y;
  await check.getByRole('button', { name: 'Start the check' }).click();
  const { y } = (await check.locator('#prepared').boundingBox())!;
  // No page of Meet has loaded since.
  await check.locator('#prepared').click();
  await expect(check.locator('#not-loaded')).toBeVisible();
  expect(await top('#prepared')).toBe(y);
  await check.locator('#prepared').click();
  for (let step = 1; step <= 7; step++) {
    const notice = check.getByRole('status').filter({ hasText: `Step ${step} of 8` });
    await expect(notice.getByRole('heading')).toBeVisible();
    expect(await top('#done')).toBe(y);
    await check.locator('#done').click();
    await expect(check.locator('#step-result')).toHaveClass('note');
    expect(await top('#done')).toBe(y);
    await check.locator('#continue').click();
  }
  // To have left is the one thing that is true without a call.
  await check.locator('#done').click();
  await expect(check.locator('#save')).toBeVisible();
  expect(await top('#save')).toBe(y);
});

test('nothing moves for those who do not want it', async ({ extension }) => {
  const meet = await extension.openMeet({ look: { screen: 'in-call' } });
  await meet.settled();
  await meet.click('mic');
  await expect.poll(async () => (await extension.status()).state.mic).toBe('off');
  const { popup, moved } = await openPopup(extension);
  await popup.emulateMedia({ reducedMotion: 'reduce' });
  await meet.click('mic');
  await expect(popup.locator('#mic .light')).toBeVisible();
  expect(await moved()).toEqual([]);
});

test('the setting for a call that is not joined yet is not lit', async ({ extension }) => {
  await extension.openMeet();
  const popup = await extension.openPage(FILES.popup);
  await expect(popup.locator('#camera')).toContainText('Will be on');
  await expect(popup.locator('.light').filter({ visible: true })).toHaveCount(0);
});

test('the letters are those that come with the extension', async ({ extension }) => {
  const popup = await extension.openPage(FILES.popup);
  await expect(popup.getByRole('heading').first()).toBeVisible();
  const loaded = () =>
    popup.evaluate(() => [...document.fonts].map(({ family, status }) => `${family} ${status}`));
  await expect.poll(loaded).toEqual([expect.stringMatching(/Google Sans Flex.* loaded/)]);
});

test('the warning on the button is not red', async ({ extension }) => {
  const popup = await extension.openPage(FILES.popup);
  const color = () => popup.evaluate(() => chrome.action.getBadgeBackgroundColor({}));
  await expect.poll(color).toEqual([0x52, 0x45, 0x2f, 255]);
});
