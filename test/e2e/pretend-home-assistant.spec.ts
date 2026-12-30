/** The pretend Home Assistant by itself. */
import { expect, test } from '@playwright/test';
import { PretendHomeAssistant } from '../support/home-assistant';

let home: PretendHomeAssistant;

test.beforeEach(async () => {
  home = await PretendHomeAssistant.start();
});
test.afterEach(() => home.goAway());

const post = (body: object, options: RequestInit = {}) =>
  fetch(`${home.url}/api/mind_the_meeting/report`, {
    method: 'POST',
    body: JSON.stringify({ key: 'any', ...body }),
    ...options,
  });

test('answers 200 to any report and writes down what arrived and when', async () => {
  const before = Date.now();
  expect((await post({ phase: 'lobby' })).status).toBe(200);
  expect((await post({ phase: 'none' })).status).toBe(200);
  expect(home.payloads.map(({ phase }) => phase)).toEqual(['lobby', 'none']);
  const [first, second] = home.arrivals;
  expect(first).toMatchObject({
    method: 'POST',
    path: '/api/mind_the_meeting/report',
    answered: true,
  });
  expect(first?.at).toBeGreaterThanOrEqual(before);
  expect(second?.at).toBeGreaterThanOrEqual(first?.at ?? Infinity);
});

test('can be slow, and knows when the caller gave up', async () => {
  home.mood = { kind: 'slow', ms: 300 };
  const start = Date.now();
  expect((await post({})).status).toBe(200);
  expect(Date.now() - start).toBeGreaterThanOrEqual(290);

  home.mood = { kind: 'slow', ms: Infinity };
  await expect(post({}, { signal: AbortSignal.timeout(200) })).rejects.toThrow();
  expect(home.arrivals.map(({ answered }) => answered)).toEqual([true, false]);
});

test('can hang up, fail and redirect', async () => {
  home.mood = { kind: 'refuse' };
  await expect(post({})).rejects.toThrow();

  home.mood = { kind: 'error', status: 503 };
  expect((await post({})).status).toBe(503);

  home.mood = { kind: 'redirect' };
  expect((await post({}, { redirect: 'manual' })).status).toBe(307);
  expect(home.arrivals.map(({ path }) => path)).not.toContain('/elsewhere');
  await post({});
  expect(home.arrivals.map(({ path }) => path)).toContain('/elsewhere');
});

test('can go away and come back at the same address', async () => {
  const { url } = home;
  await post({ phase: 'in_call' });
  await home.goAway();
  await expect(post({ phase: 'none' })).rejects.toThrow();
  await home.comeBack();
  expect(home.url).toBe(url);
  await post({ phase: 'lobby' });
  expect(home.payloads.map(({ phase }) => phase)).toEqual(['in_call', 'lobby']);
});
