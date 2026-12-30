import { expect, test } from 'bun:test';
import { findHome, placesFor } from './find-home';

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

const PLAIN = 'http://ha.local';
const PORT = 'http://ha.local:8123';

/** Home Assistant is at some places, and Mind the Meeting is in some of them. */
const search = (typed: string, homes: string[], ready: string[] = []) =>
  findHome(typed, async (url) => {
    const { origin, pathname } = new URL(url);
    return (pathname.includes('mind_the_meeting') ? ready : homes).includes(origin);
  });

test('finds Home Assistant, and whether Mind the Meeting is in it', async () => {
  expect(await search('ha.local', [PORT])).toEqual({ at: PORT, ready: false });
  expect(await search('ha.local', [PORT], [PORT])).toEqual({ at: PORT, ready: true });
  expect(await search('ha.local', [])).toEqual({ at: null });
  expect(await search('', [PORT])).toEqual({ at: null });
});

test('takes the likeliest place, but rather one with Mind the Meeting', async () => {
  expect(await search(PLAIN, [PLAIN, PORT])).toEqual({ at: PLAIN, ready: false });
  expect(await search(PLAIN, [PLAIN, PORT], [PORT])).toEqual({ at: PORT, ready: true });
});
