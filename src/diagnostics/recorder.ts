/** Keeps the guided check: what was expected, what was detected, and what the page hook saw. */
import {
  FILES,
  KEYS,
  MEET_MATCH,
  type CheckStep,
  type DiagEvent,
  type DiagReport,
  type DiagStatus,
  type Reading,
  type StepResult,
} from '../shared/contract';
import { cleanEvent, LONGEST_MS, READING_EVENTS, type NewEvent } from './events';

export const MOST_EVENTS = 1000;

const HOOK_ID = 'meeting-diagnostics-hook';
const RELAY_ID = 'meeting-diagnostics-relay';

interface Check {
  running: boolean;
  pretendHeadset: boolean;
  hooked: boolean;
  startedAt: number;
  steps: StepResult[];
  events: DiagEvent[];
  dropped: number;
}

const EXPECTED: Record<CheckStep, Partial<Reading>> = {
  'pre-join': { phase: 'lobby', mic: 'on', camera: 'on' },
  joined: { phase: 'in_call', mic: 'on', camera: 'on' },
  muted: { phase: 'in_call', mic: 'off' },
  unmuted: { phase: 'in_call', mic: 'on' },
  'camera-off': { phase: 'in_call', camera: 'off' },
  'camera-on': { phase: 'in_call', camera: 'on' },
  background: { phase: 'in_call', mic: 'on', camera: 'on' },
  left: { phase: 'none' },
};

/** `unknown` is never expected, so it never matches. */
export function judge(step: CheckStep, detected: Reading): Omit<StepResult, 'signs'> {
  const expected = EXPECTED[step];
  const { phase, mic, camera } = detected;
  const matched =
    phase === expected.phase &&
    (expected.mic === undefined || mic === expected.mic) &&
    (expected.camera === undefined || camera === expected.camera);
  return { step, expected: { ...expected }, detected: { phase, mic, camera }, matched };
}

/** The event to add when a tab's reading changed during a check. */
export function readingEvent({ phase, mic, camera }: Reading): NewEvent {
  return { source: 'reading', name: 'changed', detail: { phase, mic, camera } };
}

/** Only known words are kept. A reading may carry more fields than the three that matter here. */
function clean(event: NewEvent): NewEvent | null {
  if (event?.source !== 'reading') return cleanEvent(event);
  const { phase, mic, camera } = event.detail ?? {};
  return cleanEvent(readingEvent({ phase, mic, camera } as Reading), READING_EVENTS);
}

export function createRecorder() {
  let turn: Promise<unknown> = Promise.resolve();
  /** Whether this life of the worker has compared the stored check with the scripts in place. */
  let compared = false;

  /** Storage is read, changed and written, so one caller at a time. */
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const result = turn.then(work);
    turn = result.catch(() => undefined);
    return result;
  }

  async function save(check: Check): Promise<void> {
    await chrome.storage.local.set({ [KEYS.diag]: check });
  }

  async function load(): Promise<Check | null> {
    const stored = await chrome.storage.local.get(KEYS.diag);
    const check = (stored[KEYS.diag] as Check | undefined) ?? null;
    const tooLong = check?.running && Date.now() - check.startedAt > LONGEST_MS;
    if (compared && !tooLong) return check;

    // A browser restart or an update removes the scripts but not the data, and the worker may have died half-way.
    const inPlace = (await registered()).length === 2;
    if (check?.running && (tooLong || !inPlace)) {
      check.running = false;
      await save(check);
    }
    if (!check?.running) await unregister();
    compared = true;
    return check;
  }

  return {
    /** Starts afresh, and forgets the check before. Rejects when the browser refuses the scripts. */
    start: ({ pretendHeadset }: { pretendHeadset: boolean }): Promise<DiagStatus> =>
      inTurn(async () => {
        compared = false; // until this has worked
        await unregister();
        await register(pretendHeadset);
        const check: Check = {
          running: true,
          pretendHeadset,
          hooked: false,
          startedAt: Date.now(),
          steps: [],
          events: [],
          dropped: 0,
        };
        await save(check);
        compared = true;
        return statusOf(check);
      }),

    /** The last answer for a step counts, so that a step can be done again. */
    step: (step: CheckStep, detected: Reading, signs: StepResult['signs']): Promise<StepResult> =>
      inTurn(async () => {
        const result = { ...judge(step, detected), signs };
        const check = await load();
        if (check?.running) {
          check.steps = [...check.steps.filter((earlier) => earlier.step !== step), result];
          append(check, [{ source: 'step', name: step, detail: { matched: result.matched } }]);
          await save(check);
        }
        return result;
      }),

    stop: (): Promise<DiagStatus> =>
      inTurn(async () => {
        await unregister();
        const check = await load();
        if (check?.running) {
          check.running = false;
          await save(check);
        }
        return statusOf(check);
      }),

    status: (): Promise<DiagStatus> => inTurn(async () => statusOf(await load())),

    report: (): Promise<DiagReport | null> =>
      inTurn(async () => {
        const check = await load();
        return check && reportOf(check);
      }),

    /** Forgets everything, and stops the check if one is running. */
    clear: (): Promise<DiagStatus> =>
      inTurn(async () => {
        await unregister();
        await chrome.storage.local.remove(KEYS.diag);
        return statusOf(null);
      }),

    /** Ignored when no check is running, so callers need not ask first. */
    add: (events: NewEvent[]): Promise<void> =>
      inTurn(async () => {
        const check = await load();
        if (!check?.running) return;
        const known = events.flatMap((event) => clean(event) ?? []);
        if (known.length === 0) return;
        append(check, known);
        await save(check);
      }),
  };
}

