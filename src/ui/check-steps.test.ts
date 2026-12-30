import { describe, expect, test } from 'bun:test';
import type { CheckStep, DiagStatus, Reading, StepResult } from '../shared/contract';
import { describeMismatch, nextStep, stageOf, STEPS, summary } from './check-steps';

const seen: Reading = { phase: 'in_call', mic: 'on', camera: 'on' };
const result = (step: CheckStep, matched = true): StepResult => ({
  step,
  expected: {},
  detected: seen,
  matched,
  signs: [],
});
const status = (change: Partial<DiagStatus>): DiagStatus => ({
  running: false,
  pretendHeadset: false,
  hooked: false,
  steps: [],
  eventCount: 0,
  ...change,
});

describe('carrying on after the window was closed', () => {
  test('picks the screen from what the background recorded', () => {
    expect(stageOf(status({}))).toBe('intro');
    expect(stageOf(status({ running: true }))).toBe('prepare');
    expect(stageOf(status({ running: true, steps: [result('pre-join')] }))).toBe('steps');
    expect(stageOf(status({ steps: [result('pre-join')] }))).toBe('finished');
  });

  test('goes on after the furthest step, also when it did not match', () => {
    expect(nextStep([])?.step).toBe('pre-join');
    expect(nextStep([result('pre-join'), result('joined', false)])?.step).toBe('muted');
    expect(nextStep(STEPS.map(({ step }) => result(step)))).toBeNull();
  });
});

test('a repeated step counts once, with its newest result', () => {
  const all = STEPS.map(({ step }) => result(step, step !== 'muted'));
  expect(summary(all)).toBe('7 of 8 matched');
  expect(summary([...all, result('muted')])).toBe('8 of 8 matched');
  expect(summary([result('pre-join')])).toBe('1 of 8 matched');
});

test('a mismatch names only what differed', () => {
  expect(
    describeMismatch({
      step: 'muted',
      expected: { phase: 'in_call', mic: 'off' },
      detected: seen,
      matched: false,
      signs: [],
    }),
  ).toBe('Expected microphone off. Mind the Meeting saw microphone on.');
  expect(
    describeMismatch({
      step: 'joined',
      expected: { phase: 'in_call', camera: 'on' },
      detected: { phase: 'unknown', mic: 'unknown', camera: 'unknown' },
      matched: false,
      signs: [],
    }),
  ).toBe(
    'Expected a call and camera on. Mind the Meeting saw a page it could not read and camera not readable.',
  );
});
