import { expect, test } from 'bun:test';
import type { OnAirState, Status } from '../shared/contract';
import { toBadge } from './badge';

const CALL: OnAirState = { phase: 'in_call', mic: 'off', camera: 'on', health: 'ok' };
const NONE: OnAirState = { phase: 'none', mic: 'off', camera: 'off', health: 'ok' };
const status = (state: OnAirState, more: Partial<Status> = {}): Status => ({
  state,
  delivery: { status: 'failed', at: 0, problem: 'no-answer' },
  enabled: true,
  configured: true,
  trying: false,
  meetAllowed: true,
  ...more,
});

test('sending that fails is only worth a badge after a minute, during a call', () => {
  expect(toBadge(status(CALL), 0, 60_000).text).toBe('');
  expect(toBadge(status(CALL), 0, 60_001).text).toBe('!');
  expect(toBadge(status(CALL), null, 60_001).text).toBe('');
  expect(toBadge(status(NONE), 0, 60_001).text).toBe('');
  expect(toBadge(status(CALL, { enabled: false }), 0, 60_001).text).toBe('');
});

test('a page that cannot be read is worth a badge at once', () => {
  const lost = { phase: 'unknown', mic: 'unknown', camera: 'unknown', health: 'degraded' } as const;
  const badge = toBadge(status(lost), null, 0);
  expect(badge.text).toBe('!');
  expect(badge.title).toStartWith("OnAir: can't tell if you are in a call. ");
});

test('being kept out of Meet is worth a badge, and is not the same as not being in a call', () => {
  const badge = toBadge(status(NONE, { meetAllowed: false }), null, 0);
  expect(badge.text).toBe('!');
  expect(badge.title).toStartWith("OnAir: can't tell if you are in a call. Your browser");
});

test('the title says the state in words', () => {
  expect(toBadge(status(CALL), null, 0).title).toBe('OnAir: in a call, camera on, microphone off');
  expect(toBadge(status(NONE, { configured: false }), null, 0).title).toBe(
    'OnAir: not connected to Home Assistant yet',
  );
  expect(toBadge(status(CALL, { configured: false, trying: true }), null, 0).title).toBe(
    'OnAir: in a call, camera on, microphone off. Only shown here, not sent',
  );
});
