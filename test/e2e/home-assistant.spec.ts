/** What arrives at Home Assistant, whatever state it is in, and the languages of the page behind its invitation. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { BrowserContext } from '@playwright/test';
import { newKeyPair } from '../../src/background/sealed';
import type { HaPayload } from '../../src/shared/contract';
import { launch } from '../support/browser';
import {
  hears,
  hearsNothingNew,
  inCall,
  lobby,
  NOTHING,
  pause,
  story,
  toldIn,
} from '../support/expected';
import { PretendHomeAssistant } from '../support/home-assistant';
import type { Meet } from '../support/meet';
import { KEY } from '../support/extension';
import { expect, test } from '../support/test';

const IN_CALL = { screen: 'in-call' } as const;

/** Payloads must arrive in the order they were made, each with what was on the page when it was sent. */
async function expectFreshAndInOrder(home: PretendHomeAssistant, meet: Meet): Promise<void> {
  const sent = home.payloads.map((payload) => Date.parse(payload.sent_at));
  expect(sent).toEqual([...sent].sort((a, b) => a - b));
  const history = await meet.history();
  for (const payload of home.payloads.filter(({ in_call }) => in_call)) {
    const at = Date.parse(payload.sent_at);
    // Reading the page takes a moment, so what was on it up to a second earlier is fine too.
    const recent = history.filter((entry, index) => {
      const until = history[index + 1]?.at ?? Infinity;
      return entry.at <= at && until >= at - 1000;
    });
    expect(recent.map(({ mic }) => mic)).toContain(payload.mic);
  }
}

test('sends exactly what the contract says, and nothing that identifies you', async ({
  extension,
  home,
}) => {
  await extension.openMeet();
  await hears(home, lobby(true, true));
  const [question, arrival] = home.arrivals;
  for (const each of [question, arrival]) {
    expect(each?.method).toBe('POST');
    expect(each?.path).toBe('/api/mind_the_meeting/report');
    expect(each?.headers.cookie).toBeUndefined();
    expect(each?.headers.referer).toBeUndefined();
  }
  expect(JSON.parse(question?.text ?? '')).toEqual({ version: 1 });
  expect(JSON.parse(arrival?.text ?? '')).toEqual({
    version: 1,
    key: KEY.open,
    box: expect.any(String),
  });
  const { sent_at, ...rest } = arrival?.payload ?? ({} as HaPayload);
  expect(rest).toEqual({ reason: 'change', ...lobby(true, true) });
  expect(sent_at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/);
  expect(Math.abs(Date.parse(sent_at) - (arrival?.at ?? 0))).toBeLessThan(2000);
  // It arrived there a moment before the extension hears so.
  await expect.poll(async () => (await extension.status()).delivery.status).toBe('delivered');
});

test('repeats the same state at every heartbeat until the call is over', async ({
  extension,
  home,
}) => {
  const meet = await extension.openMeet({ look: IN_CALL });
  await hears(home, inCall(true, true));
  for (const count of [2, 3, 4]) {
    expect(await extension.tick()).toBe(1);
    await expect.poll(() => home.payloads.length).toBe(count);
  }
  expect(home.payloads.map(({ reason }) => reason)).toEqual([
    'change',
    'heartbeat',
    'heartbeat',
    'heartbeat',
  ]);
  expect(home.payloads.map(toldIn)).toEqual(Array(4).fill(inCall(true, true)));

  await meet.click('leave');
  await hears(home, NOTHING);
  await expect.poll(() => extension.tick()).toBe(0);
  const { length } = home.arrivals;
  await pause(1500);
  expect(home.arrivals.length).toBe(length);
});

