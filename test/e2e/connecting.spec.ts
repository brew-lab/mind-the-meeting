/** From installing the extension to the first message, through the real page of the integration. */
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from '@playwright/test';
import { FILES } from '../../src/shared/contract';
import { EXTENSION_ID, FOREIGN_NAME, launch } from '../support/browser';
import { hears, inCall, NOTHING, pause } from '../support/expected';
import type { PretendHomeAssistant } from '../support/home-assistant';
import { KEY, type Extension } from '../support/extension';
import { expect, test } from '../support/test';

test.beforeEach(({ extension }) => extension.configure({ haUrl: '', name: '', key: null }));

/** Opens the link and presses the button, and returns the page and the window that asks. */
async function follow(extension: Extension, link: string): Promise<{ page: Page; asking: Page }> {
  const page = await extension.newPage();
  await page.goto(link);
  await page.getByRole('button', { name: 'Connect this computer' }).click();
  await expect.poll(() => extension.pagesOf(FILES.connect).length).toBe(1);
  const asking = extension.pagesOf(FILES.connect)[0]!;
  await expect(asking.getByRole('heading', { name: 'Connect to Home Assistant?' })).toBeVisible();
  return { page, asking };
}

async function connectAs(asking: Page, name: string): Promise<void> {
  await asking.getByLabel('Name for this computer').fill(name);
  await asking.getByRole('button', { name: 'Connect', exact: true }).click();
}

test('the starting page opens by itself, and knows a way for everybody', async ({ extension }) => {
  expect(extension.welcomes).toBe(1);
  const start = await extension.openPage(FILES.options);
  await expect(start.getByText('Who looks after it in yours?')).toBeVisible();
  await expect(start.getByRole('button', { name: 'Open the guided check' })).toBeHidden();

  await start.getByRole('button', { name: 'I do' }).click();
  // Selected, so that typing takes its place.
  await expect(start.getByLabel('Address of your Home Assistant')).toBeFocused();
  await start.getByRole('button', { name: 'Someone else' }).click();
  await expect(start.getByLabel('Address of your Home Assistant')).toBeHidden();
  await expect(start.getByLabel('Send them this message.')).toHaveValue(
    /redirect\/hacs_repository[^]*send me that/,
  );
  await start.getByRole('button', { name: 'Copy the message' }).click();
  await expect(start.getByText(/^Copied|didn't allow copying/)).toBeVisible();

  const popup = await extension.openPage(FILES.popup);
  await expect(popup.getByRole('heading', { name: 'Not connected yet' })).toBeVisible();
  await expect(popup.getByText('Microphone')).toBeHidden();

  // Once is enough, and not again at every start of the browser.
  await extension.restart();
  await pause(1500);
  expect(extension.pagesOf(FILES.options)).toEqual([]);
});

test('a corrected address is looked for at once, also while the old one still is', async ({
  extension,
  home,
}) => {
  const silent = createServer(() => {});
  await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve));
  try {
    const start = await extension.openPage(FILES.options);
    await start.getByRole('button', { name: 'I do' }).click();
    const address = start.getByLabel('Address of your Home Assistant');
    const goOn = start.getByRole('button', { name: 'Continue' });
    await address.fill(`http://127.0.0.1:${(silent.address() as AddressInfo).port}`);
    await goOn.click();
    await expect(goOn).toHaveAttribute('aria-busy', 'true');

    await address.fill(home.homeUrl);
    await goOn.click();
    const found = start.getByText(`Home Assistant is at ${home.homeUrl}`);
    // Sooner than the old search gives up.
    await expect(found).toBeVisible({ timeout: 3000 });
    // And its answer, which comes later, changes nothing.
    await pause(5000);
    await expect(found).toBeVisible();
  } finally {
    silent.closeAllConnections();
    silent.close();
  }
});

