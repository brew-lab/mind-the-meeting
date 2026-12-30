import { describe, expect, test } from 'bun:test';
import { findHome, placesFor } from './find-home';
import type { Fetch } from './home-assistant';

test.each([
  ['http://ha.local:8123', ['http://ha.local:8123', 'https://ha.local:8123']],
  [' https://home.example/lovelace/0?x=1#y ', ['https://home.example', 'http://home.example']],
  ['HTTP://ha.local', ['http://ha.local', 'https://ha.local']],
  ['192.168.1.5:8123', ['https://192.168.1.5:8123', 'http://192.168.1.5:8123']],
])('looks where %p says', (typed, first) => {
  expect(placesFor(typed).slice(0, 2)).toEqual(first);
});

test("tries Home Assistant's own port when none was typed", () => {
  expect(placesFor('homeassistant.local')).toEqual([
    'https://homeassistant.local',
    'http://homeassistant.local',
    'https://homeassistant.local:8123',
    'http://homeassistant.local:8123',
  ]);
  expect(placesFor('http://homeassistant.local:80')).toHaveLength(2);
});

test('looks nowhere when it is not an address', () => {
  for (const typed of ['', '  ', 'https://', 'http://a b', '://x', 'http://[', 'ftp://ha.local'])
    expect(placesFor(typed)).toEqual([]);
});

/** What answers where. `quiet` does, but the browser keeps from us what it says. */
type Answer = 'ready' | 'removed again' | 'named' | 'quiet' | 'other';

function network(answers: Record<string, Answer>) {
  const asked: { url: string; init: RequestInit }[] = [];
  const fetch: Fetch = async (url, init) => {
    asked.push({ url, init });
    const { origin, pathname } = new URL(url);
    const answer = answers[origin];
    if (!answer) throw new TypeError('Failed to fetch');
    if (pathname === '/manifest.json') {
      if (init.mode === 'no-cors') return new Response();
      if (answer === 'quiet') throw new TypeError('Failed to fetch');
      return Response.json({ name: answer === 'other' ? 'A printer' : 'Home Assistant' });
    }
    if (answer !== 'ready' && answer !== 'removed again') throw new TypeError('Failed to fetch');
    const result = answer === 'ready' ? 'go-on' : 'no-invitation';
    return Response.json({ app: 'mind_the_meeting', result });
  };
  return { asked, find: (typed: string) => findHome(typed, fetch) };
}

const PLAIN = 'http://ha.local';
const PORT = 'http://ha.local:8123';

describe('finding Home Assistant', () => {
  test('with Mind the Meeting in it', async () => {
    const { find } = network({ [PORT]: 'ready' });
    expect(await find('ha.local')).toEqual({ at: PORT, ready: true });
  });

  test('without it, or after it was removed', async () => {
    expect(await network({ [PORT]: 'named' }).find(PORT)).toEqual({ at: PORT, ready: false });
    expect(await network({ [PORT]: 'removed again' }).find(PORT)).toEqual({
      at: PORT,
      ready: false,
    });
  });

  test('the surest sign wins, wherever it is', async () => {
    const both = network({ [PLAIN]: 'other', [PORT]: 'named' });
    expect(await both.find('ha.local')).toEqual({ at: PORT, ready: false });
    const moved = network({ [PLAIN]: 'named', [PORT]: 'ready' });
    expect(await moved.find(PLAIN)).toEqual({ at: PORT, ready: true });
  });

  test('an older one, which does not say its name', async () => {
    const { find } = network({ [PLAIN]: 'quiet', [PORT]: 'quiet' });
    expect(await find('ha.local')).toEqual({ at: PORT, ready: false });
    expect(await network({ [PLAIN]: 'quiet' }).find(PLAIN)).toEqual({ at: PLAIN, ready: false });
  });

  test('nothing there', async () => {
    expect(await network({}).find('ha.local')).toEqual({ at: null });
    expect(await network({}).find('')).toEqual({ at: null });
  });

  test('it says nothing about anybody, and follows nobody elsewhere', async () => {
    const { asked, find } = network({ [PORT]: 'ready' });
    await find(PORT);
    for (const { init } of asked) {
      expect(init).toMatchObject({ credentials: 'omit', redirect: 'error' });
      expect(init.body ?? '{"version":1}').toBe('{"version":1}');
    }
  });
});