test('a slow Home Assistant gets the newest state, never an old one or one out of order', async ({
  extension,
  home,
}) => {
  const meet = await extension.openMeet({ look: IN_CALL });
  await hears(home, inCall(true, true));
  home.mood = { kind: 'slow', ms: 1500 };
  // An odd number of clicks, so it ends muted.
  for (let click = 0; click < 9; click++) {
    await meet.click('mic');
    await pause(250);
  }
  await hears(home, inCall(false, true));
  await hearsNothingNew(home, 4000);
  await expectFreshAndInOrder(home, meet);
});

test('a Home Assistant that never answers is given up on, and told later', async ({
  extension,
  home,
}) => {
  home.mood = { kind: 'slow', ms: Infinity };
  const meet = await extension.openMeet({ look: IN_CALL });
  const delivery = async () => (await extension.status()).delivery;
  await expect.poll(delivery, { timeout: 12_000 }).toMatchObject({
    status: 'failed',
    problem: 'no-answer',
  });
  const [first] = home.arrivals;
  expect(first?.answered).toBe(false);

  await meet.click('mic');
  home.mood = { kind: 'fine' };
  await extension.tick();
  await hears(home, inCall(false, true));
  await expect.poll(async () => (await delivery()).status).toBe('delivered');
  await expectFreshAndInOrder(home, meet);
});

test('catches up when Home Assistant comes back during a call', async ({ extension, home }) => {
  const meet = await extension.openMeet({ look: IN_CALL });
  await hears(home, inCall(true, true));
  await home.goAway();
  await meet.click('mic');
  await expect
    .poll(async () => (await extension.status()).delivery)
    .toMatchObject({ status: 'failed', problem: 'no-answer' });
  await meet.click('camera');
  await home.comeBack();
  await extension.tick();
  await hears(home, inCall(false, false));
  await expectFreshAndInOrder(home, meet);
});

test('keeps trying to say that the call is over', async ({ extension, home }) => {
  const meet = await extension.openMeet({ look: IN_CALL });
  await hears(home, inCall(true, true));
  await home.goAway();
  await meet.click('leave');
  await expect.poll(async () => (await extension.status()).state.phase).toBe('none');
  await expect.poll(async () => (await extension.status()).delivery.status).toBe('failed');
  await meet.page.close();

  // It is still down at the first try, and the worker does not live to see the second.
  expect(await extension.tick()).toBe(1);
  await pause(500);
  await extension.stopWorker();
  await home.comeBack();
  expect(await extension.tick()).toBe(1);
  await hears(home, NOTHING);

  await expect.poll(() => extension.tick()).toBe(0);
  const { length } = home.arrivals;
  await pause(1000);
  expect(home.arrivals.length).toBe(length);
});

for (const [mood, problem] of [
  [{ kind: 'refuse' }, 'no-answer'],
  [{ kind: 'error', status: 502 }, 'no-answer'],
  [{ kind: 'redirect' }, 'no-answer'],
  [{ kind: 'absent' }, 'no-answer'],
  [{ kind: 'says', result: 'starting', status: 503 }, 'starting'],
  [{ kind: 'says', result: 'removed', status: 410 }, 'removed'],
  [{ kind: 'says', result: 'not-understood', status: 400 }, 'version'],
] as const)
  test(`a problem is named and then forgotten: ${mood.kind}, ${problem}`, async ({
    extension,
    home,
  }) => {
    home.mood = mood;
    await extension.openMeet({ look: IN_CALL });
    await expect
      .poll(async () => (await extension.status()).delivery)
      .toMatchObject({ status: 'failed', problem });
    // A redirect could lead anywhere, so what is on must not follow it.
    expect(home.arrivals.map(({ path }) => path)).not.toContain('/elsewhere');
    home.mood = { kind: 'fine' };
    await extension.tick();
    await expect.poll(async () => (await extension.status()).delivery.status).toBe('delivered');
    await hears(home, inCall(true, true));
  });

