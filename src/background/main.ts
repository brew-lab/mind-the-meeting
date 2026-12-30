/** Connects the background to Chrome. Decisions are made in background.ts and what it uses. */
import type { Answers, Invitation, ToBackground, ToTab } from '../shared/contract';
import { FILES, KEYS, MEET_MATCH } from '../shared/contract';
import { LONGEST_MS } from '../diagnostics/events';
import { createRecorder } from '../diagnostics/recorder';
import { BADGE_COLORS } from './badge';
import { createBackground, type Ports, type TabInfo } from './background';
import { findHome } from './find-home';
import { createSay, type Fetch } from './home-assistant';
import { CANNOT_TELL, toReading } from './merge';
import { fromPage, mayAsk } from './trust';

const TICK = 'tick';
const CHECK_OVER = 'check-over';
const READER = 'reader';

// Scripts in web pages can read storage.local unless told otherwise, and the key is in there.
void chrome.storage.local
  .setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })
  .catch(() => complain('Could not close storage to pages'));

function store(area: chrome.storage.StorageArea) {
  return {
    get: async (key: string) => (await area.get(key))[key] as unknown,
    set: (key: string, value: unknown) => area.set({ [key]: value }),
  };
}

function toInfo(tab: chrome.tabs.Tab): TabInfo[] {
  if (tab.id === undefined) return [];
  // Nothing runs in a frozen tab, so who asks it something never gets an answer. Browsers spare tabs with a call.
  const asleep = tab.discarded || tab.frozen;
  const status = asleep ? 'unloaded' : tab.status;
  return [
    {
      id: tab.id,
      url: tab.url,
      audible: tab.audible ?? false,
      status: status === 'unloaded' || status === 'loading' ? status : 'complete',
    },
  ];
}

function complain(what: string): void {
  console.warn(`Mind the Meeting: ${what}`);
}

let wakeTimer: ReturnType<typeof setTimeout> | undefined;

const request: Fetch = (url, init) => fetch(url, init);

const ports: Ports = {
  now: Date.now,
  local: store(chrome.storage.local),
  session: store(chrome.storage.session),
  meetTabs: async () => (await chrome.tabs.query({ url: MEET_MATCH })).flatMap(toInfo),
  tab: async (id) => {
    const tab = await chrome.tabs.get(id).catch(() => null);
    return (tab && toInfo(tab)[0]) ?? null;
  },
  ask: (id) => chrome.tabs.sendMessage(id, { type: 'read-now' } satisfies ToTab, { frameId: 0 }),
  askSigns: (id) =>
    chrome.tabs.sendMessage(id, { type: 'read-signs' } satisfies ToTab, { frameId: 0 }),
  async setReader(on) {
    const ids = [READER];
    const [registered] = await chrome.scripting.getRegisteredContentScripts({ ids });
    if (Boolean(registered) === on) return;
    if (on)
      await chrome.scripting.registerContentScripts([
        { id: READER, matches: [MEET_MATCH], js: [FILES.content], runAt: 'document_idle' },
      ]);
    else await chrome.scripting.unregisterContentScripts({ ids });
  },
  dismiss: (id) => chrome.tabs.sendMessage(id, { type: 'stop' } satisfies ToTab, { frameId: 0 }),
  inject: async (id) => {
    await chrome.scripting.executeScript({ target: { tabId: id }, files: [FILES.content] });
  },
  allowed: (pattern) => chrome.permissions.contains({ origins: [pattern] }),
  say: createSay(request),
  async setTick(minutes) {
    const alarm = await chrome.alarms.get(TICK);
    if ((alarm?.periodInMinutes ?? null) === minutes) return;
    if (minutes === null) await chrome.alarms.clear(TICK);
    else await chrome.alarms.create(TICK, { periodInMinutes: minutes, delayInMinutes: minutes });
  },
  wakeIn(ms) {
    clearTimeout(wakeTimer);
    if (ms !== null) wakeTimer = setTimeout(() => run(background.refresh()), ms);
  },
  async show({ text, title }) {
    await chrome.action.setBadgeText({ text });
    await chrome.action.setTitle({ title });
  },
  // Rejects when no page of the extension is open.
  broadcast: (message) => void chrome.runtime.sendMessage(message).catch(() => undefined),
  complain,
};

const recorder = createRecorder();
const background = createBackground(ports, recorder);

function run(work: Promise<unknown>): void {
  work.catch(() => complain('Could not handle an event'));
}

// ---- Events. Listeners must be added at once, or Chrome does not start the worker for them. ------------------------------

// Both also start the worker. What needs doing then is done on every start, below, because enabling the extension raises
// neither.
chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') run(welcome());
});
chrome.runtime.onStartup.addListener(() => undefined);

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === TICK) run(background.tick());
  // Looking at a check that has gone on for too long ends it.
  if (alarm.name === CHECK_OVER) run(recorder.status());
});

