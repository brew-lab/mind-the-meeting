/** The eight steps of the guided check, and what to say about their results. */
import type { CheckStep, DiagStatus, Reading, StepResult } from '../shared/contract';

export interface StepText {
  step: CheckStep;
  /** Short name in the list. */
  name: string;
  instruction: string;
}

export const STEPS: readonly StepText[] = [
  {
    step: 'pre-join',
    name: 'Before you join',
    instruction:
      'Stay on the screen before you join, and turn your camera and microphone on there. If your browser asks, allow Meet to use them.',
  },
  {
    step: 'joined',
    name: 'Joined',
    instruction: 'Join the call with your camera and microphone on.',
  },
  { step: 'muted', name: 'Muted', instruction: 'Mute your microphone in Meet.' },
  { step: 'unmuted', name: 'Unmuted', instruction: 'Unmute your microphone.' },
  { step: 'camera-off', name: 'Camera off', instruction: 'Turn your camera off in Meet.' },
  { step: 'camera-on', name: 'Camera on', instruction: 'Turn your camera back on.' },
  {
    step: 'background',
    name: 'Meet in the background',
    instruction:
      'Open another tab in the same window, so that Meet is behind it, then press the button here.',
  },
  {
    step: 'left',
    name: 'Left',
    instruction: 'Go back to Meet and leave the call. Stay on the page Meet shows next.',
  },
];

/** The newest result of each step. A step can be checked more than once. */
export function latestResults(results: readonly StepResult[]): Map<CheckStep, StepResult> {
  return new Map(results.map((result) => [result.step, result]));
}

/** Where to carry on: the first step after the furthest one that has a result. Null when all are done. */
export function nextStep(results: readonly StepResult[]): StepText | null {
  const done = latestResults(results);
  return STEPS[STEPS.findLastIndex(({ step }) => done.has(step)) + 1] ?? null;
}

export type Stage = 'intro' | 'prepare' | 'steps' | 'finished';

/** Which screen fits the background's record, so that a reopened window carries on where it was. */
export function stageOf(status: DiagStatus): Stage {
  if (status.running) return status.steps.length > 0 ? 'steps' : 'prepare';
  return status.steps.length > 0 ? 'finished' : 'intro';
}

export function summary(results: readonly StepResult[]): string {
  const matched = [...latestResults(results).values()].filter((result) => result.matched).length;
  return `${matched} of ${STEPS.length} matched`;
}

/** What was expected and what was seen instead, for a step that did not match. */
export function describeMismatch({ expected, detected }: StepResult): string {
  const wrong = (Object.keys(expected) as (keyof Reading)[]).filter(
    (key) => expected[key] !== undefined && expected[key] !== detected[key],
  );
  if (wrong.length === 0) return 'OnAir saw something else.';
  const list = (reading: Partial<Reading>) =>
    joinWords(wrong.map((key) => describePart(key, reading[key])));
  return `Expected ${list(expected)}. OnAir saw ${list(detected)}.`;
}

const PHASES: Record<Reading['phase'], string> = {
  none: 'no call',
  lobby: 'the lobby',
  in_call: 'a call',
  unknown: 'a page it could not read',
};

function describePart(key: keyof Reading, value: string | undefined): string {
  if (key === 'phase') return PHASES[value as Reading['phase']];
  const device = key === 'mic' ? 'microphone' : 'camera';
  return value === 'unknown' ? `${device} not readable` : `${device} ${value}`;
}

function joinWords(words: string[]): string {
  if (words.length < 2) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}
