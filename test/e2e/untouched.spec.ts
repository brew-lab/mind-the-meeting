/** Meet must not be able to tell that the extension is there. */
import type { BrowserContext, Page } from '@playwright/test';
import { launch } from '../support/browser';
import { pause } from '../support/expected';
import { Meet } from '../support/meet';
import { expect, test } from '../support/test';

/** One call, with everything about it that could differ. */
async function call(page: Page) {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(`${request.method()} ${request.url()}`));
  const meet = await Meet.open(page, { look: { others: ['Ada'] }, plumbing: { media: true } });
  const pages: string[] = [];
  const look = async () => {
    // Long enough for anything that watches the page to have done its work.
    await pause(700);
    pages.push(await meet.html());
  };
  await look();
  for (const button of ['join', 'mic', 'camera', 'mic', 'camera', 'leave'] as const) {
    await meet.click(button);
    await meet.settled();
    await look();
  }
  return {
    pages,
    requests,
    surroundings: await meet.surroundings(),
    history: (await meet.history()).map(({ screen, mic, camera }) => [screen, mic, camera]),
    intrusions: await meet.intrusions(),
    console: meet.console,
  };
}

test('a call is the same with and without the extension', async ({ extension }, info) => {
  const plain: BrowserContext = await launch(info.outputPath('without'), null);
  const without = await call(await plain.newPage());
  await plain.close();
  const withIt = await call(await extension.newPage());

  expect(withIt).toEqual(without);
  expect(withIt.console).toEqual([]);
  expect(withIt.intrusions).toEqual([]);
  expect(withIt.history.length).toBe(7);
});
