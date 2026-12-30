/**
 * Takes a picture of every page in every state, light and dark, for people to look at. Nothing is compared.
 *
 *   bun run looks          into test-results/looks/en, with one sheet for each page and the single pictures
 *   bun run looks he       the same in the made-up translation, here from right to left
 *
 * The states are put into the pages, not brought about, so this proves nothing about how they come up.
 */
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { BrowserContext, Page } from '@playwright/test';
import type {
  Answers,
  Delivery,
  DiagStatus,
  Invitation,
  MeetingState,
  Settings,
  Status,
  StepResult,
} from '../src/shared/contract';
import { FILES, KEYS } from '../src/shared/contract';
import { STEPS } from '../src/ui/check-steps';
import { build } from '../scripts/build';
import { addPseudoLanguages } from '../scripts/pseudo';
import { copyExtension, DRIVER_PAGE, HOME_NAME, launch, SIZES } from './support/browser';
import { ICON, PretendHomeAssistant } from './support/home-assistant';

interface Look {
  name: string;
  file: keyof typeof SIZES | 'join' | 'join-narrow';
  /** What the background answers, by message. What is left out never answers. */
  answers?: Partial<Answers>;
  settings?: Partial<Settings>;
  invitation?: Invitation;
  /** For the invitation's page: what the browser says that it is, and whether the extension is there. */
  browser?: { userAgent?: string; extension?: boolean; link?: string };
  /** What the user has done since. */
  after?: (page: Page) => Promise<unknown>;
}

// ---- The states ---------------------------------------------------------------------------------------------------

const HOME = `http://${HOME_NAME}:8123`;
const EXPOSED = 'http://home.example.org:8123';
const LONG_ADDRESS = 'https://home-assistant.the-longest-street-in-the-village.example.org:8443';
const LONG_NAME = 'Maximiliane-Charlotte von Hohenfeld-Lang';
const ANNA = { haUrl: HOME, name: 'Anna' };
const LONG = { haUrl: LONG_ADDRESS, name: LONG_NAME };

const NOBODY: MeetingState = { phase: 'none', mic: 'off', camera: 'off', health: 'ok' };
const CALL: MeetingState = { phase: 'in_call', mic: 'off', camera: 'on', health: 'ok' };
const LOBBY: MeetingState = { phase: 'lobby', mic: 'off', camera: 'on', health: 'ok' };
const LOST: MeetingState = { phase: 'unknown', mic: 'unknown', camera: 'unknown', health: 'ok' };

const NOW = Date.now();
const SENT: Delivery = { status: 'delivered', at: NOW - 12_000 };
const failed = (problem: Delivery['problem']): Delivery => ({
  status: 'failed',
  at: NOW - 12_000,
  problem,
});
const status = (state: MeetingState, more: Partial<Status> = {}): Status => ({
  state,
  delivery: SENT,
  enabled: true,
  configured: true,
  trying: false,
  meetAllowed: true,
  ...more,
});

const popup = (name: string, state: Status, settings: Partial<Settings> = ANNA): Look => ({
  name,
  file: FILES.popup,
  answers: { 'get-status': state },
  settings,
});
const alone = { configured: false } as const;
const NOT_CONNECTED = status(NOBODY, alone);

const POPUPS: Look[] = [
  popup('camera on', status(CALL)),
  popup('both on', status({ ...CALL, mic: 'on' })),
  popup('microphone on', status({ ...CALL, mic: 'on', camera: 'off' })),
  popup('one unknown', status({ ...CALL, mic: 'unknown' })),
  popup('no call', status(NOBODY)),
  popup('lobby', status(LOBBY)),
  popup('unknown', status(LOST)),
  popup('unreadable', status({ ...LOST, health: 'degraded' })),
  popup('no access', status(NOBODY, { meetAllowed: false })),
  popup('not connected', NOT_CONNECTED, {}),
  popup('trying', status(CALL, { ...alone, trying: true }), { trying: true }),
  popup('paused', status(CALL, { enabled: false })),
  popup('nothing sent yet', status(NOBODY, { delivery: { status: 'never', at: null } })),
  popup('no answer', status(CALL, { delivery: failed('no-answer') })),
  popup('starting', status(CALL, { delivery: failed('starting') })),
  popup('removed', status(NOBODY, { delivery: failed('removed') })),
  popup('version', status(NOBODY, { delivery: failed('version') })),
  popup('long name', status(CALL), LONG),
  { name: 'not answering', file: FILES.popup },
];