test('the starting page finds Home Assistant, and shows only what is left to do', async ({
  extension,
  home,
}) => {
  const errors = await extension.watchErrors();
  home.mood = { kind: 'absent' };
  const start = await extension.openPage(FILES.options);
  await start.getByRole('button', { name: 'I do' }).click();
  const address = start.getByLabel('Address of your Home Assistant');
  const goOn = start.getByRole('button', { name: 'Continue' });
  const install = start.getByRole('link', { name: 'Install in Home Assistant' });
  const add = start.getByRole('link', { name: 'Add to Home Assistant' });
  const open = start.getByRole('link', { name: 'Open Home Assistant' });

  await address.fill('http://127.0.0.1:1');
  await goOn.click();
  await expect(start.getByText("Home Assistant isn't at this address.")).toBeVisible();
  await expect(install).toBeHidden();

  await address.fill(`${home.homeUrl.replace('http://', '')}/lovelace/0`);
  await expect(start.getByText("isn't at this address")).toBeHidden();
  await address.press('Enter');
  await expect(start.getByText(`Home Assistant is at ${home.homeUrl}.`)).toBeVisible();
  await expect(goOn).toBeHidden();
  await expect(start.getByText('free GitHub account')).toBeVisible();
  // Straight there, without a website in between that asks for the address again.
  await expect(install).toHaveAttribute(
    'href',
    `${home.homeUrl}/_my_redirect/hacs_repository?owner=brew-lab&repository=mind-the-meeting&category=integration`,
  );
  await expect(add).toHaveAttribute(
    'href',
    `${home.homeUrl}/_my_redirect/config_flow_start?domain=mind_the_meeting`,
  );

  // Installed and added in the meantime, in another tab.
  home.mood = { kind: 'fine' };
  await start.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(open).toHaveAttribute(
    'href',
    `${home.homeUrl}/_my_redirect/integration?domain=mind_the_meeting`,
  );
  await expect(install).toBeHidden();

  // Another address starts over. The invitation works here too.
  await address.fill('http://');
  await expect(open).toBeHidden();
  await address.fill(home.invitation);
  await goOn.click();
  // So far it has only looked who is there, and the browser has nothing to complain about.
  expect(home.arrivals).toEqual([]);
  expect(await errors()).toEqual([]);
  await connectAs(start, 'Anna');
  await expect(start.getByRole('heading', { name: 'Connected as Anna' })).toBeVisible();
});

test('the page works in the tab that Home Assistant opens by itself', async ({
  extension,
  home,
}) => {
  const page = await extension.newPage();
  await page.goto(`${home.homeUrl}/static/icons/favicon-192x192.png`);
  const opened = page.waitForEvent('popup');
  await page.evaluate((link) => void window.open(link), home.invitation);
  const join = await opened;
  await expect(join.getByRole('button', { name: 'Connect this computer' })).toBeVisible();
  expect(join.url()).toBe(home.invitation);
});

test('a click, a name and a click, and a call that is going on shows', async ({
  extension,
  home,
}) => {
  await extension.openMeet({ look: { screen: 'in-call' } });
  const { page, asking } = await follow(extension, home.invitation);
  await expect(page.getByText('Continue in the Mind the Meeting window')).toBeVisible();
  // Everything that has to be known before saying yes.
  await expect(asking.getByText(home.homeUrl, { exact: true })).toBeVisible();
  await expect(asking.getByText('Only connect if this is your Home Assistant')).toBeVisible();
  await expect(asking.getByText('Everyone who can sign in there can see it')).toBeVisible();
  await expect(asking.getByText("guess that you're in a call")).toBeVisible();
  await expect(asking.getByText("You're already connected to")).toBeHidden();

  await asking.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(asking.getByText('Type a name')).toBeVisible();
  await pause(500);
  expect(home.arrivals).toEqual([]);

  await asking.getByLabel('Name for this computer').fill('Anna');
  await expect(asking.getByText('"Anna Google Meet"')).toBeVisible();
  await asking.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(asking.getByRole('heading', { name: 'Connected as Anna' })).toBeVisible();
  await hears(home, inCall(true, true));
  expect([...home.browsers.values()]).toEqual(['Anna']);
  // Whoever listens learns neither the name nor the code. Without the quote, four letters can be in a box by chance.
  for (const { text } of home.arrivals) expect(text).not.toMatch(new RegExp(`"Anna|${home.code}`));

  const popup = await extension.openPage(FILES.popup);
  await expect(popup.getByText(`Sends to ${home.homeUrl} as Anna.`)).toBeVisible();
  const closed = asking.waitForEvent('close');
  await asking.getByRole('button', { name: 'Close' }).click();
  await closed;
});

