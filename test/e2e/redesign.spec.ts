/** Meet changed beyond recognition: the extension must notice that it no longer knows. */
import { LANDING_URL } from '../fixtures/meet/serve';
import {
  CANNOT_TELL,
  hears,
  hearsNothingNew,
  inCall,
  lobby,
  NOTHING,
  pause,
  story,
  unsure,
} from '../support/expected';
import { expect, test } from '../support/test';

// Twenty seconds of sound in real time, and some room to notice.
const SUSPICION = { within: 40_000 };

test('a call that cannot be read is reported as degraded and unknown, never as off', async ({
  extension,
  home,
}) => {
  test.setTimeout(90_000);
  const meet = await extension.openMeet({
    look: { screen: 'in-call', redesigned: true, others: ['Ada'] },
  });
  await meet.sound(true);
  await hears(home, CANNOT_TELL, SUSPICION);
  expect((await extension.status()).state).toEqual({
    phase: 'unknown',
    mic: 'unknown',
    camera: 'unknown',
    health: 'degraded',
  });
  // A pause in the conversation is not the end of it.
  await meet.sound(false);
  await hearsNothingNew(home, 6_000);
  await meet.sound(true);
  // It stays that way for as long as it lasts.
  for (let beat = 0; beat < 2; beat++) {
    const { length } = home.payloads;
    expect(await extension.tick()).toBe(1);
    await expect.poll(() => home.payloads.length).toBeGreaterThan(length);
  }
  const said = story(home);
  expect(said.slice(said.findIndex(({ phase }) => phase === 'unknown'))).toEqual([CANNOT_TELL]);
  expect(said.filter(({ phase }) => phase !== 'unknown' && phase !== 'none')).toEqual([]);

  // And ends when Meet can be read again.
  await meet.change({ redesigned: false });
  await hears(home, inCall(true, true));
});

test('also when the page before joining could still be read', async ({ extension, home }) => {
  test.setTimeout(90_000);
  const meet = await extension.openMeet();
  await hears(home, lobby(true, true));
  await meet.change({ screen: 'in-call', redesigned: true });
  await meet.sound(true);
  await hears(home, CANNOT_TELL, SUSPICION);
});

const OFF = { on: false, trouble: 'none' } as const;

test('also when people pause, as they do', async ({ extension, home }) => {
  test.setTimeout(90_000);
  const meet = await extension.openMeet({
    look: { screen: 'in-call', redesigned: true, others: ['Ada'] },
  });
  // Never 20 seconds of sound in one go, and pauses that are long enough for the browser to call the tab silent.
  for (let turn = 0; turn < 4 && home.last?.phase !== 'unknown'; turn++) {
    await meet.sound(true);
    await pause(9_000);
    await meet.sound(false);
    await pause(4_000);
  }
  await hears(home, CANNOT_TELL);
});

test('also when the next meeting is waiting in another tab', async ({ extension, home }) => {
  test.setTimeout(90_000);
  await extension.openMeet({ look: { mic: OFF, camera: OFF } });
  await hears(home, lobby(false, false));
  const meet = await extension.openMeet({
    look: { screen: 'in-call', redesigned: true, others: ['Ada'] },
  });
  await meet.sound(true);
  await hears(home, CANNOT_TELL, SUSPICION);
  expect(story(home)).toEqual([lobby(false, false), CANNOT_TELL]);
});

test('a call without its leave button is not hidden by a lobby in another tab', async ({
  extension,
  home,
}) => {
  await extension.openMeet({ look: { mic: OFF, camera: OFF } });
  const meet = await extension.openMeet({ look: { screen: 'in-call', others: ['Ada'] } });
  await hears(home, inCall(true, true));
  await meet.page.addStyleTag({ content: '[data-pretend="leave"] { display: none }' });
  await hears(home, unsure(true, true));
});

test('sound that means nothing is not taken for a call', async ({ extension, home }) => {
  test.setTimeout(90_000);
  const landing = await extension.openMeet({ url: LANDING_URL });
  await landing.sound(true);
  const left = await extension.openMeet({ look: { screen: 'in-call' } });
  await left.sound(true);
  await hears(home, inCall(true, true));
  await left.click('leave');
  await hears(home, NOTHING);
  // Meet plays a sound on leaving. Here it lasts absurdly long, but just short of what counts.
  await left.page.waitForTimeout(24_000);
  await left.sound(false);
  await left.page.waitForTimeout(5_000);
  expect(story(home)).toEqual([inCall(true, true), NOTHING]);
  expect((await extension.status()).state.health).toBe('ok');
});