const options = (
  name: string,
  state: Status,
  settings: Partial<Settings>,
  after?: Look['after'],
  test?: Delivery,
): Look => ({
  name,
  file: FILES.options,
  answers: { 'get-status': state, 'send-test': test },
  settings,
  after,
});
const click = (selector: string) => (page: Page) => page.locator(selector).click();

/** With the pictures that load from the home. */
const looked = (name: string, icons: string): Look =>
  options(name, NOT_CONNECTED, {}, async (page) => {
    await page.route(`${HOME}/${icons}?*`, (route) =>
      route.fulfill({ contentType: 'image/png', body: ICON }),
    );
    await click('#me')(page);
    await click('#find')(page);
    await page.locator('#home-result:is(.note, .good), #not-ready:visible').first().waitFor();
  });

const SETTINGS: Look[] = [
  options('start', NOT_CONNECTED, {}),
  options('for me', NOT_CONNECTED, {}, click('#me')),
  looked('nothing there', 'nothing'),
  looked('two steps left', 'static/**'),
  looked('ready', '**'),
  options('for someone', NOT_CONNECTED, {}, async (page) => {
    await click('#someone')(page);
    await click('#copy')(page);
  }),
  options('wrong link', NOT_CONNECTED, {}, async (page) => {
    await click('summary')(page);
    await page.locator('#link').fill(HOME);
    await click('#link-form button')(page);
  }),
  options('trying', status(NOBODY, { ...alone, trying: true }), { trying: true }),
  options('connected', status(NOBODY), ANNA),
  options('two addresses', status(NOBODY), { ...ANNA, outsideUrl: 'https://home.example.org' }),
  options('test works', status(NOBODY), ANNA, click('#test'), SENT),
  options('test failed', status(NOBODY), LONG, click('#test'), failed('no-answer')),
  options('paused', status(NOBODY, { enabled: false }), { ...ANNA, enabled: false }),
  options('disconnected', NOT_CONNECTED, ANNA, click('#disconnect'), SENT),
];

const invitation = { origin: HOME, code: 'ABCDEFGH23' };
const connect = (
  name: string,
  answer: Answers['join'] | undefined,
  { origin = HOME, settings = {}, typed = 'Anna' } = {},
): Look => ({
  name,
  file: FILES.connect,
  answers: { join: answer },
  settings,
  invitation: { ...invitation, origin },
  after: async (page) => {
    await page.locator('#name').fill(typed);
    if (answer) await click('#connect')(page);
  },
});

const CONNECTING: Look[] = [
  connect('encrypted', undefined, { origin: 'https://home.example.org' }),
  connect('at home', undefined),
  connect('exposed', undefined, { origin: EXPOSED }),
  connect('already', undefined, { settings: ANNA }),
  connect('exposed, already', undefined, { origin: EXPOSED, settings: ANNA }),
  connect('long', undefined, { origin: LONG_ADDRESS, settings: LONG, typed: LONG_NAME }),
  connect('no name', { result: 'accepted', name: '' }, { typed: '' }),
  connect('refused', { result: 'no-invitation' }),
  connect('refused, already', { result: 'no-invitation' }, { origin: EXPOSED, settings: ANNA }),
  connect('no answer', { result: 'no-answer' }, { origin: 'https://home.example.org' }),
  connect('taken', { result: 'taken' }),
  connect('done', { result: 'accepted', name: 'Anna' }),
  { name: 'nothing', file: FILES.connect },
];

const step = (index: number, more: Partial<StepResult> = {}): StepResult => ({
  step: STEPS[index]!.step,
  expected: { phase: 'in_call' },
  detected: { phase: 'in_call', mic: 'on', camera: 'on' },
  matched: true,
  signs: [],
  ...more,
});
const wrong = (index: number) =>
  step(index, { matched: false, detected: { phase: 'lobby', mic: 'on', camera: 'on' } });