test('a taken name can be replaced, kept twice or changed', async ({ extension, home }) => {
  home.browsers.set('b'.repeat(64), 'Anna').set('c'.repeat(64), 'Ben');
  const { asking } = await follow(extension, home.invitation);
  await connectAs(asking, 'Anna');
  await expect(asking.getByRole('heading', { name: 'The name Anna is taken' })).toBeVisible();
  expect((await extension.status()).configured).toBe(false);

  await asking.getByRole('button', { name: 'Choose another name' }).click();
  await connectAs(asking, 'Ben');
  await asking.getByRole('button', { name: 'Keep both' }).click();
  await expect(asking.getByRole('heading', { name: 'Connected as Ben 2' })).toBeVisible();

  // Opened again, it recognises this browser. With a new key, as after a reinstall, it asks.
  await extension.configure({ haUrl: '', key: null });
  const { asking: again } = await follow(extension, home.invitation);
  await connectAs(again, 'Anna');
  await again.getByRole('button', { name: 'Replace it' }).click();
  await expect(again.getByRole('heading', { name: 'Connected as Anna' })).toBeVisible();
  expect(home.browsers.has('b'.repeat(64))).toBe(false);
});

test('what does not work is said, and nothing counts as connected', async ({ extension, home }) => {
  const wrong = home.invitation.replace(home.code, 'ZZZZZZZZZZ');
  const { asking } = await follow(extension, wrong);
  await connectAs(asking, 'Anna');
  await expect(asking.getByText('This invitation no longer works.')).toBeVisible();

  home.mood = { kind: 'absent' };
  await asking.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(asking.getByText("Home Assistant isn't answering.")).toBeVisible();
  expect((await extension.status()).configured).toBe(false);
  expect(home.payloads).toEqual([]);

  // A newer invitation takes the place of this one, in the same window.
  home.mood = { kind: 'fine' };
  const { asking: newer } = await follow(extension, home.invitation);
  await connectAs(newer, 'Anna');
  await expect(newer.getByRole('heading', { name: 'Connected as Anna' })).toBeVisible();
  await hears(home, NOTHING);
  await newer.reload();
  await expect(newer.getByRole('heading', { name: 'Open your invitation again' })).toBeVisible();
});

test('the page waits for the extension, and one window is enough', async ({ extension, home }) => {
  const start = await extension.openPage(FILES.options);
  const page = await extension.newPage();
  await page.goto(home.invitation);
  const button = page.getByRole('button', { name: 'Connect this computer' });
  for (let click = 0; click < 4; click++) await button.click();
  // The starting page is not needed any more, so it makes room.
  await expect.poll(() => start.url()).toContain(FILES.connect);
  await page.reload();
  await expect(button).toBeVisible();
  await pause(1000);
  expect(extension.pagesOf(FILES.connect)).toEqual([start]);
});

test('a link that the page cannot hand over can be pasted', async ({ extension, home }) => {
  const start = await extension.openPage(FILES.options);
  await start.getByText('I have a link').click();
  const field = start.getByLabel('Link from Home Assistant');
  await field.fill(home.homeUrl);
  await start.getByRole('button', { name: 'Continue' }).click();
  await expect(start.getByText("That isn't the whole link.")).toBeVisible();
  await field.fill(` ${home.invitation} `);
  await start.getByRole('button', { name: 'Continue' }).click();
  await connectAs(start, 'Anna');
  await expect(start.getByRole('heading', { name: 'Connected as Anna' })).toBeVisible();
});

test('another home takes the place of this one, after saying so', async ({ extension, home }) => {
  await extension.configure({ haUrl: home.url, name: 'Anna', key: KEY });
  const { asking } = await follow(extension, home.invitation);
  await expect(asking.getByText(`You're already connected to ${home.url} as Anna.`)).toBeVisible();
  await expect(asking.getByLabel('Name for this computer')).toHaveValue('Anna');
});

