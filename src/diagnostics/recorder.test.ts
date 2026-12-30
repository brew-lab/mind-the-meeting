import { afterAll, beforeEach, expect, setSystemTime, test } from 'bun:test';
import { FILES, KEYS, type CheckStep, type Device, type Phase } from '../shared/contract';
import { LONGEST_MS, type NewEvent } from './events';
import { createRecorder, judge, MOST_EVENTS, readingEvent } from './recorder';

const realChrome = globalThis.chrome;
afterAll(() => {
  globalThis.chrome = realChrome;
  setSystemTime();
});

let stored: Record<string, unknown>;
let scripts: chrome.scripting.RegisteredContentScript[];
let refuse: boolean;

beforeEach(() => {
  setSystemTime(new Date('2026-01-02T03:04:05Z'));
  stored = {};
  scripts = [];
  refuse = false;
  globalThis.chrome = {
    runtime: { getManifest: () => ({ version: '9.8.7' }) },
    storage: {
      local: {
        get: async (key: string) => structuredClone(key in stored ? { [key]: stored[key] } : {}),
        set: async (items: object) => void Object.assign(stored, structuredClone(items)),
        remove: async (key: string) => void delete stored[key],
      },
    },
    scripting: {
      getRegisteredContentScripts: async ({ ids }: { ids: string[] }) =>
        scripts.filter(({ id }) => ids.includes(id)),
      registerContentScripts: async (added: typeof scripts) => {
        if (refuse) throw new Error('Could not load javascript');
        scripts.push(...added);
      },
      unregisterContentScripts: async ({ ids }: { ids: string[] }) => {
        if (!ids.every((id) => scripts.some((script) => script.id === id)))
          throw new Error('Nonexistent script ID');
        scripts = scripts.filter(({ id }) => !ids.includes(id));
      },
    },
  } as unknown as typeof chrome;
});

const later = (ms: number) => setSystemTime(new Date(Date.now() + ms));
const created = (connection: number): NewEvent => ({
  source: 'connection',
  name: 'created',
  detail: { connection },
});
const reading = (phase: Phase, mic: Device, camera: Device) => ({ phase, mic, camera });

test('the hook is only registered while a check runs', async () => {
  const recorder = createRecorder();
  expect(await recorder.status()).toMatchObject({ running: false });
  expect(scripts).toEqual([]);

  expect(await recorder.start({ pretendHeadset: false })).toMatchObject({ running: true });
  expect(scripts.map(({ js, world, runAt }) => [js, world, runAt])).toEqual([
    [[FILES.diagHook], 'MAIN', 'document_start'],
    [[FILES.diagRelay], 'ISOLATED', 'document_start'],
  ]);
  expect(scripts.every((script) => script.persistAcrossSessions === false)).toBe(true);

  expect(await recorder.stop()).toMatchObject({ running: false });
  expect(scripts).toEqual([]);
});

test('the pretend headset is another file, and a new check replaces the last', async () => {
  const recorder = createRecorder();
  await recorder.start({ pretendHeadset: false });
  await recorder.add([created(1)]);
  expect(await recorder.start({ pretendHeadset: true })).toMatchObject({
    pretendHeadset: true,
    eventCount: 0,
  });
  expect(scripts.map((script) => script.js?.[0])).toEqual([FILES.diagHookHeadset, FILES.diagRelay]);
});

test('a refused start is an error, and leaves no check running', async () => {
  const recorder = createRecorder();
  await recorder.start({ pretendHeadset: false });
  refuse = true;
  await expect(recorder.start({ pretendHeadset: true })).rejects.toThrow('Could not load');
  expect(await recorder.status()).toMatchObject({ running: false });
});

test('a check goes on in a new life of the service worker', async () => {
  await createRecorder().start({ pretendHeadset: false });
  await createRecorder().add([created(1)]);
  later(5000);
  const third = createRecorder();
  await third.add([created(2)]);
  expect(await third.status()).toMatchObject({ running: true, eventCount: 2 });
  expect((await third.report())?.events.map((event) => event.t)).toEqual([0, 5000]);
});

test('a check whose scripts are gone, as after a browser restart, is over but kept', async () => {
  await createRecorder().start({ pretendHeadset: false });
  await createRecorder().add([created(1)]);
  scripts = [];
  expect(await createRecorder().status()).toMatchObject({ running: false, eventCount: 1 });
});

test('scripts without a check are removed', async () => {
  await createRecorder().start({ pretendHeadset: false });
  delete stored[KEYS.diag];
  await createRecorder().status();
  expect(scripts).toEqual([]);
});

test('a forgotten check ends by itself', async () => {
  const recorder = createRecorder();
  await recorder.start({ pretendHeadset: false });
  later(LONGEST_MS + 1);
  await recorder.add([created(1)]);
  expect(await recorder.status()).toMatchObject({ running: false, eventCount: 0 });
  expect(scripts).toEqual([]);
});