const diag = (steps: StepResult[], more: Partial<DiagStatus> = {}): DiagStatus => ({
  running: true,
  hooked: true,
  steps,
  eventCount: 0,
  ...more,
});
const check = (
  name: string,
  now: DiagStatus,
  more: Partial<Answers> = {},
  after?: Look['after'],
) => ({
  name,
  file: FILES.check,
  answers: { 'diag-status': now, 'get-status': status(NOBODY), 'diag-report': null, ...more },
  after,
});
const report: Answers['diag-report'] = {
  version: 1,
  extensionVersion: '0.3.0',
  browser: 'Chrome 161',
  startedAt: new Date().toISOString(),
  hooked: true,
  steps: STEPS.map((_, index) => step(index)),
  events: [],
  dropped: 0,
};

const CHECKS: Look[] = [
  check('intro', diag([], { running: false })),
  check(
    'not started',
    diag([], { running: false }),
    { 'get-status': NOT_CONNECTED },
    click('#start'),
  ),
  check('open Meet', diag([])),
  check('no Meet yet', diag([], { hooked: false }), {}, click('#prepared')),
  check('first step', diag([]), {}, click('#prepared')),
  check('third step', diag([step(0), step(1)])),
  check('no match', diag([step(0)]), { 'diag-step': wrong(1) }, click('#done')),
  check(
    'all matched',
    diag(report.steps, { running: false }),
    { 'diag-report': report },
    click('#more summary'),
  ),
  check('some wrong', diag([step(0), wrong(1), step(2), step(5)], { running: false })),
];

const PHONE = 'Mozilla/5.0 (Linux; Android 16) Chrome/161.0.0.0 Mobile Safari/537.36';
const FIREFOX = 'Mozilla/5.0 (X11; Linux x86_64; rv:150.0) Gecko/20100101 Firefox/150.0';
const INVITED: Look[] = (['join', 'join-narrow'] as const).flatMap((file) => [
  { name: 'without the extension', file },
  { name: 'ready', file, browser: { extension: true } },
  {
    name: 'copied and going on',
    file,
    browser: { extension: true },
    after: async (page: Page) => {
      await click('#connect')(page);
      await click('#copy-invitation')(page);
    },
  },
  { name: 'phone', file, browser: { userAgent: PHONE } },
  { name: 'other browser', file, browser: { userAgent: FIREFOX } },
  { name: 'only here', file, browser: { extension: true, link: 'local' } },
  { name: 'half a link', file, browser: { link: 'half' } },
]);

/** The invitation's page is in a tab, or on a phone. */
const ALL_SIZES = {
  ...SIZES,
  join: { width: 600, height: 700 },
  'join-narrow': { width: 320, height: 640 },
};

const LOOKS = [...POPUPS, ...SETTINGS, ...CONNECTING, ...CHECKS, ...INVITED];

// ---- Taking the pictures --------------------------------------------------------------------------------------------

/** Runs in the page before its own script: answers for the background, and keeps the real one from interrupting. */
function answerWith(answers: Partial<Answers>): void {
  chrome.runtime.onMessage.addListener = () => undefined;
  chrome.runtime.sendMessage = ((message: { type: keyof Answers }) =>
    Promise.resolve(answers[message.type])) as typeof chrome.runtime.sendMessage;
}

/** The same for the invitation's page, which has its own way to ask. */
function pretendToBe({ userAgent, extension }: { userAgent?: string; extension?: boolean }): void {
  if (userAgent) Object.defineProperty(navigator, 'userAgent', { value: userAgent });
  const runtime = {
    lastError: null,
    sendMessage: (_id: string, _message: unknown, answer: (value: unknown) => void) =>
      answer(extension ? {} : null),
  };
  Object.assign(window, { chrome: { runtime } });
}