test.describe("somebody's website", () => {
  /** Serves the same path as the integration does, with a script that does not wait for a click. */
  async function serve(path: string) {
    const server = createServer((request, response) => {
      response.setHeader('content-type', 'text/html');
      const script = `<script>
        window.answers = [];
        window.asked = 0;
        for (let i = 0; i < 5; i++, window.asked++)
          chrome.runtime.sendMessage('${EXTENSION_ID}',
            { type: 'connect', code: 'ABCDEFGH23', origin: 'http://homeassistant.local:8123' },
            (answer) => window.answers.push(answer ?? chrome.runtime.lastError.message));
      </script>`;
      const inside = request.url?.startsWith('/api/mind_the_meeting/join');
      response.end(
        inside ? script : '<h1>News</h1><iframe src="/api/mind_the_meeting/join"></iframe>',
      );
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const origin = `http://${FOREIGN_NAME}:${port}`;
    return { origin, url: `${origin}${path}`, close: () => server.close() };
  }

  test('cannot open the window from a hidden frame', async ({ extension }) => {
    const site = await serve('/');
    const page = await extension.newPage();
    await page.goto(site.url);
    await expect.poll(() => page.frames()[1]?.evaluate('window.asked')).toBe(5);
    await pause(1000);
    // A refusal is an error in Chrome 145 and later, and silence before.
    const answers = (await page.frames()[1]?.evaluate('window.answers')) as unknown[];
    expect(answers.filter((answer) => typeof answer !== 'string')).toEqual([]);
    expect(extension.pagesOf(FILES.connect)).toEqual([]);
    site.close();
  });

  test('can open one, which names the website and not what it claims to be', async ({
    extension,
  }) => {
    const site = await serve('/api/mind_the_meeting/join');
    const page = await extension.newPage();
    await page.goto(site.url);
    await expect.poll(() => extension.pagesOf(FILES.connect).length).toBe(1);
    await pause(1000);
    const [asking, ...more] = extension.pagesOf(FILES.connect);
    expect(more).toEqual([]);
    await expect(asking!.getByText(site.origin, { exact: true })).toBeVisible();
    await expect(asking!.getByText('homeassistant.local')).toBeHidden();
    await expect(asking!.getByText("doesn't look like one on your own network")).toBeVisible();
    expect((await extension.status()).configured).toBe(false);
    site.close();
  });
});

test.describe('the page for people who are not there yet', () => {
  const open = async (
    home: PretendHomeAssistant,
    folder: string,
    { link = home.invitation, userAgent }: { link?: string; userAgent?: string } = {},
  ) => {
    const context = await launch(folder, null);
    const page = await context.newPage();
    if (userAgent)
      await page.addInitScript(
        (value) => Object.defineProperty(navigator, 'userAgent', { value }),
        userAgent,
      );
    await page.goto(link);
    return { page, close: () => context.close() };
  };

  test('leads to the extension, and invites others', async ({ home }, info) => {
    const { page, close } = await open(home, info.outputPath('plain'));
    await expect(
      page.getByRole('link', { name: 'Add the Mind the Meeting extension' }),
    ).toHaveAttribute('href', `https://chromewebstore.google.com/detail/${EXTENSION_ID}`);
    await expect(page.getByRole('button', { name: 'Connect this computer' })).toBeHidden();
    // Plain http, where the modern way to copy does not exist.
    expect(await page.evaluate(() => isSecureContext)).toBe(false);
    await page.getByRole('button', { name: 'Copy an invitation' }).click();
    await expect(page.getByText('Copied.')).toBeVisible();
    const invitation = await page.getByLabel('Invitation').inputValue();
    expect(invitation).toContain(`\n${home.invitation}\n`);
    expect(invitation).toContain("while you're at home");
    await close();
  });

  test('sends phones and other browsers to the right place', async ({ home }, info) => {
    const phone = await open(home, info.outputPath('phone'), {
      userAgent: 'Mozilla/5.0 (Linux; Android 16) Chrome/161.0.0.0 Mobile Safari/537.36',
    });
    await expect(phone.page.getByText('Open this link on the computer you use')).toBeVisible();
    await expect(phone.page.getByRole('textbox', { name: 'Link' })).toHaveValue(home.invitation);
    await expect(
      phone.page.getByRole('link', { name: 'Add the Mind the Meeting extension' }),
    ).toBeHidden();
    await phone.close();

    const firefox = await open(home, info.outputPath('firefox'), {
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64; rv:150.0) Gecko/20100101 Firefox/150.0',
    });
    await expect(
      firefox.page.getByText("Mind the Meeting doesn't work in this browser."),
    ).toBeVisible();
    await firefox.close();
  });

  test('notices half a link, and an address that nobody else can use', async ({ home }, info) => {
    const half = await open(home, info.outputPath('half'), {
      link: home.invitation.slice(0, -4),
    });
    await expect(half.page.getByText('Part of the link is missing.')).toBeVisible();
    await expect(half.page.getByRole('button', { name: 'Copy an invitation' })).toBeHidden();
    await half.close();

    const here = await open(home, info.outputPath('here'), {
      link: home.invitation.replace(home.homeUrl, home.url),
    });
    await expect(here.page.getByText('only works on this computer')).toBeVisible();
    await expect(here.page.getByRole('button', { name: 'Copy an invitation' })).toBeHidden();
    await here.close();
  });
});
