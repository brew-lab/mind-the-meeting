/** What Home Assistant should be told, and ways to wait for it. */
import { isDeepStrictEqual } from 'node:util';
import { expect } from '@playwright/test';
import type { HaPayload } from '../../src/shared/contract';
import type { PretendHomeAssistant } from './home-assistant';

/** The part of a payload that says what is going on. */
export type Told = Omit<HaPayload, 'version' | 'reason' | 'sent_at'>;
type Known = boolean | null;

export const lobby = (mic: Known, camera: Known): Told => ({
  phase: 'lobby',
  in_call: false,
  lobby: true,
  mic,
  camera,
  healthy: true,
});

export const inCall = (mic: Known, camera: Known): Told => ({
  phase: 'in_call',
  in_call: true,
  lobby: false,
  mic,
  camera,
  healthy: true,
});

/** A page that says less than it did: in a call or not, nobody can tell. */
export const unsure = (mic: Known, camera: Known): Told => ({
  phase: 'unknown',
  in_call: null,
  lobby: null,
  mic,
  camera,
  healthy: true,
});

export const NOTHING: Told = {
  phase: 'none',
  in_call: false,
  lobby: false,
  mic: false,
  camera: false,
  healthy: true,
};

/** Probably in a call that can no longer be read. */
export const CANNOT_TELL: Told = {
  phase: 'unknown',
  in_call: null,
  lobby: null,
  mic: null,
  camera: null,
  healthy: false,
};

export function toldIn({ version, reason, sent_at, ...told }: HaPayload): Told {
  void [version, reason, sent_at];
  return told;
}

/** Everything told so far, without repeats. */
export function story(home: PretendHomeAssistant): Told[] {
  const all = home.payloads.map(toldIn);
  return all.filter((told, index) => index === 0 || !isDeepStrictEqual(told, all[index - 1]));
}

/** When Home Assistant was first told this, in epoch milliseconds, or `Infinity`. */
export function firstToldAt(home: PretendHomeAssistant, told: Told): number {
  const arrival = home.arrivals.find(
    ({ payload }) => payload && isDeepStrictEqual(toldIn(payload), told),
  );
  return arrival?.at ?? Infinity;
}

/** Waits until this is the last thing Home Assistant was told. */
export async function hears(
  home: PretendHomeAssistant,
  told: Told,
  { within = 8_000 } = {},
): Promise<void> {
  const latest = () => (home.last ? toldIn(home.last) : 'nothing yet');
  await expect.poll(latest, { timeout: within, intervals: [50] }).toEqual(told);
}

/** Checks that for a while Home Assistant is told nothing else, though it may be told the same again. */
export async function hearsNothingNew(home: PretendHomeAssistant, ms: number): Promise<void> {
  const before = story(home);
  await pause(ms);
  expect(story(home)).toEqual(before);
}

export const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
