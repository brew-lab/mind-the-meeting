/**
 * The background without chrome.*: remembers the tabs, tells the sender when something changed, and keeps the button,
 * the alarm and open pages up to date. Everything that must survive the service worker is in storage; what is in memory
 * here may be lost at any line.
 */
import type {
  Broadcast,
  CheckStep,
  Delivery,
  HaPayload,
  Invitation,
  JoinAnswer,
  NameChoice,
  MeetingState,
  Reading,
  StepResult,
  Status,
} from '../shared/contract';
import { IDLE, KEYS, MEET_MATCH } from '../shared/contract';
import { toSettings } from '../shared/settings';
import { judge, type createRecorder } from '../diagnostics/recorder';
import { cleanSigns } from '../diagnostics/signs';
import { toBadge, type Badge } from './badge';
import { join, post, toTarget, type Say, type Target } from './home-assistant';
import {
  CANNOT_TELL,
  couldBeMeeting,
  isMeetUrl,
  merge,
  mergeReadings,
  needsWatching,
  nextTurnAt,
  sameReading,
  toReading,
  withFacts,
  without,
  withReading,
  withSilence,
  type TabFacts,
  type Tabs,
} from './merge';
import { newKeyPair } from './sealed';
import { createSender, EMPTY_OUTBOX, retryMinutes, type Extra, type Outbox } from './sender';

const HEARTBEAT_MINUTES = 0.5;

/** What is needed to know about a browser tab. The address is looked at and never kept. */
export interface TabInfo {
  id: number;
  url?: string;
  audible: boolean;
  /** `unloaded` is a discarded or crashed tab. */
  status: 'unloaded' | 'loading' | 'complete';
}

interface Store {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
}

/** Everything the background needs from the browser. */
export interface Ports {
  now(): number;
  local: Store;
  session: Store;
  /** Tabs on meet.google.com. */
  meetTabs(): Promise<TabInfo[]>;
  /** Null when there is no such tab. */
  tab(id: number): Promise<TabInfo | null>;
  /** Asks a tab for a fresh reading. Rejects when nothing in the tab listens. */
  ask(id: number): Promise<unknown>;
  /** Asks a tab for everything that readings go by, for the guided check. Rejects like `ask`. */
  askSigns(id: number): Promise<unknown>;
  /** Makes the browser put the content script into every Meet page that loads from now on, or stops that. */
  setReader(on: boolean): Promise<void>;
  /** Tells the content script in a tab to stop reading. Rejects like `ask`. */
  dismiss(id: number): Promise<unknown>;
  /** Puts the content script into a tab that is open. Rejects when that is impossible, as on an error page. */
  inject(id: number): Promise<void>;
  allowed(pattern: string): Promise<boolean>;
  say: Say;
  /** Repeats `tick` at this interval, or stops it. Must not start over when the interval stays the same. */
  setTick(minutes: number | null): Promise<void>;
  /** Calls `refresh` once, unless the service worker dies first. Replaces an earlier one. */
  wakeIn(ms: number | null): void;
  show(badge: Badge): Promise<void>;
  broadcast(message: Broadcast): void;
  /** Says that something failed, without saying what: errors can hold addresses and meeting codes. */
  complain(what: string): void;
}

/** How long to wait for a tab to answer, and for a page to be believed after something in it is gone. */
const WAITS = { answerMs: 3000, settleMs: 2000 };

