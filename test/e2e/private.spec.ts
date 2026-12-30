/** Nothing that says who, where or about what may leave the page: not to Home Assistant, storage, logs or report. */
import { MEETING_CODE } from '../fixtures/meet/serve';
import { hears, inCall, lobby, NOTHING } from '../support/expected';
import { expect, test } from '../support/test';

const SECRETS = {
  code: MEETING_CODE,
  'code without dashes': MEETING_CODE.replaceAll('-', ''),
  address: 'meet.google.com',
  'your name': 'Wilhelmina',
  'your surname': 'Featherstone',
  title: 'turnip',
  someone: 'Lovelace',
  'someone else': 'Hopper',
  chat: 'beetroot',
  'device label': 'fake',
  'participant id': 'spaces/pretend',
};

function expectNoSecrets(where: string, text: string): void {
  const found = Object.entries(SECRETS).filter(([, secret]) =>
    text.toLowerCase().includes(secret.toLowerCase()),
  );
  expect(
    found.map(([what]) => what),
    `${where} holds something private`,
  ).toEqual([]);
}

test('nothing private is sent, kept, logged or reported', async ({ extension, home }) => {
  // With the guided check on, because that is when the extension looks at the most.
  await extension.ask({ type: 'diag-start', pretendHeadset: true });
  const meet = await extension.openMeet({
    look: {
      you: 'Wilhelmina Featherstone',
      title: 'Quarterly turnip planning',
      others: ['Ada Lovelace', 'Grace Hopper'],
      chat: ['Do not mention the beetroot'],
      peoplePanel: true,
      captions: true,
    },
    plumbing: { media: true },
    url: `https://meet.google.com/${MEETING_CODE}?authuser=wilhelmina.featherstone@example.com`,
  });
  // The page really has these on it, or finding none of them elsewhere would prove nothing.
  await hears(home, lobby(true, true));
  await extension.ask({ type: 'diag-step', step: 'pre-join' });
  await meet.click('join');
  expect(await meet.connectHeadset(true)).toBe(true);
  await hears(home, inCall(true, true));
  const page = `${await meet.html()} ${meet.page.url()}`;
  for (const word of [MEETING_CODE, 'Wilhelmina', 'Featherstone', 'turnip', 'Hopper', 'beetroot'])
    expect(page).toContain(word);

  await meet.click('mic');
  await hears(home, inCall(false, true));
  await meet.click('camera');
  await hears(home, inCall(false, false));
  await extension.ask({ type: 'send-test' });
  await extension.tick();
  await extension.ask({ type: 'diag-step', step: 'joined' });
  const during = await extension.everythingKept();
  // Trouble makes software talkative.
  home.mood = { kind: 'refuse' };
  await extension.tick();
  await meet.page.waitForTimeout(500);
  home.mood = { kind: 'fine' };
  await meet.click('leave');
  await hears(home, NOTHING);
  await extension.ask({ type: 'diag-step', step: 'left' });
  await extension.ask({ type: 'diag-stop' });

  for (const { method, path, headers, text, payload } of home.arrivals) {
    // With the box opened, as Home Assistant finds it.
    const opened = { ...(JSON.parse(text) as object), box: payload };
    expectNoSecrets('A request', [method, path, JSON.stringify([headers, opened])].join('\n'));
  }
  expectNoSecrets('What is kept during a call', during);
  expectNoSecrets('What is kept after a call', await extension.everythingKept());
  expectNoSecrets("The extension's console", extension.console.join('\n'));
  expectNoSecrets('The status', JSON.stringify(await extension.status()));

  const report = await extension.ask({ type: 'diag-report' });
  expect(report?.events.length).toBeGreaterThan(5);
  expect(report?.steps.length).toBe(3);
  // The part of the report that comes closest to the words on the page.
  for (const { signs } of report?.steps ?? []) expect(signs).toHaveLength(1);
  expect(report?.steps[1]?.signs[0]?.toggles.length).toBeGreaterThan(2);
  expectNoSecrets('The report', JSON.stringify(report));
});
