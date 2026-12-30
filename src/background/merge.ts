/** Remembers what each Meet tab last showed and merges the tabs into one state. No chrome.*, no clock. */
import type { Device, MeetingState, Phase, Reading } from '../shared/contract';

/** What is remembered about one Meet tab. Nothing in it says which meeting it is. */
export interface TabRecord {
  reading: Reading;
  /** The page could be a meeting, going by its address. */
  meeting: boolean;
  audible: boolean;
  /**
   * Since when a meeting page has made sound without a call being read from it, in one and the same phase. Pauses are
   * left out: each one moves this forward by as long as it lasted, until the page counts as unreadable.
   */
  suspectSince: number | null;
  /** Since when such a page has been quiet, or null while it makes sound. */
  quietSince: number | null;
  /** When its reading last stopped being `in_call`. */
  leftCallAt: number | null;
  /** Since when it has not answered when asked to read again, or null. */
  silentSince: number | null;
}

/** By tab ID. */
export type Tabs = Record<string, TabRecord>;

/** What the browser says about a tab, as opposed to what its page shows. */
export type TabFacts = Pick<TabRecord, 'meeting' | 'audible'>;

const SUSPECT_AFTER_MS = 20_000;
const LEFT_CALL_GRACE_MS = 30_000;
/** People pause. Only this much silence means that the sound before it is over and done with. */
const QUIET_UNTIL_OVER_MS = 60_000;
/** One slow answer happens in a busy call. Just under a heartbeat, so that the second one in a row counts. */
const SILENT_UNTIL_UNKNOWN_MS = 25_000;

/** Both lists run from the one that wins to the one that loses. */
const PHASES: readonly Phase[] = ['in_call', 'unknown', 'lobby', 'none'];
const DEVICES: readonly Device[] = ['on', 'unknown', 'off'];

export const CANNOT_TELL: Reading = { phase: 'unknown', mic: 'unknown', camera: 'unknown' };

/** Copies the three known fields, so that nothing else a page sends can be stored. Null when it is not a reading. */
export function toReading(value: unknown): Reading | null {
  if (typeof value !== 'object' || value === null) return null;
  const { phase, mic, camera } = value as Partial<Reading>;
  if (!phase || !mic || !camera) return null;
  if (!PHASES.includes(phase) || !DEVICES.includes(mic) || !DEVICES.includes(camera)) return null;
  return { phase, mic, camera };
}

export function sameReading(a: Reading, b: Reading): boolean {
  return a.phase === b.phase && a.mic === b.mic && a.camera === b.camera;
}

/** The tab said what it shows. */
export function withReading(
  tabs: Tabs,
  id: number,
  reading: Reading,
  { meeting, audible }: TabFacts,
  now: number,
): Tabs {
  const before = tabs[id];
  const left = before?.reading.phase === 'in_call' && reading.phase !== 'in_call';
  const samePhase = before?.reading.phase === reading.phase;
  return put(tabs, id, now, {
    reading,
    meeting,
    audible,
    // A page that shows something else than before is being read after all, so the count starts over.
    suspectSince: samePhase ? before.suspectSince : null,
    quietSince: samePhase ? before.quietSince : null,
    leftCallAt: left ? now : (before?.leftCallAt ?? null),
    silentSince: null,
  });
}

/** The browser said something about a tab that is already known. */
export function withFacts(tabs: Tabs, id: number, facts: TabFacts, now: number): Tabs {
  const before = tabs[id];
  if (!before || (before.meeting === facts.meeting && before.audible === facts.audible))
    return tabs;
  return put(tabs, id, now, { ...before, ...facts });
}

/**
 * The tab exists but did not answer. A tab that showed nothing stays that way: a page too frozen to answer cannot have
 * joined a call either.
 */
export function withSilence(tabs: Tabs, id: number, now: number): Tabs {
  const before = tabs[id];
  if (!before) return tabs;
  if (before.reading.phase === 'none') return put(tabs, id, now, before);
  const silentSince = before.silentSince ?? now;
  if (now - silentSince < SILENT_UNTIL_UNKNOWN_MS)
    return put(tabs, id, now, { ...before, silentSince });
  return withReading(tabs, id, CANNOT_TELL, before, now);
}

export function without(tabs: Tabs, id: number): Tabs {
  if (!tabs[id]) return tabs;
  const { [id]: _gone, ...rest } = tabs;
  return rest;
}