export function createBackground(
  ports: Ports,
  recorder: Pick<ReturnType<typeof createRecorder>, 'add' | 'step' | 'stop'>,
  waits = WAITS,
) {
  const sender = createSender({
    now: ports.now,
    async wanted() {
      const settings = await loadSettings();
      return {
        // Paused means that Home Assistant is told that nothing is on, and then nothing more.
        state: settings.enabled ? await loadState() : { ...IDLE, health: 'ok' },
        target: toTarget(settings),
      };
    },
    loadOutbox,
    saveOutbox,
    saveDelivery: (delivery) => ports.session.set(KEYS.delivery, delivery),
    post: send,
  });

  // ---- Storage -----------------------------------------------------------------------------------------------------

  async function loadTabs(): Promise<Tabs> {
    return ((await ports.session.get(KEYS.tabs)) as Tabs | undefined) ?? {};
  }

  async function loadState(): Promise<MeetingState> {
    return merge(await loadTabs(), ports.now());
  }

  async function loadSettings() {
    return toSettings(await ports.local.get(KEYS.settings));
  }

  /** Until the user connects it, or asks to try it, nothing may be read from Meet. */
  async function mayRead(): Promise<boolean> {
    const settings = await loadSettings();
    return settings.trying || toTarget(settings) !== null;
  }

  async function send(target: Target, payload: HaPayload): Promise<Delivery> {
    const last = ((await ports.session.get(KEYS.route)) as string | undefined) ?? null;
    const { delivery, route } = await post(target, payload, last, ports.now, ports.say);
    // The goodbye after disconnecting must not bring the address back.
    if (route && route !== last && (await loadSettings()).haUrl)
      await ports.session.set(KEYS.route, route);
    return delivery;
  }

  /** The copy in the session is always the newest. The one on the disk is for after a crash. */
  async function loadOutbox(): Promise<Outbox> {
    const stored = (await ports.session.get(KEYS.outbox)) ?? (await ports.local.get(KEYS.outbox));
    return (stored as Outbox | undefined) ?? EMPTY_OUTBOX;
  }

  let lock: Promise<unknown> = Promise.resolve();

  /**
   * Keeps two events from reading the same tabs and overwriting each other's change. Whatever is saved here that needs
   * another look gets its alarm first, so that the alarm finishes the work if the worker dies on the next line.
   */
  function locked<T>(work: () => Promise<T>): Promise<T> {
    const run = lock.then(work);
    lock = run.catch(() => undefined);
    return run;
  }

  function saveOutbox(outbox: Outbox): Promise<void> {
    return locked(async () => {
      if (retryMinutes(outbox, ports.now()) !== null) await ports.setTick(HEARTBEAT_MINUTES);
      await ports.session.set(KEYS.outbox, outbox);
      // When the disk is full, Home Assistant must be told all the same.
      await ports.local
        .set(KEYS.outbox, outbox)
        .catch(() => ports.complain('Could not write down what Home Assistant knows'));
    });
  }

  /** How often tabs were ignored because nothing may be read. */
  let ignored = 0;

  function changeTabs(change: (tabs: Tabs) => Tabs): Promise<void> {
    return locked(async () => {
      const before = await loadTabs();
      const allowed = await mayRead();
      if (!allowed) {
        // What is ignored now has to be read again after connecting, even if that happens a moment later.
        ignored++;
        await ports.session.set(KEYS.reads, null);
      }
      const after = allowed ? change(before) : NO_TABS;
      if (after === before || (!allowed && Object.keys(before).length === 0)) return;
      if (needsWatching(after)) await ports.setTick(HEARTBEAT_MINUTES);
      await ports.session.set(KEYS.tabs, after);
      const [was, is] = [mergeReadings(before), mergeReadings(after)];
      if (sameReading(was, is)) return;
      await recorder
        .add([{ source: 'reading', name: 'changed', detail: { ...is } }])
        .catch(() => ports.complain('Could not record a reading'));
    });
  }

  // ---- Reading tabs ------------------------------------------------------------------------------------------------

  /** Counts what tabs said by themselves, so that a slower answer to a question does not overwrite it. */
  const heard = new Map<number, number>();
  const hear = (id: number) => heard.set(id, (heard.get(id) ?? 0) + 1);
  /** A page's last words can arrive after its tab was closed. */
  const closed = new Set<number>();

  /** What a tab does, unless it takes too long: a page that is busy or asleep keeps everyone waiting. */
  function inTime<T>(work: Promise<T>): Promise<T | 'silent'> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const silence = new Promise<'silent'>((resolve) => {
      timer = setTimeout(() => resolve('silent'), waits.answerMs);
    });
    return Promise.race([work, silence]).finally(() => clearTimeout(timer));
  }

  function askTab(id: number): Promise<Reading | 'nobody' | 'silent'> {
    const answer = ports.ask(id).then(
      // Empty when the page went away while it was asked.
      (value) => toReading(value) ?? ('silent' as const),
      () => 'nobody' as const,
    );
    return inTime(answer);
  }

  /** Asks a tab to read again, first making sure that the content script is there. */
  async function readTab(tab: TabInfo): Promise<Reading | 'nobody' | 'silent'> {
    if (tab.status === 'unloaded') return 'nobody';
    if (tab.url !== undefined && !isMeetUrl(tab.url)) return 'nobody';
    const answer = await askTab(tab.id);
    // While a page loads, its content script is still to come and will report by itself.
    if (answer !== 'nobody' || tab.status !== 'complete' || !isMeetUrl(tab.url)) return answer;
    try {
      if ((await inTime(ports.inject(tab.id))) === 'silent') return 'silent';
    } catch {
      return 'nobody';
    }
    const second = await askTab(tab.id);
    return second === 'nobody' ? CANNOT_TELL : second;
  }

  async function refreshTab(tab: TabInfo): Promise<void> {
    const { id } = tab;
    const before = heard.get(id);
    await changeTabs((tabs) => withFacts(tabs, id, factsOf(tab), ports.now()));
    const answer = await readTab(tab);
    await changeTabs((tabs) => {
      if (heard.get(id) !== before) return tabs;
      if (answer === 'nobody') return without(tabs, id);
      const facts = factsOf(tab);
      if (answer === 'silent' && (tabs[id] || !facts.meeting))
        return withSilence(tabs, id, ports.now());
      // Nothing is known yet about a meeting that does not answer, and it can well be a call.
      const reading = answer === 'silent' ? CANNOT_TELL : answer;
      // What is known by now is newer than what `tab` said before the question.
      return withReading(tabs, id, reading, tabs[id] ?? facts, ports.now());
    });
  }

  /** Reads every Meet tab again and forgets the ones that are gone. */
  async function refreshTabs(): Promise<void> {
    if (!(await mayRead())) {
      // Forgets them, unless it is allowed again by then. In that case they have to be looked at again.
      ignored++;
      return changeTabs((tabs) => tabs);
    }
    const listed = await ports.meetTabs();
    // A known tab can be missing from the list when access to Meet was withdrawn while its page runs on.
    const missing = Object.keys(await loadTabs())
      .map(Number)
      .filter((id) => !listed.some((tab) => tab.id === id));
    const others = await Promise.all(
      missing.map(async (id) => (await ports.tab(id)) ?? { ...GONE, id }),
    );
    await Promise.all([...listed, ...others].map(refreshTab));
  }

  let updating: Promise<unknown> = Promise.resolve();

  /** Starts or stops reading Meet, when a change of the settings made that necessary. One after the other. */
  function updateReader(): Promise<void> {
    const update = updating.then(async () => {
      const on = await mayRead();
      if ((await ports.session.get(KEYS.reads)) === on) return;
      const before = ignored;
      await ports.setReader(on);
      if (!on) {
        for (const { id } of await ports.meetTabs()) await ports.dismiss(id).catch(() => undefined);
        // A guided check looks at Meet too.
        await recorder.stop().catch(() => ports.complain('Could not end the check'));
        await ports.session.set(KEYS.route, null);
      }
      await refreshTabs();
      // Last, so that a worker that dies before this starts over.
      await ports.session.set(KEYS.reads, on && ignored !== before ? null : on);
    });
    updating = update.catch(() => undefined);
    return update;
  }

  /** What every Meet tab and its floating window show, for the report. Null for a tab that does not answer. */
  async function readSigns(): Promise<StepResult['signs']> {
    const tabs = await ports.meetTabs();
    const answers = tabs.map(({ id, status }) =>
      status === 'unloaded' ? null : inTime(ports.askSigns(id)).catch(() => null),
    );
    return (await Promise.all(answers)).flatMap((signs) =>
      Array.isArray(signs) ? signs.map(cleanSigns) : null,
    );
  }

  // ---- Acting on it ------------------------------------------------------------------------------------------------

  let starting: Promise<{ fresh: boolean }> | undefined;

  /**
   * Finds the Meet tabs that were there before this extension was started, updated or enabled. Until that is done,
   * "nothing is on" may only mean that nobody has looked, so nothing may be sent.
   */
  function start(): Promise<{ fresh: boolean }> {
    starting ??= (async () => {
      // Empties when the browser starts and when the extension is updated or enabled, but not when the worker sleeps.
      if (await ports.session.get(KEYS.ready)) return { fresh: false };
      // Trying it was for that time only. Nobody should be read for weeks because of it.
      const settings = await loadSettings();
      if (settings.trying) await ports.local.set(KEYS.settings, { ...settings, trying: false });
      await updateReader();
      await updateTick();
      await ports.session.set(KEYS.ready, true);
      return { fresh: true };
    })();
    starting.catch(() => (starting = undefined));
    return starting;
  }

  /** Brings everything in line with what is stored. */
  async function settle(extra: Extra = {}): Promise<void> {
    try {
      await start();
      await publish();
      await sender.flush(extra);
      await updateTick();
      await publish();
    } catch {
      ports.complain('Could not bring everything up to date');
    }
  }

  function updateTick(): Promise<void> {
    return locked(async () => {
      const watching = needsWatching(await loadTabs());
      await ports.setTick(
        watching ? HEARTBEAT_MINUTES : retryMinutes(await loadOutbox(), ports.now()),
      );
    });
  }

  let published = '';

  function publish(): Promise<void> {
    return locked(async () => {
      const now = ports.now();
      const next = nextTurnAt(await loadTabs(), now);
      ports.wakeIn(next === null ? null : next - now);
      const current = await loadStatus();
      await ports.show(toBadge(current, (await loadOutbox()).failure?.since ?? null, now));
      const text = JSON.stringify(current);
      if (text !== published) ports.broadcast({ type: 'status-changed', status: current });
      published = text;
    });
  }

  async function loadStatus(): Promise<Status> {
    const settings = await loadSettings();
    const configured = toTarget(settings) !== null;
    const trying = settings.trying && !configured;
    const delivery = (await ports.session.get(KEYS.delivery)) as Delivery | undefined;
    // Right after connecting or trying, a busy page can take seconds to say what it shows.
    const unread = (configured || trying) && (await ports.session.get(KEYS.reads)) !== true;
    return {
      state: merge(await loadTabs(), ports.now(), { unread }),
      delivery: delivery ?? { status: 'never', at: null },
      enabled: settings.enabled,
      configured,
      trying,
      meetAllowed: await ports.allowed(MEET_MATCH),
    };
  }

  // ---- What can happen ---------------------------------------------------------------------------------------------

  /** Settings or permissions changed, so what failed may work now. */
  async function setupChanged(): Promise<void> {
    await start();
    await updateReader();
    await settle({ retry: true });
  }

  return {
    /** The worker started, for whatever reason. */
    async started(): Promise<void> {
      const { fresh } = await start();
      // It can have died right after connecting or disconnecting.
      await updateReader().catch(() => ports.complain('Could not start or stop reading'));
      // Also when it only slept: it may have died before it could send what it had saved.
      await settle({ retry: fresh, repeat: fresh });
    },

    /** A Meet tab says what it shows. Resolves once that is saved; sending goes on after it. */
    async read(tab: TabInfo, reading: Reading): Promise<void> {
      if (closed.has(tab.id)) return;
      hear(tab.id);
      await changeTabs((tabs) => withReading(tabs, tab.id, reading, factsOf(tab), ports.now()));
      void settle();
    },

    /** Something about any tab in the browser changed. */
    async tabChanged(tab: TabInfo, what: { page: boolean }): Promise<void> {
      if (!isMeetUrl(tab.url) && !(await loadTabs())[tab.id]) return;
      if (!(await mayRead())) return;
      if (what.page) await refreshTab(tab);
      else await changeTabs((tabs) => withFacts(tabs, tab.id, factsOf(tab), ports.now()));
      await settle();
    },

    async tabClosed(id: number): Promise<void> {
      closed.add(id);
      hear(id);
      await changeTabs((tabs) => without(tabs, id));
      await settle();
    },

    /** The alarm: heartbeat, or another try at saying that it is over. */
    async tick(): Promise<void> {
      await start();
      await refreshTabs();
      await settle({ retry: true, repeat: true });
    },

    /** The time asked for with `wakeIn` has come. */
    refresh: (): Promise<void> => settle(),

    setupChanged,

    async status(): Promise<Status> {
      await start();
      return loadStatus();
    },

    /** Uses the invitation that was opened last. Done here and not in a window, because a window can trust a certificate that
     * the background, which sends everything later, does not. */
    async join(name: string, choice: NameChoice | null): Promise<JoinAnswer> {
      const invitation = (await ports.session.get(KEYS.invitation)) as
        Invitation | null | undefined;
      if (!invitation) return { result: 'no-invitation' };
      const settings = await loadSettings();
      if (!settings.key) {
        settings.key = await newKeyPair();
        // Before asking: should the answer get lost, the next try gets the same name again instead of a second one.
        await ports.local.set(KEYS.settings, settings);
      }
      const { key } = settings;
      const { answer, outside, homeKey } = await join(invitation, { key, name, choice }, ports.say);
      if (answer.result !== 'accepted') return answer;
      const connected = {
        haUrl: invitation.origin,
        outsideUrl: outside,
        name: answer.name,
        homeKey,
      };
      await ports.local.set(KEYS.settings, {
        ...settings,
        ...connected,
        enabled: true,
        trying: false,
      });
      await ports.session.set(KEYS.invitation, null);
      await setupChanged();
      // Also when nothing is on, so that the sensors do not start as "unknown".
      await sender.test();
      void settle();
      return answer;
    },

    async test(): Promise<Delivery> {
      await start();
      const delivery = await sender.test();
      void settle();
      return delivery;
    },

    /** Compares a step of the guided check with what the pages show at this moment. */
    async checkStep(step: CheckStep): Promise<StepResult> {
      await start();
      const look = async () => {
        await refreshTabs();
        void settle();
        return mergeReadings(await loadTabs());
      };
      let seen = await look();
      if (!judge(step, seen).matched) {
        // The user can be quicker than the page: that a call is over is only believed after a moment.
        await new Promise((resolve) => setTimeout(resolve, waits.settleMs));
        seen = await look();
      }
      return recorder.step(step, seen, await readSigns());
    },
  };
}

const NO_TABS: Tabs = {};

const GONE: Omit<TabInfo, 'id'> = { audible: false, status: 'unloaded' };

function factsOf(tab: TabInfo): TabFacts {
  return { meeting: couldBeMeeting(tab.url), audible: tab.audible };
}
