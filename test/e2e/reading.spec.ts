/** Meet does not look the same for everyone, or for long. */
import type { Attribute, Look } from '../fixtures/meet/look';
import { launch } from '../support/browser';
import { hears, hearsNothingNew, inCall, lobby, pause, story } from '../support/expected';
import { Meet } from '../support/meet';
import { expect, test } from '../support/test';

const IN_CALL: Partial<Look> = { screen: 'in-call', others: ['Ada', 'Grace'] };

test.describe('the same in every language', () => {
  for (const language of ['de', 'ja'] as const)
    test(language, async ({ extension, home }) => {
      const meet = await extension.openMeet({ look: { language, others: ['Ada'] } });
      await hears(home, lobby(true, true));
      await meet.click('join');
      await hears(home, inCall(true, true));
      await meet.click('mic');
      await hears(home, inCall(false, true));
      await meet.click('camera');
      await hears(home, inCall(false, false));
      await meet.click('leave');
      await expect.poll(() => home.last?.phase).toBe('none');
    });
});

test.describe('still reads the toggles without', () => {
  const missing: Attribute[][] = [
    ['data-promo-anchor-id'],
    ['data-is-muted'],
    ['data-mute-button'],
    ['jsname'],
    ['aria-label'],
    ['data-participant-id'],
    ['data-promo-anchor-id', 'jsname'],
    ['data-promo-anchor-id', 'data-is-muted'],
    ['data-promo-anchor-id', 'data-is-muted', 'data-mute-button'],
  ];
  for (const without of missing)
    test(without.join(', '), async ({ extension, home }) => {
      // Not in English, so that no reading of the labels can hide a failure.
      const meet = await extension.openMeet({ look: { ...IN_CALL, language: 'de', without } });
      await hears(home, inCall(true, true));
      await meet.click('mic');
      await hears(home, inCall(false, true));
      await meet.click('mic');
      await meet.click('camera');
      await hears(home, inCall(true, false));
    });
});

test('toggles that cannot be told are unknown, not off', async ({ extension, home }) => {
  const meet = await extension.openMeet({ look: { ...IN_CALL, language: 'ja' } });
  await hears(home, inCall(true, true));
  await meet.change({
    without: [
      'data-promo-anchor-id',
      'data-is-muted',
      'data-mute-button',
      'jsname',
      'aria-label',
      'data-participant-id',
    ],
    toggleIconNames: false,
  });
  // The leave button lost its attributes too, but its icon still says what it is.
  await hears(home, inCall(null, null));
  expect(story(home)).toEqual([inCall(true, true), inCall(null, null)]);
});

test.describe('a device with a problem is unknown', () => {
  for (const language of ['en', 'de', 'ja'] as const)
    test(language, async ({ extension, home }) => {
      const meet = await extension.openMeet({
        look: { ...IN_CALL, language, camera: { on: true, trouble: 'broken' } },
      });
      await hears(home, inCall(true, null));
      await meet.change({ mic: { on: true, trouble: 'broken' } });
      await hears(home, inCall(null, null));
      await meet.change({
        mic: { on: true, trouble: 'none' },
        camera: { on: true, trouble: 'none' },
      });
      await hears(home, inCall(true, true));
    });

  test('unless Meet says that it works', async ({ extension, home }) => {
    const meet = await extension.openMeet({
      look: { ...IN_CALL, camera: { on: true, trouble: 'warning' } },
    });
    await hears(home, inCall(true, true));
    // The same sign with words that cannot be read settles nothing.
    await meet.change({ language: 'ja' });
    await hears(home, inCall(true, null));
  });

  test('and off when the host has switched it off', async ({ extension, home }) => {
    await extension.openMeet({ look: { ...IN_CALL, mic: { on: false, trouble: 'locked' } } });
    await hears(home, inCall(false, true));
  });
});

test('hidden toggles that say the opposite do not count', async ({ extension, home }) => {
  const meet = await extension.openMeet({ look: { ...IN_CALL, duplicates: 'hidden' } });
  await hears(home, inCall(true, true));
  await meet.click('camera');
  await hears(home, inCall(true, false));
  expect(story(home)).toEqual([inCall(true, true), inCall(true, false)]);
});

test('two visible toggles that contradict each other are unknown', async ({ extension, home }) => {
  await extension.openMeet({ look: { ...IN_CALL, duplicates: 'visible' } });
  await hears(home, inCall(null, null));
});

test("other people's microphones are not yours", async ({ extension, home }) => {
  const meet = await extension.openMeet({ look: IN_CALL });
  await hears(home, inCall(true, true));
  await meet.change({ peoplePanel: true, captions: true, chat: ['Turn off microphone'] });
  await hearsNothingNew(home, 2500);
  await meet.click('mic');
  await hears(home, inCall(false, true));
});

test('a redraw is not news', async ({ extension, home }) => {
  const meet = await extension.openMeet({ look: IN_CALL });
  await hears(home, inCall(true, true));
  for (const gone of [0, 200, 900]) {
    for (const what of ['toggles', 'everything'] as const) {
      await meet.redraw(gone, what);
      await pause(500); // or two short gaps would look like one long one
    }
  }
  await hearsNothingNew(home, 2000);
  expect(story(home)).toEqual([inCall(true, true)]);
  // The new buttons are the ones being watched now.
  await meet.click('mic');
  await hears(home, inCall(false, true));
});

test('toggles that stay away become unknown, not off', async ({ extension, home }) => {
  const meet = await extension.openMeet({ look: IN_CALL });
  await hears(home, inCall(true, true));
  const back = meet.redraw(5000, 'toggles');
  await hears(home, inCall(null, null), { within: 5000 });
  await back;
  await hears(home, inCall(true, true));
  expect(story(home)).toEqual([inCall(true, true), inCall(null, null), inCall(true, true)]);
});

test('keeps up with a page that never sits still, and costs it little', async ({
  extension,
  home,
}, info) => {
  // Processor seconds that the page's main thread uses in a while, whoever makes it work.
  const cost = async (meet: Meet) => {
    const session = await meet.page.context().newCDPSession(meet.page);
    await session.send('Performance.enable', { timeDomain: 'threadTicks' });
    const used = async () => {
      const { metrics } = await session.send('Performance.getMetrics');
      return metrics.find(({ name }) => name === 'TaskDuration')?.value ?? NaN;
    };
    const before = await used();
    await pause(5000);
    return (await used()) - before;
  };

  const plain = await launch(info.outputPath('without'), null);
  const alone = await Meet.open(await plain.newPage(), { look: IN_CALL });
  await alone.busy(true);
  const without = await cost(alone);
  await plain.close();

  const meet = await extension.openMeet({ look: IN_CALL });
  await meet.busy(true);
  await hears(home, inCall(true, true));
  const extra = (await cost(meet)) - without;
  expect(extra).toBeLessThan(0.5); // a tenth of one processor core

  await meet.click('mic');
  await hears(home, inCall(false, true), { within: 2000 });
  await meet.busy(false);
});
