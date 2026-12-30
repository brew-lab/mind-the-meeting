import { expect, test } from 'bun:test';
import { cleanEvent } from './events';

const enabled = {
  source: 'track',
  name: 'enabled',
  detail: { track: 1, kind: 'audio', origin: 'capture', sent: true, enabled: false },
};

test('passes a known event on as a copy', () => {
  const copy = cleanEvent(enabled);
  expect(copy).toEqual(enabled as never);
  expect(copy?.detail).not.toBe(enabled.detail as never);
});

test('drops top-level fields it does not know', () => {
  expect(cleanEvent({ ...enabled, url: 'https://example.org' })).toEqual(enabled as never);
});

const change = (detail: object) => ({ ...enabled, detail: { ...enabled.detail, ...detail } });

test.each([
  ['a word that is not in the vocabulary', change({ kind: 'abc-defg-hij' })],
  ['an extra field', change({ label: 'Desk microphone' })],
  ['a missing field', { ...enabled, detail: { track: 1 } }],
  ['a huge number', change({ track: 1e9 })],
  ['a fraction', change({ track: 0.5 })],
  ['a nested object', change({ sent: { deep: true } })],
  ['an unknown name', { ...enabled, name: 'Alice' }],
  ['a name every object has', { ...enabled, name: 'constructor', detail: {} }],
  ['a source every object has', { source: '__proto__', name: 'toString', detail: {} }],
  ['a source only the background may use', { source: 'step', name: 'joined', detail: {} }],
  [
    'a reading, which the page has no say in',
    { source: 'reading', name: 'changed', detail: { phase: 'none', mic: 'off', camera: 'off' } },
  ],
  ['no detail', { source: 'connection', name: 'created' }],
  ['a string', 'enabled'],
  ['nothing', null],
])('refuses %s', (_what, event) => {
  expect(cleanEvent(event)).toBeNull();
});
