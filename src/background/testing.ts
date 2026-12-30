/** A pretend browser and Home Assistant for the tests, in which the service worker can die at any step. */
import type {
  Broadcast,
  HaPayload,
  HaReply,
  KeyPair,
  PageSigns,
  Reading,
  Settings,
} from '../shared/contract';
import { KEYS, MEET_MATCH } from '../shared/contract';
import type { Badge } from './badge';
import { createBackground, type Ports, type TabInfo } from './background';

export const NONE: Reading = { phase: 'none', mic: 'off', camera: 'off' };
export const LOBBY: Reading = { phase: 'lobby', mic: 'on', camera: 'on' };
export const CALL: Reading = { phase: 'in_call', mic: 'on', camera: 'off' };
export const MUTED: Reading = { phase: 'in_call', mic: 'off', camera: 'off' };

export const SETTINGS: Settings = {
  haUrl: 'http://ha.local:8123',
  outsideUrl: '',
  name: 'Anna',
  homeKey: 'home',
  key: { open: 'anna', secret: 'a1a1' },
  enabled: true,
  trying: false,
};

/** What the integration answers, once it is out of the box. */
export const answers = (reply: Omit<HaReply, 'app'>) => async (): Promise<HaReply | null> => ({
  app: 'mind_the_meeting',
  key: 'home',
  ...reply,
});
export const accepted = answers({ result: 'accepted' });
/** Nobody there, or nobody that we know. */
export const down = async (): Promise<HaReply | null> => null;

/** `no script` is a page our content script is not in yet, `frozen` one that never answers. */
type Page = Reading | 'no script' | 'frozen';

export interface Tab extends TabInfo {
  page: Page;
  /** What the page shows once the content script is put into it. Without it, that is impossible. */
  hidden?: Reading | Promise<Reading>;
  signs?: PageSigns[];
}

interface Received extends HaPayload {
  url: string;
  as: { key: KeyPair; homeKey: string | null };
}

export class World {
  now = Date.UTC(2026, 0, 1);
  tabs: Tab[] = [];
  alarm: number | null = null;
  /** Whether the user lets the extension read Meet. */
  meetAllowed = true;
  /** Whether pages that load get the content script, and which tabs were told to stop. */
  reads = false;
  dismissed: number[] = [];
  received: Received[] = [];
  /** Requests to be let in. */
  joins: Record<string, unknown>[] = [];
  /** How Home Assistant treats a request that reached it. */
  reply: () => Promise<HaReply | null> = accepted;
  badge: Badge = { text: '', title: '' };
  broadcasts: Broadcast[] = [];
  complaints: string[] = [];
  recorded: Reading[] = [];
  checksEnded = 0;
  wakeAt: number | null = null;
  local = new Map<string, unknown>([[KEYS.settings, SETTINGS]]);
  session = new Map<string, unknown>();
  /** How long each thing asked of the browser takes. */
  delay: () => Promise<void> = async () => {};
  /** How many more steps the worker lives. */
  stepsLeft = Infinity;
  /** Nothing more fits into storage.local. Storage of the session is in memory. */
  diskFull = false;
  private life = 0;

  /** Starts the service worker, and ends the one before. */
  start() {
    const life = ++this.life;
    const step = <A extends unknown[], T>(work: (...args: A) => T | Promise<T>) => {
      return async (...args: A): Promise<T> => {
        if (this.stepsLeft-- <= 0) this.life++;
        if (life !== this.life) return new Promise<never>(() => {});
        const result = await work(...args);
        await this.delay();
        return life === this.life ? result : new Promise<never>(() => {});
      };
    };
    const store = (map: Map<string, unknown>) => ({
      get: step((key: string) => structuredClone(map.get(key))),
      set: step((key: string, value: unknown) => {
        if (this.diskFull && map === this.local) throw new Error('FILE_ERROR_NO_SPACE');
        map.set(key, structuredClone(value));
      }),
    });
    const find = (id: number) => this.tabs.find((tab) => tab.id === id);
    const ports: Ports = {
      now: () => this.now,
      local: store(this.local),
      session: store(this.session),
      meetTabs: step(() => this.tabs.filter((t) => t.url?.startsWith('https://meet.google.com/'))),
      tab: step((id) => find(id) ?? null),
      ask: step((id) => {
        const page = find(id)?.page;
        if (page === 'frozen') return new Promise(() => {});
        if (!page || page === 'no script') throw new Error('Receiving end does not exist');
        return page;
      }),
      askSigns: step((id) => {
        if (find(id)?.page === 'frozen') return new Promise(() => {});
        return find(id)?.signs;
      }),
      setReader: step((on) => void (this.reads = on)),
      dismiss: step((id) => void this.dismissed.push(id)),
      inject: step(async (id) => {
        const tab = find(id);
        if (!tab?.hidden) throw new Error('Cannot access contents of url "https://meet…"');
        tab.page = await tab.hidden;
      }),
      allowed: step((pattern) => pattern === MEET_MATCH && this.meetAllowed),
      say: step((url, as, message) => {
        if (url.endsWith('/join')) this.joins.push({ ...message, url, as });
        else this.received.push({ ...(message as HaPayload), url, as });
        return this.reply();
      }),
      setTick: step((minutes) => void (this.alarm = minutes)),
      wakeIn: (ms) => void (this.wakeAt = ms === null ? null : this.now + ms),
      show: step((badge) => void (this.badge = badge)),
      broadcast: (message) => void this.broadcasts.push(message),
      complain: (what) => void this.complaints.push(what),
    };
    const recorder = {
      add: async (events) => void this.recorded.push(...events.map((e) => e.detail as never)),
      step: async (step, detected, signs) => ({
        step,
        expected: {},
        detected,
        matched: true,
        signs,
      }),
      stop: async () => {
        this.checksEnded++;
        return { running: false, pretendHeadset: false, hooked: false, steps: [], eventCount: 0 };
      },
    } satisfies Parameters<typeof createBackground>[1];
    return createBackground(ports, recorder, { answerMs: 50, settleMs: 50 });
  }

  /** The browser ends without warning: only storage.local is left. */
  crash(): void {
    this.life++;
    this.session.clear();
    this.tabs = [];
    this.alarm = null;
  }

  set settings(settings: Settings) {
    this.local.set(KEYS.settings, settings);
  }

  get settings(): Settings {
    return this.local.get(KEYS.settings) as Settings;
  }

  get last(): Received | undefined {
    return this.received.at(-1);
  }

  /** The phases Home Assistant received, in order. */
  get phases(): string[] {
    return this.received.map(({ phase }) => phase);
  }
}

export function meetTab(page: Page, more: Partial<Tab> = {}): Tab {
  const url = 'https://meet.google.com/abc-defg-hij';
  return { id: 1, url, audible: false, status: 'complete', page, ...more };
}

/** Lets everything that can happen without time passing happen. */
export async function settled(): Promise<void> {
  for (let i = 0; i < 3; i++) await new Promise((resolve) => setTimeout(resolve, 0));
}
