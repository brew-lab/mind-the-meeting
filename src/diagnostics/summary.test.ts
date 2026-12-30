import { expect, test } from 'bun:test';
import type { DiagEvent, DiagReport } from '../shared/contract';
import { summarize } from './summary';

const step = (name: string): DiagEvent => ({ t: 0, source: 'step', name });
const track = (detail: DiagEvent['detail']): DiagEvent => ({
  t: 0,
  source: 'track',
  name: 'enabled',
  detail: { track: 1, kind: 'audio', origin: 'made-by-page', sent: true, ...detail },
});
const lights = (mute: boolean, offHook: boolean): DiagEvent => ({
  t: 0,
  source: 'headset',
  name: 'lights',
  detail: { mute, offHook },
});

const report = (steps: string[], events: DiagEvent[], pretendHeadset = false) =>
  ({
    steps: steps.map((name) => ({ step: name })),
    events,
    pretendHeadset,
    hooked: true,
  }) as DiagReport;

test('tells what changed between two steps, and only for the device in question', () => {
  const events = [
    lights(false, true),
    step('joined'),
    track({ enabled: false }),
    track({ enabled: false, origin: 'remote' }),
    track({ enabled: false, kind: 'video' }),
    lights(true, true),
    step('muted'),
    track({ enabled: true }),
    step('unmuted'),
    step('camera-off'),
  ];
  expect(
    summarize(report(['joined', 'muted', 'unmuted', 'camera-off'], events, true), (step) => step),
  ).toEqual([
    "joined: the headset's call light was set on",
    "muted: the sent track was switched off; the headset's mute light was set on",
    'unmuted: the sent track was switched on',
    'camera-off: no sign of it besides the buttons',
    'Pretend headset: Meet used its lights',
  ]);
});

test('sees joining and leaving in what the connection is given to send', () => {
  const sender = (was: number | null, track: number | null): DiagEvent => ({
    t: 0,
    source: 'connection',
    name: 'track-replaced',
    detail: { connection: 1, sender: 1, kind: 'audio', was, track },
  });
  const events = [sender(null, 1), step('joined'), sender(1, 2), sender(2, null), step('left')];
  expect(summarize(report(['joined', 'left'], events), String)).toEqual([
    'joined: a sender that had nothing got a track',
    'left: a sender was given nothing to send',
  ]);
});

test('has words of its own for every state of a connection', () => {
  const states = ['new', 'connecting', 'connected', 'disconnected', 'failed', 'closed'];
  const became = (state: string): DiagEvent => ({
    t: 0,
    source: 'connection',
    name: 'state',
    detail: { connection: 1, state },
  });
  const closed: DiagEvent = { t: 0, source: 'connection', name: 'closed' };
  const events = [...states.map(became), closed, step('left')];
  expect(summarize(report(['left'], events), String)).toEqual([
    `left: ${states.map((state) => `a connection became ${state}; `).join('')}a connection was closed`,
  ]);
});

test('does not take what nobody recorded for a sign that is missing', () => {
  const blind = { ...report(['muted'], [step('muted')], true), hooked: false };
  expect(summarize(blind, String)).toEqual([
    'muted: not recorded',
    'Pretend headset: not recorded',
  ]);
});

test('says nothing about the step in which nothing is changed', () => {
  expect(summarize(report(['background'], [step('background')]), String)).toEqual([]);
});

test('says how far the pretend headset got', () => {
  const headset = (name: string): DiagEvent => ({ t: 0, source: 'headset', name });
  const about = (...names: string[]) => summarize(report([], names.map(headset), true), String);
  expect(about()).toEqual(['Pretend headset: Meet never looked for one']);
  expect(about('devices-listed')[0]).toContain('did not open it');
  expect(about('devices-listed', 'opened')[0]).toContain('never used its lights');
});
