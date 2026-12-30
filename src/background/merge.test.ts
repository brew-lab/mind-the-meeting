import { describe, expect, test } from 'bun:test';
import type { Reading } from '../shared/contract';
import {
  CANNOT_TELL,
  couldBeMeeting,
  merge,
  mergeReadings,
  needsWatching,
  nextTurnAt,
  toReading,
  withFacts,
  without,
  withReading,
  withSilence,
  type Tabs,
} from './merge';

const NONE: Reading = { phase: 'none', mic: 'off', camera: 'off' };
const QUIET = { meeting: true, audible: false };
const LOUD = { meeting: true, audible: true };

const call = (mic: Reading['mic'], camera: Reading['camera']): Reading => ({
  phase: 'in_call',
  mic,
  camera,
});
const lobby = (mic: Reading['mic'], camera: Reading['camera']): Reading => ({
  phase: 'lobby',
  mic,
  camera,
});

function tabsShowing(...readings: Reading[]): Tabs {
  return readings.reduce<Tabs>((tabs, r, i) => withReading(tabs, i + 1, r, QUIET, 0), {});
}

describe('merging tabs', () => {
  test('no tabs means nothing is on', () => {
    expect(merge({}, 0)).toEqual({ ...NONE, health: 'ok' });
  });

  test('a call wins over unknown, unknown over a lobby, a lobby over nothing', () => {
    expect(mergeReadings(tabsShowing(CANNOT_TELL, call('off', 'off')))).toEqual(call('off', 'off'));
    // A lobby is certain that you are not in a call there. It knows nothing about the other tab.
    expect(mergeReadings(tabsShowing(lobby('off', 'off'), CANNOT_TELL))).toEqual(CANNOT_TELL);
    expect(mergeReadings(tabsShowing(NONE, lobby('on', 'off')))).toEqual(lobby('on', 'off'));
  });

  test('among calls, on wins over unknown and unknown over off', () => {
    expect(mergeReadings(tabsShowing(call('off', 'off'), call('unknown', 'on')))).toEqual(
      call('unknown', 'on'),
    );
    expect(mergeReadings(tabsShowing(call('unknown', 'off'), call('on', 'off')))).toEqual(
      call('on', 'off'),
    );
  });
});

describe('a call that can no longer be read', () => {
  test('counts after 20 s of sound without a call', () => {
    const tabs = withReading({}, 1, NONE, LOUD, 1000);
    expect(nextTurnAt(tabs, 1000)).toBe(21_000);
    expect(merge(tabs, 20_999)).toEqual({ ...NONE, health: 'ok' });
    expect(merge(tabs, 21_000)).toEqual({
      phase: 'unknown',
      mic: 'unknown',
      camera: 'unknown',
      health: 'degraded',
    });
    expect(nextTurnAt(tabs, 21_000)).toBeNull();
  });

  test('keeps what was read of the toggles in a lobby', () => {
    const tabs = withReading({}, 1, lobby('on', 'off'), LOUD, 0);
    expect(merge(tabs, 20_000)).toEqual({
      phase: 'unknown',
      mic: 'on',
      camera: 'off',
      health: 'degraded',
    });
  });

  test('also counts when the page itself says that it cannot be read', () => {
    const tabs = withReading({}, 1, CANNOT_TELL, LOUD, 0);
    expect(merge(tabs, 19_999)).toEqual({ ...CANNOT_TELL, health: 'ok' });
    expect(merge(tabs, 20_000)).toEqual({ ...CANNOT_TELL, health: 'degraded' });
  });

  test('stays that way through a pause, until it has been quiet for a minute', () => {
    let tabs = withReading({}, 1, NONE, LOUD, 0);
    tabs = withFacts(tabs, 1, QUIET, 30_000);
    tabs = withReading(tabs, 1, NONE, QUIET, 60_000);
    expect(merge(tabs, 89_999).health).toBe('degraded');
    expect(nextTurnAt(tabs, 60_000)).toBe(90_000);
    expect(merge(tabs, 90_000)).toEqual({ ...NONE, health: 'ok' });

    // Someone speaks again just in time, and the minute starts over at the next pause.
    let talking = withFacts(tabs, 1, LOUD, 89_000);
    talking = withFacts(talking, 1, QUIET, 100_000);
    expect(merge(talking, 159_999).health).toBe('degraded');
    expect(merge(talking, 160_000).health).toBe('ok');
  });

  test('ends when the page shows something else', () => {
    const lost = withFacts(withReading({}, 1, NONE, LOUD, 0), 1, QUIET, 30_000);
    expect(merge(withReading(lost, 1, lobby('on', 'on'), QUIET, 31_000), 31_000)).toEqual({
      ...lobby('on', 'on'),
      health: 'ok',
    });
    expect(merge(withReading(lost, 1, call('on', 'on'), LOUD, 31_000), 31_000).health).toBe('ok');
    expect(merge(without(lost, 1), 31_000).health).toBe('ok');
  });

  test('needs no more watching once the quiet minute is over, even if the tab does not answer', () => {
    const lost = withFacts(withReading({}, 1, NONE, LOUD, 0), 1, QUIET, 30_000);
    expect(needsWatching(withSilence(lost, 1, 60_000))).toBe(true);
    expect(needsWatching(withSilence(lost, 1, 90_000))).toBe(false);
  });

  test('counts all sound together, because people pause', () => {
    let tabs = withReading({}, 1, NONE, LOUD, 0);
    tabs = withFacts(tabs, 1, QUIET, 15_000);
    tabs = withFacts(tabs, 1, LOUD, 19_000);
    expect(nextTurnAt(tabs, 19_000)).toBe(24_000);
    expect(merge(tabs, 23_999).health).toBe('ok');
    expect(merge(tabs, 24_000).health).toBe('degraded');
  });

  test('does not count silence, however long it lasts', () => {
    const tabs = withFacts(withReading({}, 1, NONE, LOUD, 0), 1, QUIET, 12_000);
    expect(nextTurnAt(tabs, 12_000)).toBeNull();
    for (const at of [20_000, 50_000, 80_000]) expect(merge(tabs, at).health).toBe('ok');
  });

  test('forgets sound after a quiet minute, so that now and then a sound is no call', () => {
    let tabs = withReading({}, 1, NONE, QUIET, 0);
    for (let at = 0; at < 60 * 60_000; at += 70_000) {
      tabs = withFacts(tabs, 1, LOUD, at);
      tabs = withFacts(tabs, 1, QUIET, at + 5000);
      expect(merge(tabs, at + 5000).health).toBe('ok');
    }
    expect(needsWatching(withReading(tabs, 1, NONE, QUIET, 60 * 60_000 + 60_000))).toBe(false);
  });

  test('counts sound only from when the call stopped being read, and allows 30 s for leaving', () => {
    let tabs = withReading({}, 1, call('on', 'on'), LOUD, 0);
    tabs = withReading(tabs, 1, NONE, LOUD, 100_000);
    expect(merge(tabs, 129_999).health).toBe('ok');
    expect(merge(tabs, 130_000).health).toBe('degraded');
  });

  test('does not concern pages that cannot be a meeting', () => {
    const tabs = withReading({}, 1, NONE, { meeting: false, audible: true }, 0);
    expect(merge(tabs, 60_000).health).toBe('ok');
    expect(needsWatching(tabs)).toBe(false);
  });

  test('leaves a call in another tab as it is', () => {
    let tabs = withReading({}, 1, NONE, LOUD, 0);
    tabs = withReading(tabs, 2, call('on', 'off'), QUIET, 0);
    expect(merge(tabs, 20_000)).toEqual({ ...call('on', 'off'), health: 'degraded' });
  });

  test('is not hidden by a lobby in another tab', () => {
    let tabs = withReading({}, 1, NONE, LOUD, 0);
    tabs = withReading(tabs, 2, lobby('off', 'off'), QUIET, 0);
    expect(merge(tabs, 19_999)).toEqual({ ...lobby('off', 'off'), health: 'ok' });
    expect(merge(tabs, 20_000)).toEqual({ ...CANNOT_TELL, health: 'degraded' });
  });
});

