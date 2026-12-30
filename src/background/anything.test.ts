/** Random events, failures, delays and deaths of the worker. Whatever happened, Home Assistant must end up right. */
import { expect, test } from 'bun:test';
import type { Reading } from '../shared/contract';
import { mergeReadings, withReading, type Tabs } from './merge';
import {
  accepted,
  answers,
  CALL,
  LOBBY,
  meetTab,
  MUTED,
  NONE,
  SETTINGS,
  settled,
  World,
} from './testing';

/** Numbers that look random and are the same for the same seed (mulberry32). */
function randomFrom(seed: number): (below: number) => number {
  let a = seed;
  return (below) => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % below;
  };
}

async function live(seed: number): Promise<void> {
  const random = randomFrom(seed);
  const world = new World();
  world.delay = async () => {
    for (let i = random(6); i > 0; i--) await Promise.resolve();
  };
  let bg = world.start();
  void bg.started();

  /** What each page last got an answer to: the content script repeats the rest. */
  const taken = new Map<number, unknown>();
  const report = (id: number) => {
    const tab = world.tabs.find((t) => t.id === id);
    if (!tab || taken.get(id) === tab.page) return;
    const { page } = tab;
    void bg.read({ ...tab }, page as Reading).then(() => taken.set(id, page));
  };
  const revive = () => {
    if (world.stepsLeft > 0) return;
    world.stepsLeft = Infinity;
    bg = world.start();
    void bg.started();
  };

  /** Chrome starts the worker for a change of settings, and again if it died before it was done with it. */
  let unnoticed = 0;
  const notice = () => {
    unnoticed++;
    void bg.setupChanged().then(() => unnoticed--);
  };

  /** The message to which Home Assistant said that it does not know this browser. After that it is owed nothing. */
  let forgotten: unknown;
  const forget = () => {
    forgotten = world.last;
    return answers({ result: 'removed' })();
  };

  let nextId = 1;
  const events: (() => void)[] = [
    () => {
      world.tabs.push(meetTab(NONE, { id: nextId }));
      report(nextId++);
    },
    () => {
      const tab = world.tabs[random(world.tabs.length || 1)];
      if (!tab) return;
      tab.page = [NONE, LOBBY, CALL, MUTED][random(4)]!;
      report(tab.id);
    },
    () => {
      const [tab] = world.tabs.splice(random(world.tabs.length || 1), 1);
      if (tab) void bg.tabClosed(tab.id);
    },
    () => {
      if (world.alarm !== null) void bg.tick();
    },
    () => {
      world.settings = { ...SETTINGS, enabled: random(3) > 0 };
      notice();
    },
    () => {
      world.settings = { ...SETTINGS, haUrl: random(2) > 0 ? SETTINGS.haUrl : '' };
      notice();
    },
    () => {
      // It works, it is starting, it answers without the integration, it forgot this browser, or it is out of reach.
      const replies = [
        accepted,
        answers({ result: 'starting' }),
        async () => new Response(''),
        forget,
        () => Promise.reject(),
      ];
      world.reply = replies[random(replies.length)]!;
    },
    () => void (world.stepsLeft = random(25)),
    () => void (world.now += random(60_000)),
  ];
  for (let i = 0; i < 40; i++) {
    revive();
    events[random(events.length)]!();
    for (let wait = random(40); wait > 0; wait--) await Promise.resolve();
  }

  // From here on everything works, but a dead worker is only started for a message or by the alarm.
  world.reply = accepted;
  await settled();
  const unheard = world.tabs.filter(({ id, page }) => taken.get(id) !== page);
  const ready = world.session.has('ready');
  if (world.stepsLeft <= 0 && (unheard.length > 0 || world.alarm !== null || !ready || unnoticed))
    revive();
  world.stepsLeft = Infinity;
  if (unnoticed) await bg.setupChanged();
  for (const { id } of unheard) report(id);
  await settled();
  if (world.alarm !== null) await bg.tick();
  await settled();

  const pages = world.tabs.reduce<Tabs>(
    (tabs, { id, page }) =>
      withReading(tabs, id, page as Reading, { meeting: true, audible: false }, 0),
    {},
  );
  const { enabled, haUrl } = world.settings;
  const truth = haUrl ? mergeReadings(pages) : NONE;
  expect({ seed, ...(await world.start().status()).state }).toMatchObject({ seed, ...truth });
  const wanted = enabled ? truth : NONE;
  const told = world.last && world.last !== forgotten ? toReading(world.last) : NONE;
  expect({ seed, ...told }).toEqual({ seed, ...wanted });
  expect({ seed, alarm: world.alarm }).toEqual({
    seed,
    alarm: truth.phase === 'none' ? null : 0.5,
  });
}

function toReading({ phase, mic, camera }: NonNullable<World['last']>): Reading {
  return { phase, mic: mic ? 'on' : 'off', camera: camera ? 'on' : 'off' };
}

test('Home Assistant always ends up with the truth', async () => {
  // `SEEDS=20000` looks further.
  for (let seed = 1; seed <= Number(process.env.SEEDS ?? 300); seed++) await live(seed);
}, 600_000);
