/** Every page in a made-up translation, which shows what was left in English and what has no room for longer words. */
import type { Page } from '@playwright/test';
import { FILES, type Delivery, type Invitation } from '../../src/shared/contract';
import { INSTALL } from '../../src/ui/install';
import { PSEUDO_LANGUAGES } from '../../scripts/pseudo';
import { DRIVER_PAGE, SIZES } from '../support/browser';
import { Extension } from '../support/extension';
import { expect, test } from '../support/test';

/** The settings are in a tab, and no window with tabs is narrower than 500. */
const ROOM = { ...SIZES, [FILES.options]: { width: 500, height: 640 } };

/** What has to be in sight, however long the words are: the way on. */
const IN_SIGHT: Partial<Record<string, string>> = {
  [FILES.connect]: '#connect, #replace, #close, #leave',
  [FILES.check]: '#start, #prepared, #done, #save',
};

/** Everything that somebody can see or hear on a page now. */
function wordsOn(page: Page): Promise<string> {
  return page.evaluate(() => {
    const parts = [...document.querySelectorAll<HTMLElement>('body *')];
    const said = parts
      .filter((part) => part.checkVisibility({ visibilityProperty: true }))
      .flatMap((part) => [
        ...['aria-label', 'title', 'placeholder', 'alt'].map((name) => part.getAttribute(name)),
        part.matches('[type=text], textarea') && (part as HTMLInputElement).value,
      ]);
    return [document.title, document.body.innerText, ...said].filter(Boolean).join('\n');
  });
}

/** What sticks out of the window, or has more in it than its own box shows. */
function cutOffOn(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('body *')]
      .filter((part) => {
        const { left, right, width } = part.getBoundingClientRect();
        if (!part.checkVisibility({ visibilityProperty: true }) || width === 0) return false;
        const { display, overflowY } = getComputedStyle(part);
        const isBox = display !== 'inline' && part.clientWidth > 0;
        const isLow = overflowY !== 'visible' && part.scrollHeight > part.clientHeight;
        const isNarrow = part.scrollWidth > part.clientWidth;
        return left < 0 || right > innerWidth || (isBox && (isNarrow || isLow));
      })
      .map((part) => part.outerHTML.slice(0, 120)),
  );
}

/** Names and addresses that are not kept apart from the sentence around them, which would turn them round in Hebrew. */
function mixedInOn(page: Page, names: string[]): Promise<string[]> {
  return page.evaluate((names) => {
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const mixed: string[] = [];
    while (texts.nextNode()) {
      const { data, parentElement } = texts.currentNode as Text;
      const isApart = parentElement!.closest('bdi, strong, textarea, script');
      if (!isApart && names.some((name) => data.includes(name))) mixed.push(data);
    }
    return mixed;
  }, names);
}

/** Icons that can be seen, but have nothing drawn in them. */
function emptyIconsOn(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('use')]
      .filter((use) => use.checkVisibility({ visibilityProperty: true }) && !use.getBBox().width)
      .map((use) => use.getAttribute('href') ?? 'none'),
  );
}

/** What there is no room for: a popup that has to be scrolled, or a window that hides the way on. */
async function outOfSightOn(page: Page, file: string): Promise<string[]> {
  const { height } = page.viewportSize()!;
  if (file === FILES.popup) {
    const needed = await page.evaluate(() => document.documentElement.scrollHeight);
    return needed > height ? [`a popup ${needed}px high`] : [];
  }
  const hidden = [];
  for (const button of await page.locator(IN_SIGHT[file] ?? 'none').all()) {
    const box = await button.boundingBox();
    if (box && (box.y < 0 || box.y + box.height > height)) hidden.push(await button.innerText());
  }
  return hidden;
}

