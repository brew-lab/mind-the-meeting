/** The eight steps of the guided check, and what to say about their results. */
import type { CheckStep, DiagStatus, Reading, StepResult } from '../shared/contract';
import { count, list, sentences, t, type Plain } from '../shared/words';

export interface StepText {
  step: CheckStep;
  /** Short name in the list. */
  name: Plain;
  instruction: Plain;
}

export const STEPS: readonly StepText[] = [
  { step: 'pre-join', name: 'check_pre_join', instruction: 'check_pre_join_do' },
  { step: 'joined', name: 'check_joined', instruction: 'check_joined_do' },
  { step: 'muted', name: 'check_muted', instruction: 'check_muted_do' },
  { step: 'unmuted', name: 'check_unmuted', instruction: 'check_unmuted_do' },
  { step: 'camera-off', name: 'check_camera_off', instruction: 'check_camera_off_do' },
  { step: 'camera-on', name: 'check_camera_on', instruction: 'check_camera_on_do' },
  { step: 'background', name: 'check_background', instruction: 'check_background_do' },
  { step: 'left', name: 'check_left', instruction: 'check_left_do' },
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
  return count('check_matched', matched, matched, STEPS.length);
}

/** What was expected and what was seen instead, for a step that did not match. */
export function describeMismatch({ expected, detected }: StepResult): string {
  const wrong = (Object.keys(expected) as (keyof Reading)[]).filter(
    (key) => expected[key] !== undefined && expected[key] !== detected[key],
  );
  if (wrong.length === 0) return t('check_saw_else');
  const parts = (reading: Partial<Reading>) => list(wrong.map((key) => describePart(key, reading)));
  return sentences(t('check_expected', parts(expected)), t('check_saw', parts(detected)));
}

function describePart(
  key: keyof Reading,
  { phase = 'unknown', camera = 'unknown', mic = 'unknown' }: Partial<Reading>,
): string {
  if (key === 'phase') return t(`saw_${phase}`);
  return key === 'mic' ? t(`saw_mic_${mic}`) : t(`saw_camera_${camera}`);
}