describe('a tab that does not answer', () => {
  test('is believed for one heartbeat, then unknown until it answers', () => {
    let tabs = tabsShowing(call('on', 'on'));
    tabs = withSilence(tabs, 1, 30_000);
    expect(mergeReadings(tabs)).toEqual(call('on', 'on'));
    tabs = withSilence(tabs, 1, 60_000);
    expect(mergeReadings(tabs).phase).toBe('unknown');
    tabs = withReading(tabs, 1, call('on', 'on'), QUIET, 90_000);
    expect(mergeReadings(tabs)).toEqual(call('on', 'on'));
  });

  test('starts counting again after an answer', () => {
    let tabs = withSilence(tabsShowing(call('on', 'on')), 1, 30_000);
    tabs = withReading(tabs, 1, call('on', 'on'), QUIET, 60_000);
    tabs = withSilence(tabs, 1, 90_000);
    expect(mergeReadings(tabs).phase).toBe('in_call');
  });

  test('keeps showing nothing when it showed nothing, so a frozen tab does not hold the state', () => {
    const tabs = withSilence(withSilence(tabsShowing(NONE), 1, 30_000), 1, 90_000);
    expect(mergeReadings(tabs)).toEqual(NONE);
  });
});

test('a closed tab is forgotten', () => {
  expect(without(tabsShowing(call('on', 'on')), 1)).toEqual({});
});

test('only the three known fields of a reading are kept', () => {
  expect(toReading({ ...call('on', 'off'), title: 'Secret plans' })).toEqual(call('on', 'off'));
  expect(toReading({ phase: 'in_call', mic: 'abc-defg-hij', camera: 'on' })).toBeNull();
  expect(toReading({ phase: 'in_call' })).toBeNull();
  expect(toReading(undefined)).toBeNull();
});

test('the address only rules out pages that are never a meeting', () => {
  const at = (path: string) => couldBeMeeting(`https://meet.google.com${path}`);
  expect(['/', '/landing', '/new', '/lookup/abc', '/unsupported?x=1'].map(at)).not.toContain(true);
  expect(at('/abc-defg-hij?authuser=1')).toBe(true);
  expect(at('/meet/abc-defg-hij')).toBe(true);
  expect(at('/new-abcd-efg')).toBe(true);
  expect(couldBeMeeting('https://example.com/abc-defg-hij')).toBe(false);
  expect(couldBeMeeting(undefined)).toBe(false);
});
