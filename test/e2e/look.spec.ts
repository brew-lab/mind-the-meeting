/** What moves, what is red, and what somebody sees who has asked for less of either. */
import type { Page } from '@playwright/test';
import { FILES } from '../../src/shared/contract';
import type { Extension } from '../support/extension';
import { expect, test } from '../support/test';

/** Opens the popup during a call and notes every movement in its two windows, from before anything is drawn. */
async function openPopup(
  extension: Extension,
): Promise<{ popup: Page; moved: () => Promise<string[]> }> {
  const popup = await extension.openPage(FILES.popup);
  await popup.addInitScript(() => {
    const moved: string[] = [];
    document.addEventListener('transitionrun', ({ target, propertyName }) => {
      const lamp = (target as Element).closest('.lamp');
      if (lamp) moved.push(`${lamp.id} ${propertyName}`);
    });
    Object.assign(window, { moved });
  });
  await popup.reload();
  await expect(popup.locator('#camera .leaf')).toBeVisible();
  const moved = () => popup.evaluate(() => (window as unknown as { moved: string[] }).moved);
  return { popup, moved };
}

test('a leaf slides when something changes, but not when the popup opens', async ({
  extension,
}) => {
  const meet = await extension.openMeet({ look: { screen: 'in-call' } });
  await meet.settled();
  await meet.click('mic');
  await expect.poll(async () => (await extension.status()).state.mic).toBe('off');
  const { popup, moved } = await openPopup(extension);
  await expect(popup.locator('#mic .leaf')).toBeHidden();
  await popup.waitForTimeout(400);
  expect(await moved()).toEqual([]);

  await meet.click('mic');
  await expect(popup.locator('#mic .leaf')).toBeVisible();
  await expect.poll(moved).toContain('mic translate');
  expect((await moved()).filter((what) => what.startsWith('camera'))).toEqual([]);
  // What the leaf has covered is gone for screen readers too, once it has passed.
  await expect(popup.locator('#mic .face')).toBeHidden();
  await expect(popup.locator('#mic .leaf')).toHaveCSS('translate', 'none');
});

test('nothing moves for those who do not want it', async ({ extension }) => {
  const meet = await extension.openMeet({ look: { screen: 'in-call' } });
  await meet.settled();
  await meet.click('mic');
  await expect.poll(async () => (await extension.status()).state.mic).toBe('off');
  const { popup, moved } = await openPopup(extension);
  await popup.emulateMedia({ reducedMotion: 'reduce' });
  await meet.click('mic');
  await expect(popup.locator('#mic .leaf')).toBeVisible();
  expect(await moved()).toEqual([]);
});

test('the setting for a call that is not joined yet is not lit', async ({ extension }) => {
  await extension.openMeet();
  const popup = await extension.openPage(FILES.popup);
  await expect(popup.locator('#camera')).toContainText('Will be on');
  await expect(popup.locator('.leaf').filter({ visible: true })).toHaveCount(0);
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