for (const language of PSEUDO_LANGUAGES)
  test(`nothing is left in English, and everything fits, in "${language}"`, async ({
    home,
  }, info) => {
    const extension = await Extension.start(info.outputPath('browser'), language);
    const exposed = 'http://home.example.com:8123';
    const usual = 'http://homeassistant.local:8123';
    const nobody = 'http://127.0.0.1:1';
    const names = [home.homeUrl, home.url, exposed, usual, nobody, INSTALL, 'Anna'];
    const driver = await extension.openPage(DRIVER_PAGE);
    const keep = (kept: { invitation?: Invitation; delivery?: Delivery }) =>
      driver.evaluate((items) => chrome.storage.session.set(items), kept);
    const open = async (file: keyof typeof ROOM) => {
      const page = await extension.openPage(file);
      await page.setViewportSize(ROOM[file]);
      return page;
    };
    const expectNoEnglish = (text: string) => {
      const left = names.reduce((all, name) => all.replaceAll(name, ''), text);
      expect(left.match(/[a-z]{2,}/gi) ?? []).toEqual([]);
    };
    let shots = 0;
    const inspect = async (page: Page, visible: string) => {
      await expect(page.locator(visible)).toBeVisible();
      await expect(page.locator(visible)).not.toBeEmpty();
      const path = info.outputPath(`${String(++shots).padStart(2, '0')}.png`);
      await page.screenshot({ path, fullPage: true });
      const dir = language === 'he' ? 'rtl' : 'ltr';
      await expect(page.locator('html')).toHaveAttribute('dir', dir);
      await expect(page.locator('html')).toHaveAttribute('lang', language);
      expectNoEnglish(await wordsOn(page));
      expect(await mixedInOn(page, names)).toEqual([]);
      // Again, because a leaf may still be sliding, and a symbol be loading.
      await expect.poll(() => cutOffOn(page)).toEqual([]);
      await expect.poll(() => emptyIconsOn(page)).toEqual([]);
      // The connect window scrolls to what went wrong by itself. Everywhere else, the way on is there at once.
      if (!(await page.locator('#result.note').isVisible()))
        await page.evaluate(() => scrollTo(0, 0));
      expect(await outOfSightOn(page, new URL(page.url()).pathname.slice(1))).toEqual([]);
    };
    const inspectButton = async () =>
      expectNoEnglish(await driver.evaluate(() => chrome.action.getTitle({})));

    // Not connected.
    const popup = await open(FILES.popup);
    await inspect(popup, '#setup');
    const options = await open(FILES.options);
    await options.locator('#me').click();
    await inspect(options, '#for-me');
    for (const [address, kind, visible] of [
      [nobody, 'absent', '#home-result'],
      [home.homeUrl, 'absent', '#not-ready'],
      [home.homeUrl, 'fine', '#ready'],
    ] as const) {
      home.mood = { kind };
      await options.locator('#home').fill(address);
      await options.locator('#find').click();
      await inspect(options, visible);
    }
    await options.locator('#someone').click();
    await options.locator('#copy').click();
    await options.locator('summary').click();
    await options.locator('#link').fill('1');
    await options.locator('#link-form button').click();
    await options.locator('#try').click();
    await expect(options.locator('#link-result')).not.toBeEmpty();
    await inspect(options, '#try-how');

    // Trying it.
    let meet = await extension.openMeet();
    await inspect(popup, '#detail');
    await inspectButton();
    await meet.click('join');
    await expect(popup.locator('#camera')).toHaveAttribute('data-live');
    await inspect(popup, '#trying');
    await inspectButton();

    // The guided check, with a step that does not match, and with connections that say how they are.
    const check = await open(FILES.check);
    await inspect(check, '#intro');
    await check.locator('#start').click();
    await check.locator('#prepared').click();
    await inspect(check, '#not-loaded');
    await meet.page.close();
    meet = await extension.openMeet({ plumbing: { media: true } });
    await meet.click('join');
    await meet.settled();
    const recorded = async () => (await extension.ask({ type: 'diag-report' }))?.events ?? [];
    await expect
      .poll(async () => (await recorded()).map(({ detail }) => detail?.state))
      .toContain('connected');
    await check.locator('#prepared').click();
    await check.locator('#done').click();
    await inspect(check, '#continue');
    await check.locator('#continue').click();
    await meet.click('camera');
    await check.locator('#done').click();
    await check.locator('#continue').click();
    await meet.click('mic');
    await check.locator('#done').click();
    await inspect(check, '#step-before');
    await check.locator('#stop').click();
    await check.locator('summary').click();
    await inspect(check, '#signs');

    // Connecting.
    home.browsers.set('b'.repeat(64), 'Anna');
    const connect = await open(FILES.connect);
    await inspect(connect, '#nothing');
    await extension.configure({ haUrl: home.url, name: 'Anna' });
    await keep({ invitation: { origin: exposed, code: home.code } });
    await connect.reload();
    await inspect(connect, '#exposed');
    await extension.configure({ haUrl: '', name: '', trying: false });
    await keep({ invitation: { origin: home.homeUrl, code: 'ZZZZZZZZZZ' } });
    await connect.reload();
    await inspect(connect, '#plain');
    await connect.locator('#connect').click();
    await inspect(connect, '#result');
    await connect.locator('#name').fill('Anna');
    await connect.locator('#connect').click();
    await inspect(connect, '#result');
    await keep({ invitation: { origin: home.homeUrl, code: home.code } });
    await connect.locator('#connect').click();
    await inspect(connect, '#taken');
    await connect.locator('#replace').click();
    await inspect(connect, '#done');

    // Connected, with everything that can go wrong.
    await inspect(options, '#check');
    await popup.reload();
    await inspect(popup, '#connection');
    home.mood = { kind: 'absent' };
    await options.locator('#test').click();
    await expect(popup.locator('#delivery')).toHaveClass('note');
    await inspect(popup, '#delivery');
    await inspect(options, '#test-result');
    for (const ago of [42_000, 7 * 60_000, 3 * 3_600_000, 80 * 3_600_000]) {
      await keep({ delivery: { status: 'delivered', at: Date.now() - ago } });
      await popup.reload();
      await inspect(popup, '#delivery');
    }
    await extension.configure({ enabled: false });
    await popup.reload();
    await inspect(popup, '#delivery');
    await inspect(options, '#paused');
    await inspectButton();
    await extension.letIntoMeet(false);
    await meet.page.close();
    await popup.reload();
    await inspect(popup, '#allow');
    await inspectButton();
    await options.locator('#disconnect').click();
    await inspect(options, '#disconnected');
    await inspectButton();
    await extension.close();
  });

test('without a translation it is in English, also from left to right', async ({}, info) => {
  const extension = await Extension.start(info.outputPath('browser'), 'ar');
  const popup = await extension.openPage(FILES.popup);
  await expect(popup.getByRole('heading', { name: 'Not connected yet' })).toBeVisible();
  await expect(popup.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(popup.locator('html')).toHaveAttribute('lang', 'en');
  await extension.close();
});