function put(tabs: Tabs, id: number, now: number, record: TabRecord): Tabs {
  return { ...tabs, [id]: { ...record, ...suspicion(record, now) } };
}

const TRUSTED = { suspectSince: null, quietSince: null };

function suspicion(record: TabRecord, now: number): Pick<TabRecord, 'suspectSince' | 'quietSince'> {
  const { reading, meeting, audible, suspectSince, quietSince } = record;
  if (!meeting || reading.phase === 'in_call') return TRUSTED;
  const paused = quietSince === null ? 0 : now - quietSince;
  if (suspectSince === null || paused >= QUIET_UNTIL_OVER_MS)
    return audible ? { suspectSince: now, quietSince: null } : TRUSTED;
  if (!audible) return { suspectSince, quietSince: quietSince ?? now };
  const heardSince = isUnreadable(record, now) ? suspectSince : suspectSince + paused;
  return { suspectSince: heardSince, quietSince: null };
}

/** What the pages show, taken together, without judging whether they can be believed. */
export function mergeReadings(tabs: Tabs): Reading {
  return mergeAll(Object.values(tabs).map((tab) => tab.reading));
}

function mergeAll(readings: Reading[]): Reading {
  const phase = PHASES.find((p) => readings.some((r) => r.phase === p)) ?? 'none';
  const winners = readings.filter((r) => r.phase === phase);
  const device = (which: 'mic' | 'camera') =>
    DEVICES.find((d) => winners.some((r) => r[which] === d)) ?? 'off';
  return { phase, mic: device('mic'), camera: device('camera') };
}

/** The state of the whole browser. `unread` when there can be tabs that nobody has read yet, and any of them can be a call. */
export function merge(tabs: Tabs, now: number, { unread = false } = {}): MeetingState {
  const records = Object.values(tabs);
  const believed = records.map((tab) => (isUnreadable(tab, now) ? doubted(tab) : tab.reading));
  const degraded = records.some((tab) => isUnreadable(tab, now));
  const state = mergeAll(unread ? [...believed, CANNOT_TELL] : believed);
  return { ...state, health: degraded ? 'degraded' : 'ok' };
}

function doubted({ reading }: TabRecord): Reading {
  // In `none`, off was assumed and not read, so it is no longer known either.
  return reading.phase === 'none' ? CANNOT_TELL : { ...reading, phase: 'unknown' };
}

/** When a tab will next begin or cease to count as unreadable if nothing happens, or null. */
export function nextTurnAt(tabs: Tabs, now: number): number | null {
  const times = Object.values(tabs)
    .flatMap(unreadableBetween)
    .filter((at) => at > now && at < Infinity);
  return times.length ? Math.min(...times) : null;
}

function isUnreadable(tab: TabRecord, now: number): boolean {
  const [from, until] = unreadableBetween(tab);
  return from <= now && now < until;
}

/** From when until when a tab counts as unreadable if nothing happens. */
function unreadableBetween({
  suspectSince,
  quietSince,
  leftCallAt,
}: TabRecord): [from: number, until: number] {
  if (suspectSince === null) return [Infinity, Infinity];
  const from = Math.max(
    suspectSince + SUSPECT_AFTER_MS,
    leftCallAt === null ? 0 : leftCallAt + LEFT_CALL_GRACE_MS,
  );
  if (quietSince === null) return [from, Infinity];
  // Silence proves nothing, so a page that fell silent before that point does not reach it.
  if (quietSince < from) return [Infinity, Infinity];
  return [from, quietSince + QUIET_UNTIL_OVER_MS];
}

/** Whether the tabs must be looked at regularly: something is on, or a tab is suspicious. */
export function needsWatching(tabs: Tabs): boolean {
  return Object.values(tabs).some((t) => t.reading.phase !== 'none' || t.suspectSince !== null);
}

const MEET_ORIGIN = 'https://meet.google.com';

export function isMeetUrl(url: string | undefined): boolean {
  return url !== undefined && URL.canParse(url) && new URL(url).origin === MEET_ORIGIN;
}

/** The address can only rule pages out: the lobby, the call and the page after it all share one. */
export function couldBeMeeting(url: string | undefined): boolean {
  if (url === undefined || !isMeetUrl(url)) return false;
  return !/^\/($|_|(landing|new|lookup|unsupported)(\/|$))/.test(new URL(url).pathname);
}
