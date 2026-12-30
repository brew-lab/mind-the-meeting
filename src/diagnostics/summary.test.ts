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
const report = (steps: string[], events: DiagEvent[]) =>
  ({
    steps: steps.map((name) => ({ step: name })),
    events,
    hooked: true,
  }) as DiagReport;

test('tells what changed between two steps, and only for the device in question', () => {
  const events = [
    step('joined'),
    track({ enabled: false }),
    track({ enabled: false, origin: 'remote' }),
    track({ enabled: false, kind: 'video' }),
    step('muted'),
    track({ enabled: true }),
    step('unmuted'),
    step('camera-off'),
  ];
  expect(
    summarize(report(['joined', 'muted', 'unmuted', 'camera-off'], events), (step) => step),
  ).toEqual([
    'joined: no sign of it besides the buttons',
    'muted: the sent track was switched off',
    'unmuted: the sent track was switched on',
    'camera-off: no sign of it besides the buttons',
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
  const blind = { ...report(['muted'], [step('muted')]), hooked: false };
  expect(summarize(blind, String)).toEqual(['muted: not recorded']);
});

test('says nothing about the step in which nothing is changed', () => {
  expect(summarize(report(['background'], [step('background')]), String)).toEqual([]);
});
