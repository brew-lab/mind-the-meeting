/** The pretend Home Assistant by itself. */
import { expect, test } from '@playwright/test';
import { createSay } from '../../src/background/home-assistant';
import { PretendHomeAssistant } from '../support/home-assistant';
import { SEALED } from '../support/sealed-home';

let home: PretendHomeAssistant;

test.beforeEach(async () => {
  home = await PretendHomeAssistant.start();
});
test.afterEach(() => home.goAway());

const url = () => `${home.url}/api/mind_the_meeting/report`;

/** Asks who is there. */
const ask = (options: RequestInit = {}) =>
  fetch(url(), { method: 'POST', body: '{"version":1}', ...options });

/** Reports as the extension does. */
const say = createSay((to, init) => fetch(to, init));
const report = async (message: object) =>
  (await say(url(), { key: SEALED.browser, homeKey: SEALED.home.open }, message))?.result;

test('opens what is sealed for it, and writes down what arrived and when', async () => {
  const before = Date.now();
  expect(await report({ phase: 'lobby' })).toBe('accepted');
  expect(await report({ phase: 'none' })).toBe('accepted');
  expect(home.payloads).toEqual([{ phase: 'lobby' }, { phase: 'none' }]);
  // Each has a question before it.
  expect(home.arrivals.map(({ payload }) => payload !== null)).toEqual([false, true, false, true]);
  const [first, second] = home.arrivals;
  expect(first).toMatchObject({
    method: 'POST',
    path: '/api/mind_the_meeting/report',
    answered: true,
  });
  expect(first?.at).toBeGreaterThanOrEqual(before);
  expect(second?.at).toBeGreaterThanOrEqual(first?.at ?? Infinity);
});

test('does not believe a message twice', async () => {
  await report({ phase: 'in_call' });
  const body = home.arrivals.at(-1)!.text;
  expect(await (await ask({ body })).json()).toMatchObject({ result: 'too-late' });
  expect(home.payloads.length).toBe(1);
});

test('can be slow, and knows when the caller gave up', async () => {
  home.mood = { kind: 'slow', ms: 300 };
  const start = Date.now();
  expect((await ask()).status).toBe(200);
  expect(Date.now() - start).toBeGreaterThanOrEqual(290);

  home.mood = { kind: 'slow', ms: Infinity };
  await expect(ask({ signal: AbortSignal.timeout(200) })).rejects.toThrow();
  expect(home.arrivals.map(({ answered }) => answered)).toEqual([true, false]);
});

test('can hang up, fail and redirect', async () => {
  home.mood = { kind: 'refuse' };
  await expect(ask()).rejects.toThrow();

  home.mood = { kind: 'error', status: 503 };
  expect((await ask()).status).toBe(503);

  home.mood = { kind: 'redirect' };
  expect((await ask({ redirect: 'manual' })).status).toBe(307);
  expect(home.arrivals.map(({ path }) => path)).not.toContain('/elsewhere');
  await ask();
  expect(home.arrivals.map(({ path }) => path)).toContain('/elsewhere');
});

test('comes back at the same address, with everything it wrote down', async () => {
  const { url: address } = home;
  await report({ phase: 'in_call' });
  await home.goAway();
  expect(await report({ phase: 'none' })).toBeUndefined();
  await home.comeBack();
  expect(home.url).toBe(address);
  await report({ phase: 'lobby' });
  expect(home.payloads).toEqual([{ phase: 'in_call' }, { phase: 'lobby' }]);
});
