import { describe, expect, test } from 'bun:test';
import type { Delivery, MeetingState, Status } from '../shared/contract';
import { t } from '../shared/words';
import {
  describeDelivery,
  describeRefusal,
  describeState,
  describeStatus,
  describeTest,
  isoDay,
  sayWhen,
} from './wording';

const state = (change: Partial<MeetingState>): MeetingState => ({
  phase: 'none',
  mic: 'off',
  camera: 'off',
  health: 'ok',
  ...change,
});

describe('describeState', () => {
  test('a device is live only in a call', () => {
    const live = (change: Partial<MeetingState>) => {
      const { camera, mic } = describeState(state(change));
      return [camera.live, mic.live];
    };
    expect(live({ phase: 'in_call', camera: 'on', mic: 'off' })).toEqual([true, false]);
    expect(live({ phase: 'in_call', camera: 'unknown', mic: 'on' })).toEqual([false, true]);
    expect(live({ phase: 'lobby', camera: 'on', mic: 'on' })).toEqual([false, false]);
    expect(live({ phase: 'unknown', camera: 'on', mic: 'on' })).toEqual([false, false]);
  });

  test('the lobby shows what you would join with', () => {
    const { camera, mic } = describeState(state({ phase: 'lobby', camera: 'on', mic: 'off' }));
    expect([camera.text, mic.text]).toEqual(['Will be on', 'Will be off']);
  });

  test('a page that cannot be read says so', () => {
    const view = describeState({
      phase: 'unknown',
      mic: 'unknown',
      camera: 'unknown',
      health: 'degraded',
    });
    expect(view.detail).toBe(t('detail_unreadable'));
    expect([view.camera.text, view.mic.text]).toEqual(["Can't tell", "Can't tell"]);
  });
});

test('without access to Meet, nothing found is not the same as no call', () => {
  const kept = (change: Partial<MeetingState>) =>
    describeStatus({ state: state(change), meetAllowed: false } as Status);
  expect(kept({})).toMatchObject({ title: "Can't tell", detail: t('detail_no_access') });
  expect(kept({}).camera.text).toBe("Can't tell");
  // A tab that was already being read still is.
  expect(kept({ phase: 'in_call', camera: 'on' }).camera.live).toBe(true);
});

describe('how sending went', () => {
  const failed = (problem: Delivery['problem']): Delivery => ({ status: 'failed', at: 1, problem });
  const problems = ['not-set-up', 'no-answer', 'starting', 'removed', 'version'] as const;

  test('every problem gets its own single sentence', () => {
    const sentences = problems.map((problem) => describeDelivery(failed(problem)));
    expect(new Set(sentences).size).toBe(problems.length);
    for (const sentence of sentences) expect(sentence).toMatch(/^[^.]+\.$/);
  });

  test('a certificate is only suspected where there is one, and nothing got through', () => {
    const [https, http] = ['https://ha.example.com', 'http://homeassistant.local:8123'];
    expect(describeTest(failed('no-answer'), https)).toContain('certificate');
    expect(describeTest(failed('no-answer'), http)).not.toContain('certificate');
    expect(describeTest(failed('removed'), https)).not.toContain('certificate');
    expect(describeRefusal('no-answer', https)).toContain('certificate');
    expect(describeRefusal('no-invitation', https)).toContain('Connect a computer');
  });

  test('an answer is never called delivered', () => {
    expect(describeDelivery({ status: 'delivered', at: 1 })).toBe('Home Assistant is up to date.');
  });
});

test('isoDay is the day here, also just after midnight', () => {
  expect(isoDay(new Date(2026, 0, 2, 0, 5))).toBe('2026-01-02');
  expect(isoDay(new Date(2026, 11, 29, 23, 55))).toBe('2026-12-29');
});

test('when it was, in a sentence of its own', () => {
  const now = new Date(2026, 11, 29, 14, 0).getTime();
  const tried = (seconds: number) => sayWhen('tried', now - seconds * 1000, now);
  expect(tried(-5)).toBe('Last tried just now.');
  expect(tried(9)).toBe('Last tried just now.');
  expect(tried(42)).toBe('Last tried 42 seconds ago.');
  expect(tried(60)).toBe('Last tried 1 minute ago.');
  expect(tried(59 * 60)).toBe('Last tried 59 minutes ago.');
  expect(tried(2 * 3600)).toMatch(/^Last tried at 12[:.]00.*\.$/);
  expect(tried(20 * 3600)).toMatch(/^Last tried on 28 December at .*\.$/);
  expect(sayWhen('updated', now - 42_000, now)).toBe('Home Assistant updated 42 seconds ago.');
});
