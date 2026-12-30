/** Seeing it work before there is a Home Assistant to tell. */
import { FILES } from '../../src/shared/contract';
import { pause } from '../support/expected';
import { expect, test } from '../support/test';

const IN_CALL = { screen: 'in-call' } as const;

test.beforeEach(({ extension }) => extension.configure({ haUrl: '', name: '', key: null }));

test('the popup shows a call, nobody is told, and it can be stopped', async ({
  extension,
  home,
}) => {
  const meet = await extension.openMeet({ look: IN_CALL });
  const popup = await extension.openPage(FILES.popup);
  await expect(popup.getByRole('heading', { name: 'Not connected yet' })).toBeVisible();
  await expect(popup.getByText('Shows your next call here. Nothing is sent.')).toBeVisible();
  await expect(popup.getByRole('button', { name: 'Guided check' })).toBeHidden();

  // The call that is going on already will do.
  await popup.getByRole('button', { name: 'Try it here first' }).click();
  await expect(popup.getByRole('heading', { name: 'In a call' })).toBeFocused();
  await expect(popup.getByText('Only shown here. Nothing is sent.')).toBeVisible();
  await expect(popup.getByRole('button', { name: 'Set up' })).toBeVisible();
  await expect(popup.getByRole('button', { name: 'Guided check' })).toBeVisible();
  await expect(popup.getByRole('switch')).toBeHidden();
  await meet.click('mic');
  await expect(popup.locator('#mic')).toContainText('Off');
  await expect(popup.locator('#camera')).toContainText('On');
  await extension.tick();

  await popup.getByRole('button', { name: 'Stop' }).click();
  await expect(popup.getByRole('heading', { name: 'Not connected yet' })).toBeFocused();
  await meet.click('mic');
  await pause(1000);
  expect(await extension.status()).toMatchObject({ trying: false, state: { phase: 'none' } });
  expect(await extension.everythingKept()).not.toContain('in_call');
  expect(home.arrivals).toEqual([]);
});

test('until Meet has answered, it says that it cannot tell', async ({ extension }) => {
  const meet = await extension.openMeet({ look: IN_CALL });
  const popup = await extension.openPage(FILES.popup);
  // Every title that somebody could have seen, however short.
  await popup.evaluate(() => {
    const title = document.querySelector('#title')!;
    const seen: string[] = [];
    const look = () => title.checkVisibility() && seen.push(title.textContent);
    new MutationObserver(look).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
    });
    Object.assign(window, { seen });
  });
  await meet.page.evaluate(() => {
    setTimeout(() => {
      for (const end = Date.now() + 2000; Date.now() < end;);
    }, 100);
  });
  await pause(200);
  await popup.getByRole('button', { name: 'Try it here first' }).click();
  await expect(popup.getByRole('heading', { name: "Can't tell" })).toBeVisible();
  await expect(popup.locator('#camera')).toContainText("Can't tell");
  await expect(popup.locator('#mic')).toContainText("Can't tell");
  await expect(popup.getByRole('heading', { name: 'In a call' })).toBeVisible();
  const seen = await popup.evaluate(() => (window as unknown as { seen: string[] }).seen);
  expect(new Set(seen)).toEqual(new Set(["Can't tell", 'In a call']));
});

test('it starts and stops on the starting page, and ends with the browser', async ({
  extension,
  home,
}) => {
  const start = await extension.openPage(FILES.options);
  const how = start.getByText('Open Google Meet in this browser and start a call.');
  await expect(how).toBeHidden();
  await start.getByRole('button', { name: 'Try it here first' }).click();
  await expect(how).toBeVisible();
  await expect(start.getByRole('button', { name: 'Open the guided check' })).toBeVisible();
  await start.getByRole('button', { name: 'Stop' }).click();
  await expect(how).toBeHidden();
  expect((await extension.status()).trying).toBe(false);

  await start.getByRole('button', { name: 'Try it here first' }).click();
  await extension.openMeet({ look: IN_CALL });
  await expect.poll(async () => (await extension.status()).state.phase).toBe('in_call');
  await extension.restart();
  await extension.openMeet({ look: IN_CALL });
  await pause(1000);
  expect(await extension.status()).toMatchObject({ trying: false, state: { phase: 'none' } });
  const popup = await extension.openPage(FILES.popup);
  await expect(popup.getByRole('heading', { name: 'Not connected yet' })).toBeVisible();
  expect(home.arrivals).toEqual([]);
});

test('the guided check works too, and not once it has stopped', async ({ extension, home }) => {
  await extension.configure({ trying: true });
  const check = await extension.openPage(FILES.check);
  const start = check.getByRole('button', { name: 'Start the check' });
  await start.click();
  const meet = await extension.openMeet();
  await expect.poll(async () => (await extension.ask({ type: 'diag-status' })).hooked).toBe(true);
  const done = check.getByRole('button', { name: "I've done that" });
  await done.click();
  await expect(check.getByText('Step 1 of 8')).toBeVisible();
  await done.click();
  await expect(check.getByText('Before you join: matched.')).toBeVisible();
  await check.getByRole('button', { name: 'End the check here' }).click();
  await check.getByRole('button', { name: 'Start again' }).click();

  await extension.configure({ trying: false });
  await start.click();
  await expect(check.getByText("Mind the Meeting isn't reading Meet now.")).toBeVisible();
  expect(await extension.registeredScripts()).toEqual([]);
  expect(meet.console).toEqual([]);
  expect(home.arrivals).toEqual([]);
});
