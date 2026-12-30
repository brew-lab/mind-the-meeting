/** A call from start to finish, as Home Assistant hears about it. */
import { DIRECT_CALL_URL, LANDING_URL, NEW_MEETING_URL } from '../fixtures/meet/serve';
import {
  firstToldAt,
  hears,
  hearsNothingNew,
  inCall,
  lobby,
  NOTHING,
  pause,
  story,
  unsure,
  type Told,
} from '../support/expected';
import { expect, test } from '../support/test';

test('follows a call from before joining until after leaving', async ({ extension, home }) => {
  const meet = await extension.openMeet();
  const expected: Told[] = [];
  const then = async (told: Told) => {
    await hears(home, told);
    expected.push(told);
  };
  await then(lobby(true, true));
  await meet.click('camera');
  await then(lobby(true, false));
  await meet.click('join');
  await then(inCall(true, false));
  await meet.click('mic');
  await then(inCall(false, false));
  await meet.click('camera');
  await then(inCall(false, true));
  await meet.click('mic');
  await then(inCall(true, true));
  await meet.click('leave');
  await then(NOTHING);

  await hearsNothingNew(home, 1500);
  // Nothing in between either: no flicker, and no "off" or "unknown" on the way from one to the next.
  expect(story(home)).toEqual(expected);
});

test('is quick to say that something went on, and waits a moment before saying it is over', async ({
  extension,
  home,
}) => {
  const meet = await extension.openMeet({ look: { mic: { on: false, trouble: 'none' } } });
  await hears(home, lobby(false, true));
  await meet.click('join');
  await hears(home, inCall(false, true));
  await meet.click('mic');
  await hears(home, inCall(true, true));
  await meet.click('leave');
  await hears(home, NOTHING);

  const history = await meet.history();
  const shownAt = (screen: string, mic: boolean) =>
    history.find((entry) => entry.screen === screen && entry.mic === mic)?.at ?? NaN;
  expect(firstToldAt(home, inCall(false, true)) - shownAt('in-call', false)).toBeLessThan(1500);
  expect(firstToldAt(home, inCall(true, true)) - shownAt('in-call', true)).toBeLessThan(1500);
  const goodbye = firstToldAt(home, NOTHING) - shownAt('left', true);
  expect(goodbye).toBeGreaterThan(1400);
  expect(goodbye).toBeLessThan(5000);
});

test('waiting to be let in is not a call, though it has a leave button and a tile of your own', async ({
  extension,
  home,
}) => {
  const meet = await extension.openMeet();
  await meet.click('ask');
  await hears(home, lobby(true, true));
  await hearsNothingNew(home, 3000);
  await meet.change({ screen: 'in-call', others: ['Ada'] });
  await hears(home, inCall(true, true));
  expect(story(home)).toEqual([lobby(true, true), inCall(true, true)]);
});

test('a call alone and a call with others are both calls', async ({ extension, home }) => {
  const meet = await extension.openMeet({ look: { screen: 'in-call' } });
  await hears(home, inCall(true, true));
  await meet.change({ others: ['Ada', 'Grace'] });
  await meet.click('mic');
  await hears(home, inCall(false, true));
  await meet.change({ others: [] });
  await hearsNothingNew(home, 2500);
});

test('a meeting at the newer kind of address is followed too', async ({ extension, home }) => {
  const meet = await extension.openMeet({ url: NEW_MEETING_URL });
  await hears(home, lobby(true, true));
  await meet.click('join');
  await hears(home, inCall(true, true));
});

test('a call that loses its connection is not over, though it looks like the waiting room', async ({
  extension,
  home,
}) => {
  const meet = await extension.openMeet({ look: { screen: 'in-call', others: ['Ada'] } });
  await hears(home, inCall(true, true));
  await meet.change({ screen: 'reconnecting' });
  await hears(home, unsure(true, true));
  await meet.click('mic');
  await hears(home, unsure(false, true));
  await meet.change({ screen: 'in-call' });
  await hears(home, inCall(false, true));
  await meet.change({ screen: 'reconnecting' });
  await hears(home, unsure(false, true));
  await meet.click('leave');
  await hears(home, NOTHING);
  expect(story(home).map(({ phase }) => phase)).not.toContain('lobby');
});

test('a call at an address without a meeting code is a call', async ({ extension, home }) => {
  const meet = await extension.openMeet({ url: DIRECT_CALL_URL, look: { screen: 'in-call' } });
  await hears(home, inCall(true, true));
  await meet.click('mic');
  await hears(home, inCall(false, true));
  await meet.click('leave');
  await hears(home, NOTHING);
});

test('being removed ends the call, and rejoining starts one', async ({ extension, home }) => {
  const meet = await extension.openMeet({ look: { screen: 'in-call' } });
  await hears(home, inCall(true, true));
  await meet.change({ screen: 'removed' });
  await hears(home, NOTHING);
  await meet.click('rejoin');
  await hears(home, lobby(true, true));
  await meet.click('join');
  await hears(home, inCall(true, true));
});

test("the home page and a meeting you can't join are nothing", async ({ extension, home }) => {
  await extension.openMeet({ url: LANDING_URL });
  await extension.openMeet({ look: { screen: 'cant-join' } });
  await pause(3000);
  expect((await extension.status()).state).toEqual({
    phase: 'none',
    mic: 'off',
    camera: 'off',
    health: 'ok',
  });
  expect(story(home).filter((told) => told.phase !== 'none')).toEqual([]);
});