test("somebody else's device at the same address hears only the question who is there", async ({
  extension,
  home,
}) => {
  // It even has Mind the Meeting, as another home can that this laptop visits.
  const other = await PretendHomeAssistant.start(await newKeyPair());
  await extension.configure({ haUrl: other.url, outsideUrl: home.url });
  const meet = await extension.openMeet({ look: IN_CALL });
  await hears(home, inCall(true, true));
  await meet.click('camera');
  await hears(home, inCall(true, false));
  // Nor when it is the only one that can be reached.
  await home.goAway();
  await meet.click('mic');
  await expect.poll(async () => (await extension.status()).delivery.status).toBe('failed');
  await extension.tick();
  await expect.poll(() => other.arrivals.length).toBeGreaterThan(1);
  expect(new Set(other.arrivals.map(({ text }) => text))).toEqual(new Set(['{"version":1}']));
  expect(other.payloads).toEqual([]);
  await other.goAway();
});

test('before it is connected, it neither reads Meet nor tells anyone', async ({
  extension,
  home,
}) => {
  await extension.configure({ haUrl: '' });
  const meet = await extension.openMeet({ look: IN_CALL });
  await meet.click('mic');
  await pause(1000);
  expect(await extension.status()).toMatchObject({ configured: false, state: { phase: 'none' } });
  expect(await extension.everythingKept()).not.toContain('in_call');
  expect(home.arrivals).toEqual([]);

  // The tab is already open, and need not be reloaded.
  await extension.configure({ haUrl: home.url });
  await hears(home, inCall(false, true));
  expect(home.payloads.length).toBe(1);

  await extension.configure({ haUrl: '' });
  await hears(home, NOTHING);
  await meet.click('mic');
  await pause(1000);
  expect((await extension.status()).state.phase).toBe('none');
  expect(home.payloads.length).toBe(2);
});

test('pausing during a call stops everything, and resuming tells the newest state', async ({
  extension,
  home,
}) => {
  const meet = await extension.openMeet({ look: IN_CALL });
  await hears(home, inCall(true, true));
  await extension.configure({ enabled: false });
  // One last message, so that a light does not stay on. After that, nothing.
  await hears(home, NOTHING);
  expect(home.payloads.length).toBe(2);
  const { length } = home.arrivals;

  await meet.click('mic');
  await extension.tick();
  await pause(1500);
  expect(home.arrivals.length).toBe(length);
  expect(await extension.status()).toMatchObject({ enabled: false, state: { phase: 'in_call' } });

  await extension.configure({ enabled: true });
  await hears(home, inCall(false, true));
});

test.describe('the service worker is stopped during a call', () => {
  test('and the next change, heartbeat and end still arrive', async ({ extension, home }) => {
    const meet = await extension.openMeet({ look: IN_CALL });
    await hears(home, inCall(true, true));

    await extension.stopWorker();
    await meet.click('mic');
    await hears(home, inCall(false, true));

    await extension.stopWorker();
    const { length } = home.payloads;
    expect(await extension.tick()).toBe(1);
    await expect.poll(() => home.payloads.length).toBeGreaterThan(length);
    expect(home.payloads.slice(length).map(toldIn)).toEqual([inCall(false, true)]);

    await extension.stopWorker();
    await meet.page.close();
    await hears(home, NOTHING);
  });

  test('and forgets neither tab', async ({ extension, home }) => {
    const first = await extension.openMeet({ look: IN_CALL });
    await extension.openMeet({ look: { ...IN_CALL, mic: { on: false, trouble: 'none' } } });
    await hears(home, inCall(true, true));
    await extension.stopWorker();
    await first.page.close();
    await hears(home, inCall(false, true));
  });
});

test('an update of the extension during a call goes unnoticed', async ({ extension, home }) => {
  const meet = await extension.openMeet({ look: IN_CALL });
  await hears(home, inCall(true, true));
  await extension.reload();
  // The script of the old version is still in the page, with nobody to talk to. It must not complain there.
  await meet.click('mic');
  await hears(home, inCall(false, true));
  await meet.click('mic');
  await hears(home, inCall(true, true));
  await pause(2500);
  expect(meet.console).toEqual([]);
  expect(await meet.intrusions()).toEqual([]);
});