function append(check: Check, events: NewEvent[]): void {
  const t = Date.now() - check.startedAt;
  check.hooked ||= events.some(({ source, name }) => `${source}/${name}` === 'page/hook-ready');
  check.events.push(...events.map((event) => ({ t, ...event })));
  const extra = check.events.length - MOST_EVENTS;
  if (extra <= 0) return;
  check.events.splice(0, extra);
  check.dropped += extra;
}

function statusOf(check: Check | null): DiagStatus {
  return {
    running: check?.running ?? false,
    pretendHeadset: check?.pretendHeadset ?? false,
    hooked: check?.hooked ?? false,
    steps: check?.steps ?? [],
    eventCount: check?.events.length ?? 0,
  };
}

function reportOf(check: Check): DiagReport {
  const { pretendHeadset, hooked, startedAt, steps, events, dropped } = check;
  return {
    version: 1,
    extensionVersion: chrome.runtime.getManifest().version,
    browser: browserName(),
    startedAt: new Date(startedAt).toISOString(),
    pretendHeadset,
    hooked,
    steps,
    events,
    dropped,
  };
}

const NAMES: Record<string, string> = {
  'Google Chrome': 'Chrome',
  'Microsoft Edge': 'Edge',
  Brave: 'Brave',
  Chromium: 'Chromium',
};

/** Such as `Chrome 161`. Every browser of the family also lists `Chromium`, so that one comes last. */
export function browserName(): string {
  const { userAgentData } = navigator as Navigator & {
    userAgentData?: { brands: { brand: string; version: string }[] };
  };
  for (const [brand, name] of Object.entries(NAMES)) {
    const found = userAgentData?.brands.find((entry) => entry.brand === brand);
    if (found) return `${name} ${found.version}`;
  }
  return 'unknown';
}

function registered(): Promise<chrome.scripting.RegisteredContentScript[]> {
  return chrome.scripting.getRegisteredContentScripts({ ids: [HOOK_ID, RELAY_ID] });
}

async function register(pretendHeadset: boolean): Promise<void> {
  const common = {
    matches: [MEET_MATCH],
    runAt: 'document_start' as const,
    persistAcrossSessions: false,
  };
  await chrome.scripting.registerContentScripts([
    {
      ...common,
      id: HOOK_ID,
      js: [pretendHeadset ? FILES.diagHookHeadset : FILES.diagHook],
      world: 'MAIN',
    },
    { ...common, id: RELAY_ID, js: [FILES.diagRelay], world: 'ISOLATED' },
  ]);
}

/** Unregistering an id that is not registered is an error, so look first. */
async function unregister(): Promise<void> {
  const ids = (await registered()).map((script) => script.id);
  if (ids.length > 0) await chrome.scripting.unregisterContentScripts({ ids });
}