async function open(browser: BrowserContext, home: PretendHomeAssistant, id: string, look: Look) {
  const page = await browser.newPage();
  await page.setViewportSize(ALL_SIZES[look.file]);
  await page.clock.setFixedTime(NOW);
  if (look.file === 'join' || look.file === 'join-narrow') {
    const { link, ...rest } = look.browser ?? {};
    await page.addInitScript(pretendToBe, rest);
    const whole =
      link === 'local' ? home.invitation.replace(home.homeUrl, home.url) : home.invitation;
    await page.goto(link === 'half' ? whole.slice(0, -4) : whole);
  } else {
    await page.goto(`chrome-extension://${id}/${DRIVER_PAGE}`);
    await page.evaluate(
      async ([keys, settings, invited]) => {
        await chrome.storage.local.set({ [keys.settings]: settings });
        await chrome.storage.session.set({ [keys.invitation]: invited });
      },
      [KEYS, look.settings ?? {}, look.invitation ?? null] as const,
    );
    await page.addInitScript(answerWith, look.answers ?? {});
    await page.goto(`chrome-extension://${id}/${look.file}`);
  }
  await page.locator('body').waitFor();
  await look.after?.(page);
  await page.mouse.move(0, 0);
  await page.waitForTimeout(450); // Until nothing moves any more.
  return page;
}

interface Picture {
  look: Look;
  scheme: 'light' | 'dark';
  /** How much is below the window's edge. */
  below: number;
  png: Buffer;
}

async function picture(page: Page, look: Look, scheme: Picture['scheme']): Promise<Picture> {
  await page.emulateMedia({ colorScheme: scheme });
  await page.waitForTimeout(200);
  const below = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  const png =
    look.file === FILES.popup
      ? await page.locator('body').screenshot()
      : await page.screenshot({ fullPage: look.file !== FILES.connect });
  return { look, scheme, below, png };
}

/** All pictures of one page beside each other. */
async function sheet(browser: BrowserContext, pictures: Picture[]): Promise<Buffer> {
  const page = await browser.newPage();
  await page.setViewportSize({ width: 1720, height: 400 });
  const figures = pictures.map(({ look, below, png }) => {
    const more = below > 0 ? `, ${below}px below the edge` : '';
    return `<figure><figcaption>${look.name}${more}</figcaption><img src="data:image/png;base64,${png.toString('base64')}"></figure>`;
  });
  const { scheme } = pictures[0]!;
  await page.setContent(
    `<style>body{margin:24px;display:flex;flex-wrap:wrap;gap:24px;align-items:start;font:14px system-ui;
      background:${scheme === 'dark' ? '#555;color:#fff' : '#bbb'}}figure{margin:0}figcaption{margin-bottom:6px}
      img{display:block}</style>${figures.join('')}`,
  );
  const png = await page.screenshot({ fullPage: true });
  await page.close();
  return png;
}

const language = process.argv[2] ?? 'en';
const target = resolve(import.meta.dir, '../test-results/looks', language);
const folder = await mkdtemp(join(process.env.TMPDIR ?? tmpdir(), 'meeting-looks-'));
const home = await PretendHomeAssistant.start();
try {
  await build();
  const extension = await copyExtension(folder);
  if (language !== 'en') await addPseudoLanguages(extension.path);
  const browser = await launch(folder, extension, language === 'en' ? 'en-US' : language);
  await rm(target, { recursive: true, force: true });
  await mkdir(target, { recursive: true });
  const all: Picture[] = [];
  for (const look of LOOKS) {
    const page = await open(browser, home, extension.id, look);
    for (const scheme of ['light', 'dark'] as const) all.push(await picture(page, look, scheme));
    await page.close();
  }
  const slug = (text: string) => text.toLowerCase().replaceAll(/[ .]+/g, '-');
  for (const { look, scheme, png } of all)
    await Bun.write(
      join(target, 'single', `${slug(`${look.file} ${look.name} ${scheme}`)}.png`),
      png,
    );
  for (const [name, pictures] of Map.groupBy(all, ({ look, scheme }) => `${look.file} ${scheme}`))
    await Bun.write(join(target, `${slug(name)}.png`), await sheet(browser, pictures));
  await browser.close();
  console.log(`${all.length} pictures in ${target}`);
} finally {
  await home.goAway();
  await rm(folder, { recursive: true, force: true });
}