test('an update while the page is too busy to answer does not end the call', async ({
  extension,
  home,
}) => {
  const meet = await extension.openMeet({ look: IN_CALL });
  await hears(home, inCall(true, true));
  await meet.page.evaluate(() => {
    setTimeout(() => {
      for (const end = Date.now() + 7000; Date.now() < end;);
    }, 100);
  });
  await pause(200);
  await extension.reload();
  await expect.poll(() => home.last?.phase, { timeout: 15_000 }).toBe('unknown');
  // Free again. The next heartbeat finds it, and puts the new script in.
  await meet.click('mic');
  await extension.tick();
  await hears(home, inCall(false, true));
  expect(story(home).map(({ phase }) => phase)).toEqual(['in_call', 'unknown', 'in_call']);
});

test('a browser that ended during a call says so when it starts again', async ({
  extension,
  home,
}) => {
  await extension.openMeet({ look: IN_CALL });
  await hears(home, inCall(true, true));
  await extension.restart();
  await hears(home, NOTHING);
});

test.describe('the page behind the invitation', () => {
  type Texts = Record<string, string>;
  const file = (path: string) =>
    readFileSync(
      new URL(`../../custom_components/mind_the_meeting/${path}`, import.meta.url),
      'utf8',
    );
  const ENGLISH = JSON.parse(file('invitation_texts/en.json')) as Texts;

  /** Every text of the page, marked, so that one that is not translated stands out. */
  const pretend = (language: string): Texts =>
    Object.fromEntries(
      Object.entries(ENGLISH).map(([key, text]) => [key, `[${language} ${text}]`]),
    );

  /** Opens it with these languages and the policy, as views.py sends it. The tests of the integration check that it does. */
  async function open(
    context: BrowserContext,
    link: string,
    languages: Record<string, Texts>,
    wanted: string[],
  ) {
    const block = JSON.stringify(languages).replaceAll('<', '\\u003c');
    const body = file('join.html').replace(/(?<=json">)\s*{}\s*(?=<)/, () => block);
    const seal = (tag: string) => {
      const inside = new RegExp(`<${tag}>([^]*?)</${tag}>`).exec(body)?.[1] ?? '';
      return `'sha256-${createHash('sha256').update(inside).digest('base64')}'`;
    };
    const policy =
      "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; img-src data:; " +
      `script-src ${seal('script')}; style-src ${seal('style')}`;
    const page = await context.newPage();
    const complaints: string[] = [];
    page.on('console', (message) => complaints.push(message.text()));
    page.on('pageerror', (error) => complaints.push(error.message));
    await page.addInitScript(
      (value) => Object.defineProperty(navigator, 'languages', { value }),
      wanted,
    );
    await page.route('**/api/mind_the_meeting/join', (route) =>
      route.fulfill({
        body,
        contentType: 'text/html',
        headers: { 'content-security-policy': policy },
      }),
    );
    await page.goto(link);
    return { page, complaints };
  }

  test('speaks the first language of the person that it knows', async ({ home }, info) => {
    const context = await launch(info.outputPath('languages'), null);
    const languages = Object.fromEntries(
      ['en', 'de', 'pt', 'pt-BR', 'ar', 'nb', 'zh-Hans', 'zh-Hant'].map((language) => [
        language,
        pretend(language),
      ]),
    );
    for (const [wanted, language, direction] of [
      [['en-GB', 'de'], 'en', 'ltr'],
      [['pt-BR', 'en'], 'pt-BR', 'ltr'],
      [['pt-PT', 'en'], 'pt', 'ltr'],
      [['ja', 'de-AT', 'en'], 'de', 'ltr'],
      [['ja'], 'en', 'ltr'],
      [['ar-EG'], 'ar', 'rtl'],
      // Named after a script by Home Assistant, and after a country by browsers.
      [['zh-CN', 'zh'], 'zh-Hans', 'ltr'],
      [['zh-TW', 'zh', 'en-US', 'en'], 'zh-Hant', 'ltr'],
      [['zh-Hant-HK', 'en'], 'zh-Hant', 'ltr'],
      [['no', 'en'], 'nb', 'ltr'],
    ] as const) {
      const { page, complaints } = await open(context, home.invitation, languages, [...wanted]);
      const title = `[${language} ${ENGLISH.title}]`;
      await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('lang', language);
      await expect(page.locator('html')).toHaveAttribute('dir', direction);
      expect(complaints).toEqual([]);
      await page.close();
    }
    // Without any file at all, which is also how a file is tried that cannot be read.
    const { page } = await open(context, home.invitation, {}, ['de']);
    await expect(page.getByRole('heading', { name: ENGLISH.title, exact: true })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await context.close();
  });

  test('has no words of its own, and the message is in its language', async ({ home }, info) => {
    const context = await launch(info.outputPath('words'), null);
    const { page } = await open(context, home.invitation, { de: pretend('de') }, ['de']);
    await page.getByRole('button', { name: ENGLISH.copy_invitation }).click();
    await expect(page.getByRole('status').getByText(ENGLISH.copied!)).toBeVisible();
    const message = [ENGLISH.message_at_home, ENGLISH.message_about].map((text) => `[de ${text}]`);
    await expect(page.getByLabel('[de Invitation]')).toHaveValue(
      message.join(`\n\n${home.invitation}\n\n`),
    );
    const words = await page.evaluate(() => {
      // Hidden parts too: they are shown to other people.
      const all = document.createTreeWalker(document.querySelector('main')!, NodeFilter.SHOW_TEXT);
      const found: string[] = [];
      while (all.nextNode())
        if (!all.currentNode.parentElement?.closest('noscript, textarea'))
          found.push(all.currentNode.textContent!.trim());
      for (const each of document.querySelectorAll('[aria-label]')) found.push(each.ariaLabel!);
      return found.filter(Boolean);
    });
    expect(words.length).toBeGreaterThan(20);
    expect(words.filter((text) => !/^\[de [^]*\]$/.test(text))).toEqual([]);
    await context.close();
  });

  test('shows a text as text, and English where one is missing', async ({ home }, info) => {
    const context = await launch(info.outputPath('text'), null);
    const title = '</script><img src=x onerror=alert(1)><b>Titel</b>';
    const { page, complaints } = await open(context, home.invitation, { de: { title } }, ['de']);
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await expect(page.getByText(ENGLISH.others!)).toBeVisible();
    expect(await page.locator('h1 *, img').count()).toBe(0);
    expect(complaints).toEqual([]);
    await context.close();
  });

  test('has room for long words on a narrow screen', async ({ home }, info) => {
    const context = await launch(info.outputPath('narrow'), null);
    const long = 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerk';
    const de: Texts = Object.fromEntries(
      Object.keys(ENGLISH).map((key) => [key, `${long} ${long}`]),
    );
    // By this address the note with a long address of its own shows, too.
    const link = home.invitation.replace(home.homeUrl, home.url);
    for (const languages of [{ en: ENGLISH }, { de }] as Record<string, Texts>[]) {
      const { page } = await open(context, link, languages, ['de']);
      await page.setViewportSize({ width: 320, height: 800 });
      await expect(page.locator('#only-here')).toBeVisible();
      await expect(page.locator('#store')).toBeVisible();
      const tooWide = await page.evaluate(() =>
        // The margin of the page and that of the card, 16px each.
        [...document.querySelectorAll('section *')]
          .filter((each) => each.getBoundingClientRect().right > innerWidth - 32)
          .map((each) => each.id || each.tagName),
      );
      expect(tooWide).toEqual([]);
      await page.close();
    }
    await context.close();
  });
});