chrome.tabs.onUpdated.addListener((_id, change, tab) => {
  const page =
    change.status !== undefined ||
    change.url !== undefined ||
    change.discarded !== undefined ||
    change.frozen !== undefined;
  if (!page && change.audible === undefined) return;
  for (const info of toInfo(tab)) run(background.tabChanged(info, { page }));
});

chrome.tabs.onRemoved.addListener((id) => run(background.tabClosed(id)));
chrome.tabs.onReplaced.addListener((_added, removed) => run(background.tabClosed(removed)));

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && KEYS.settings in changes) run(background.setupChanged());
});

// Access to Meet may be back, with tabs open that could not be read until now.
chrome.permissions.onAdded.addListener(() => run(background.tick()));
chrome.permissions.onRemoved.addListener(() => run(background.setupChanged()));

// ---- Messages ------------------------------------------------------------------------------------------------------------

type Handlers = {
  [T in ToBackground['type']]: (
    message: Extract<ToBackground, { type: T }>,
    sender: chrome.runtime.MessageSender,
  ) => Promise<Answers[T]>;
};

const handlers: Handlers = {
  reading: async ({ reading }, { tab }) => {
    for (const info of tab ? toInfo(tab) : [])
      await background.read(info, toReading(reading) ?? CANNOT_TELL);
    return { ok: true };
  },
  'get-status': () => background.status(),
  'send-test': () => background.test(),
  join: ({ name, choice }) => background.join(name, choice),
  'find-home': ({ typed }) => findHome(typed, request),
  'diag-start': async () => {
    // Someone can close the window and forget the check. A minute more than the limit, or it could look too early.
    await chrome.alarms.create(CHECK_OVER, { delayInMinutes: LONGEST_MS / 60_000 + 1 });
    return recorder.start();
  },
  'diag-step': ({ step }) => background.checkStep(step),
  'diag-stop': () => recorder.stop(),
  'diag-status': () => recorder.status(),
  'diag-report': () => recorder.report(),
  'diag-clear': () => recorder.clear(),
  'diag-events': async ({ events }) => {
    if (Array.isArray(events)) await recorder.add(events);
    return { ok: true };
  },
};

const own = { id: chrome.runtime.id, origin: chrome.runtime.getURL('').replace(/\/$/, '') };

chrome.runtime.onMessage.addListener((message: ToBackground, sender, answer) => {
  const type = message?.type;
  if (!Object.hasOwn(handlers, type) || !mayAsk(type, sender, own)) return false;
  const handle = handlers[type] as (m: ToBackground, s: typeof sender) => Promise<unknown>;
  handle(message, sender).then(answer, () => {
    complain(`Could not answer ${type}`);
    answer(undefined);
  });
  return true;
});

/** Opens the starting page once. An extension from a folder, as in development, is "installed" at every start. */
async function welcome(): Promise<void> {
  if ((await chrome.storage.local.get(KEYS.welcomed))[KEYS.welcomed]) return;
  await chrome.storage.local.set({ [KEYS.welcomed]: true });
  await chrome.runtime.openOptionsPage();
}

// ---- The page behind an invitation ---------------------------------------------------------------------------------------

/** One after the other, so that several clicks do not open several windows. */
let opening: Promise<unknown> = Promise.resolve();

chrome.runtime.onMessageExternal.addListener((message: unknown, sender, answer) => {
  const said = fromPage(message, sender);
  if (!said) return false;
  answer({ app: 'mind_the_meeting' });
  if (said !== 'hello') {
    opening = opening.then(() => openInvitation(said));
    run(opening);
    opening = opening.catch(() => undefined);
  }
  return false;
});

let lastOpened: number | undefined;

/** Asks the user, in the window that is open for it or in the settings, which are in the way otherwise. */
async function openInvitation(invitation: Invitation): Promise<void> {
  await chrome.storage.session.set({ [KEYS.invitation]: invitation });
  const url = chrome.runtime.getURL(FILES.connect);
  const settings = chrome.runtime.getURL(FILES.options);
  const open = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.TAB],
    documentUrls: [url, settings],
  });
  const showing = (page: string) => open.find(({ documentUrl }) => documentUrl === page)?.tabId;
  for (const id of [showing(url), lastOpened, showing(settings)]) {
    const tab = id === undefined ? null : await chrome.tabs.get(id).catch(() => null);
    if (id === undefined || !tab) continue;
    await chrome.tabs.update(id, { url, active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
    return;
  }
  const created = await chrome.windows.create({ url, type: 'popup', width: 480, height: 760 });
  lastOpened = created?.tabs?.[0]?.id;
}

/** The browser forgets them when it closes. */
async function colorBadge(): Promise<void> {
  await chrome.action.setBadgeBackgroundColor({ color: BADGE_COLORS.background });
  await chrome.action.setBadgeTextColor({ color: BADGE_COLORS.text });
}

run(colorBadge());
run(background.started());