test('drops the oldest events over the limit and counts them', async () => {
  const recorder = createRecorder();
  await recorder.start({ pretendHeadset: false });
  await recorder.add(Array.from({ length: MOST_EVENTS }, (_, i) => created(i)));
  await recorder.add([created(5000), created(5001)]);
  const report = await recorder.report();
  expect(report?.events).toHaveLength(MOST_EVENTS);
  expect(report?.events[0]?.detail).toEqual({ connection: 2 });
  expect(report?.events.at(-1)?.detail).toEqual({ connection: 5001 });
  expect(report?.dropped).toBe(2);
});

test('knows whether the hook was ever in a page, also when that event was dropped', async () => {
  const recorder = createRecorder();
  expect(await recorder.start({ pretendHeadset: false })).toMatchObject({ hooked: false });
  await recorder.add([created(1)]);
  expect(await recorder.report()).toMatchObject({ hooked: false });
  const ready = { source: 'page', name: 'hook-ready' } as const;
  await recorder.add([{ ...ready, detail: { hid: true, pretendHeadset: false } }]);
  await recorder.add(Array.from({ length: MOST_EVENTS }, (_, i) => created(i)));
  expect(await recorder.status()).toMatchObject({ hooked: true });
  expect(await recorder.report()).toMatchObject({ hooked: true });
  expect(await recorder.start({ pretendHeadset: false })).toMatchObject({ hooked: false });
});

test('events that arrive at the same time are all kept', async () => {
  const recorder = createRecorder();
  await recorder.start({ pretendHeadset: false });
  await Promise.all([1, 2, 3, 4].map((n) => recorder.add([created(n)])));
  expect(await recorder.status()).toMatchObject({ eventCount: 4 });
});

test('keeps nothing but known words', async () => {
  const recorder = createRecorder();
  await recorder.start({ pretendHeadset: false });
  await recorder.add([
    { source: 'track', name: 'abc-defg-hij' },
    {
      source: 'reading',
      name: 'Budget meeting',
      detail: { phase: 'lobby', mic: 'on', camera: 'off', title: 'Budget' },
    },
    { source: 'reading', name: 'changed', detail: { phase: 'Budget', mic: 'on', camera: 'on' } },
    { source: 'step', name: 'joined' },
    null as unknown as NewEvent,
  ]);
  expect((await recorder.report())?.events).toEqual([
    { t: 0, ...readingEvent(reading('lobby', 'on', 'off')) },
  ]);
});

test('ignores events and keeps the report once stopped; clear forgets it', async () => {
  const recorder = createRecorder();
  await recorder.start({ pretendHeadset: false });
  await recorder.step('joined', reading('in_call', 'on', 'on'), [null]);
  await recorder.stop();
  await recorder.add([created(1)]);
  expect(await recorder.report()).toMatchObject({
    version: 1,
    extensionVersion: '9.8.7',
    startedAt: '2026-01-02T03:04:05.000Z',
    steps: [{ step: 'joined', matched: true, signs: [null] }],
    events: [{ source: 'step', name: 'joined', detail: { matched: true } }],
  });
  expect(await recorder.clear()).toEqual({
    running: false,
    pretendHeadset: false,
    hooked: false,
    steps: [],
    eventCount: 0,
  });
  expect(await recorder.report()).toBeNull();
});

test('doing a step again replaces its result', async () => {
  const recorder = createRecorder();
  await recorder.start({ pretendHeadset: false });
  await recorder.step('muted', reading('in_call', 'on', 'on'), []);
  await recorder.step('muted', reading('in_call', 'off', 'on'), []);
  expect((await recorder.status()).steps.map((result) => result.matched)).toEqual([true]);
});

test.each<[CheckStep, Phase, Device, Device, boolean]>([
  ['pre-join', 'lobby', 'on', 'on', true],
  ['pre-join', 'lobby', 'off', 'on', false],
  ['pre-join', 'lobby', 'on', 'unknown', false],
  ['pre-join', 'none', 'off', 'off', false],
  ['joined', 'in_call', 'on', 'on', true],
  ['joined', 'in_call', 'on', 'off', false],
  ['joined', 'unknown', 'on', 'on', false],
  ['muted', 'in_call', 'off', 'on', true],
  ['muted', 'in_call', 'unknown', 'on', false],
  ['muted', 'lobby', 'off', 'on', false],
  ['unmuted', 'in_call', 'on', 'off', true],
  ['camera-off', 'in_call', 'on', 'off', true],
  ['camera-off', 'in_call', 'off', 'unknown', false],
  ['camera-on', 'in_call', 'off', 'on', true],
  ['background', 'in_call', 'on', 'on', true],
  ['background', 'in_call', 'on', 'unknown', false],
  ['left', 'none', 'off', 'off', true],
  ['left', 'unknown', 'off', 'off', false],
])('%s with %s, microphone %s, camera %s: %p', (step, phase, mic, camera, matched) => {
  expect(judge(step, reading(phase, mic, camera)).matched).toBe(matched);
});
