/**
 * Everything the page hook can say, as a closed vocabulary. The page can forge whatever the hook sends, so only events
 * made of these exact words, booleans and small numbers get through: a name or a meeting code has nowhere to hide.
 */
import type { DiagEvent } from '../shared/contract';

export type NewEvent = Omit<DiagEvent, 't'>;

/** A check takes minutes. One that was forgotten must not leave the hook in every meeting. */
export const LONGEST_MS = 60 * 60_000;

const KIND = ['audio', 'video'] as const;
const ORIGIN = ['capture', 'screen', 'remote', 'made-by-page'] as const;
const PATH = ['microphone', 'sent-audio'] as const;
const STATE = ['new', 'connecting', 'connected', 'disconnected', 'failed', 'closed'] as const;
export type ConnectionState = (typeof STATE)[number];
export const ERRORS = [
  'AbortError',
  'InvalidStateError',
  'NotAllowedError',
  'NotFoundError',
  'NotReadableError',
  'OverconstrainedError',
  'SecurityError',
  'TypeError',
  'other',
] as const;

const TRACK = { track: 'number', kind: KIND, origin: ORIGIN } as const;

/** By source, then name: the exact fields of the detail. Tracks, connections and so on are counted from 1 per page. */
export const PAGE_EVENTS = {
  page: {
    'hook-ready': { hid: 'flag', pretendHeadset: 'flag' },
    'capture-asked': { audio: 'flag', video: 'flag' },
    'capture-refused': { error: ERRORS },
    'screen-asked': {},
    'screen-refused': { error: ERRORS },
    /** A volume in Meet's sound graph was set to zero, or back up. */
    gain: { gain: 'number', silent: 'flag' },
    'audio-linked': { path: PATH },
    'audio-unlinked': { path: PATH },
    /** The page was too busy to report everything. */
    'events-skipped': { count: 'number' },
  },
  track: {
    captured: TRACK,
    cloned: { ...TRACK, from: 'number' },
    enabled: { ...TRACK, sent: 'flag', enabled: 'flag' },
    stopped: { ...TRACK, sent: 'flag' },
    /** The browser ended it, for example because the device was unplugged. */
    ended: TRACK,
  },
  connection: {
    created: { connection: 'number' },
    state: { connection: 'number', state: STATE },
    closed: { connection: 'number' },
    /** What a sender sends was swapped. `track` is null when it now sends nothing. */
    'track-replaced': {
      connection: 'number or null',
      sender: 'number',
      kind: [...KIND, 'unknown'],
      track: 'number or null',
      was: 'number or null',
    },
  },
  headset: {
    'devices-listed': {},
    'device-asked': { telephony: 'flag' },
    opened: {},
    closed: {},
    forgotten: {},
    lights: { offHook: 'flag', mute: 'flag' },
    'other-report': { report: 'number', bytes: 'number' },
  },
} as const satisfies Vocabulary;

/** The one event that comes from the background instead: what the tabs show, taken together. */
export const READING_EVENTS = {
  reading: {
    changed: {
      phase: ['none', 'lobby', 'in_call', 'unknown'],
      mic: ['on', 'off', 'unknown'],
      camera: ['on', 'off', 'unknown'],
    },
  },
} as const satisfies Vocabulary;

type Vocabulary = Record<string, Record<string, Fields>>;
type Field = 'flag' | 'number' | 'number or null' | readonly string[];
export type Fields = Record<string, Field>;
type PageEvents = typeof PAGE_EVENTS;
type Value<F> = F extends 'flag'
  ? boolean
  : F extends 'number'
    ? number
    : F extends 'number or null'
      ? number | null
      : F extends readonly (infer Word)[]
        ? Word
        : never;

/** Reports one event. Typed by the vocabulary, so the hook cannot send what the relay would refuse. */
export type Report = <S extends keyof PageEvents, N extends keyof PageEvents[S]>(
  source: S,
  name: N,
  detail: { -readonly [K in keyof PageEvents[S][N]]: Value<PageEvents[S][N][K]> },
) => void;

const LARGEST = 100_000;

function fits(field: Field, value: unknown): boolean {
  if (field === 'flag') return typeof value === 'boolean';
  if (field === 'number or null' && value === null) return true;
  if (typeof field === 'string')
    return Number.isInteger(value) && Number(value) >= 0 && Number(value) <= LARGEST;
  return typeof value === 'string' && field.includes(value);
}

function own<T>(table: Record<string, T>, key: unknown): T | undefined {
  return typeof key === 'string' && Object.hasOwn(table, key) ? table[key] : undefined;
}

/** A fresh copy of an object, or null when it does not have exactly these fields with values that fit. */
export function cleanFields(
  fields: Fields,
  input: unknown,
): NonNullable<DiagEvent['detail']> | null {
  if (typeof input !== 'object' || input === null) return null;
  const expected = Object.entries(fields);
  if (Object.keys(input).length !== expected.length) return null;
  const copy: NonNullable<DiagEvent['detail']> = {};
  for (const [key, field] of expected) {
    const value: unknown = (input as Record<string, unknown>)[key];
    if (!fits(field, value)) return null;
    copy[key] = value as string | number | boolean | null;
  }
  return copy;
}

/** A fresh copy of an event, or null when it is not exactly one of the known ones. */
export function cleanEvent(input: unknown, vocabulary: Vocabulary = PAGE_EVENTS): NewEvent | null {
  if (typeof input !== 'object' || input === null) return null;
  const { source, name, detail } = input as Record<string, unknown>;
  const names = own(vocabulary, source);
  const fields = names && own(names, name);
  const copy = fields && cleanFields(fields, detail);
  return copy
    ? { source: source as DiagEvent['source'], name: name as string, detail: copy }
    : null;
}
