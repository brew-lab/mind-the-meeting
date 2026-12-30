/** The settings once connected, and pausing through the popup. */
import { FILES } from '../../src/shared/contract';
import { hears, inCall, NOTHING, pause } from '../support/expected';
import { KEY } from '../support/extension';
import { expect, test } from '../support/test';

test('the settings say where it sends, and test that', async ({ extension, home }) => {
  const options = await extension.openPage(FILES.options);
  await expect(options.getByText(`Mind the Meeting sends to ${home.url} as Anna.`)).toBeVisible();
  await options.getByRole('button', { name: 'Send a test' }).click();
  await expect(options.getByText('It works.')).toBeVisible();
  expect(home.last?.reason).toBe('test');

  home.mood = { kind: 'absent' };
  await options.getByRole('button', { name: 'Send a test' }).click();
  await expect(
    options.getByText("Home Assistant doesn't answer for Mind the Meeting"),
  ).toBeVisible();
});

test('the settings name the second address as well, if there is one', async ({
  extension,
  home,
}) => {
  const options = await extension.openPage(FILES.options);
  await expect(options.getByText(home.url)).toBeVisible();
  await expect(options.getByText("When that address doesn't answer")).toBeHidden();
  await extension.configure({ outsideUrl: 'https://home.example.org' });
  await expect(
    options.getByText("When that address doesn't answer, it sends to https://home.example.org."),
  ).toBeVisible();
});

test('disconnecting during a call says goodbye, and leaves Meet alone', async ({
  extension,
  home,
}) => {
  const meet = await extension.openMeet({ look: { screen: 'in-call' } });
  await hears(home, inCall(true, true));
  const options = await extension.openPage(FILES.options);
  await options.getByRole('button', { name: 'Disconnect' }).click();
  await expect(options.getByText('Disconnected.')).toBeVisible();
  await hears(home, NOTHING);
  expect(await extension.status()).toMatchObject({ configured: false, state: { phase: 'none' } });

  const { length } = home.arrivals;
  await meet.click('mic');
  await pause(1000);
  expect(home.arrivals.length).toBe(length);
  expect(meet.console).toEqual([]);
  // Kept, so that Home Assistant recognises this browser when it comes back.
  expect(await extension.everythingKept()).toContain(KEY.secret);
});

test('a browser that was removed in Home Assistant is told so here', async ({
  extension,
  home,
}) => {
  home.mood = { kind: 'says', result: 'removed', status: 410 };
  await extension.openMeet({ look: { screen: 'in-call' } });
  await expect
    .poll(async () => (await extension.status()).delivery)
    .toMatchObject({ status: 'failed', problem: 'removed' });
  const options = await extension.openPage(FILES.options);
  await expect(options.getByText('ask for a new invitation')).toBeVisible();
  const popup = await extension.openPage(FILES.popup);
  await expect(popup.getByText('ask for a new invitation')).toBeVisible();
});

test('says so when the browser keeps it out of Meet, and reads open tabs once it may', async ({
  extension,
  home,
}) => {
  const popup = await extension.openPage(FILES.popup);
  await expect(popup.getByRole('heading', { name: 'Not in a call' })).toBeVisible();
  await extension.letIntoMeet(false);
  await extension.openMeet({ look: { screen: 'in-call' } });
  await expect(popup.getByRole('heading', { name: "Can't tell" })).toBeVisible();
  await expect(popup.getByRole('button', { name: 'Allow Google Meet' })).toBeVisible();
  await pause(2000);
  expect(home.arrivals).toEqual([]);

  await extension.letIntoMeet(true);
  await hears(home, inCall(true, true));
  await expect(popup.getByRole('heading', { name: 'In a call' })).toBeVisible();
  await expect(popup.getByRole('button', { name: 'Allow Google Meet' })).toBeHidden();
});

test('the switch in the popup pauses and resumes', async ({ extension, home }) => {
  const meet = await extension.openMeet({ look: { screen: 'in-call' } });
  await hears(home, inCall(true, true));
  const popup = await extension.openPage(FILES.popup);
  const sending = popup.getByRole('switch', { name: 'Send to Home Assistant' });
  await expect(sending).toBeChecked();
  await sending.uncheck();
  await expect.poll(async () => (await extension.status()).enabled).toBe(false);
  await pause(500);
  const { length } = home.arrivals;
  await meet.click('mic');
  await expect.poll(async () => (await extension.status()).state.mic).toBe('off');
  await pause(500);
  expect(home.arrivals.length).toBe(length);

  await popup.bringToFront();
  await sending.check();
  await hears(home, inCall(false, true));
});
