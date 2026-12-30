/** More than one tab, and tabs that go away without saying goodbye. */
import { LANDING_URL } from '../fixtures/meet/serve';
import { hears, inCall, lobby, NOTHING, story } from '../support/expected';
import { expect, test } from '../support/test';

const OFF = { on: false, trouble: 'none' } as const;

test('a call wins from a tab that is only about to join', async ({ extension, home }) => {
  await extension.openMeet({ look: { screen: 'in-call', mic: OFF } });
  await hears(home, inCall(false, true));
  const second = await extension.openMeet({ look: { camera: OFF } });
  await second.click('camera');
  await second.click('camera');
  await second.click('mic');
  await second.page.waitForTimeout(2500);
  expect(story(home)).toEqual([inCall(false, true)]);
});

test('of two calls, a device that is on in either is on', async ({ extension, home }) => {
  const first = await extension.openMeet({ look: { screen: 'in-call', mic: OFF } });
  await hears(home, inCall(false, true));
  const second = await extension.openMeet({ look: { screen: 'in-call', camera: OFF } });
  await hears(home, inCall(true, true));
  await first.click('leave');
  await hears(home, inCall(true, false));
  await second.click('leave');
  await hears(home, NOTHING);
});

test('closing the tab ends the call', async ({ extension, home }) => {
  const meet = await extension.openMeet({ look: { screen: 'in-call' } });
  await hears(home, inCall(true, true));
  await meet.page.close();
  await hears(home, NOTHING);
});

test('closing the call leaves the tab that is waiting to join', async ({ extension, home }) => {
  await extension.openMeet({ look: { mic: OFF } });
  const call = await extension.openMeet({ look: { screen: 'in-call' } });
  await hears(home, inCall(true, true));
  await call.page.close();
  await hears(home, lobby(false, true));
});

test("going to Meet's home page or to another site ends the call", async ({ extension, home }) => {
  const meet = await extension.openMeet({ look: { screen: 'in-call' } });
  await hears(home, inCall(true, true));
  await meet.page.goto(LANDING_URL);
  await hears(home, NOTHING);

  const other = await extension.openMeet({ look: { screen: 'in-call' } });
  await hears(home, inCall(true, true));
  await other.page.route('https://elsewhere.test/', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Elsewhere</title>' }),
  );
  await other.page.goto('https://elsewhere.test/');
  await hears(home, NOTHING);
});

test('reloading goes back to before joining', async ({ extension, home }) => {
  const meet = await extension.openMeet();
  await meet.click('join');
  await hears(home, inCall(true, true));
  await meet.page.reload();
  await hears(home, lobby(true, true));
});

test('a tab that crashes is noticed at the next heartbeat at the latest', async ({
  extension,
  home,
}) => {
  const meet = await extension.openMeet({ look: { screen: 'in-call' } });
  await hears(home, inCall(true, true));
  const session = await meet.page.context().newCDPSession(meet.page);
  void session.send('Page.crash').catch(() => undefined);
  await meet.page.waitForEvent('crash');
  await extension.tick();
  await expect.poll(() => home.last?.in_call, { timeout: 15_000 }).toBe(false);
});
