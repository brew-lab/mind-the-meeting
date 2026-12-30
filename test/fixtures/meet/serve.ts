/** Serves the pretend Meet at https://meet.google.com, inside the browser only: nothing goes to the network. */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import type { PageOptions } from './look';

export const MEETING_CODE = 'abc-defg-hij';
export const MEETING_URL = `https://meet.google.com/${MEETING_CODE}`;
/** Where Meet has also been serving calls since October 2026. */
export const NEW_MEETING_URL = `https://meet.google.com/meet/${MEETING_CODE}`;
/** Meet's code has addresses like this one, without a meeting code. Where one-to-one calls really are is not known. */
export const DIRECT_CALL_URL = 'https://meet.google.com/call/abc123';
export const LANDING_URL = 'https://meet.google.com/landing';

const NONCE = 'pretend';

/** The same two policies that meet.google.com sent in December 2026, minus where to report violations. */
const HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'content-security-policy': [
    "require-trusted-types-for 'script'",
    `script-src 'nonce-${NONCE}' 'unsafe-inline' 'unsafe-eval' 'strict-dynamic' https: http:;object-src 'none';base-uri 'self'`,
  ].join(', '),
  'cross-origin-opener-policy': 'same-origin-allow-popups',
  'x-frame-options': 'SAMEORIGIN',
};

const STYLE = `
  .hidden { display: none }
  .visually-hidden { position: absolute; clip-path: inset(50%) }
  .tooltip { visibility: hidden; position: absolute }
  .tiles, .bar { display: flex }
  #noise { height: 80px; overflow: hidden }
  meet-control { display: inline-block; width: 40px; height: 40px }
`;

let script: string | undefined;

/** The page's script, bundled once per test process. */
function pageScript(): string {
  script ??= execFileSync(
    'bun',
    [
      'build',
      fileURLToPath(new URL('./page.ts', import.meta.url)),
      '--target=browser',
      '--format=iife',
    ],
    { encoding: 'utf8' },
  );
  return script;
}

function html(options: PageOptions): string {
  const embedded = JSON.stringify(options).replaceAll('<', '\\u003c');
  return `<!doctype html>
<html lang="en" dir="ltr">
  <head>
    <meta charset="utf-8" />
    <title>Google Meet</title>
    <style>${STYLE}</style>
    <script type="application/json" id="options">${embedded}</script>
    <script nonce="${NONCE}" src="/pretend/page.js" defer></script>
  </head>
  <body><div id="root"></div><div id="noise"></div></body>
</html>`;
}

/** Every meet.google.com page this tab visits from now on is the pretend one. */
export async function serveMeet(page: Page, options: PageOptions): Promise<void> {
  await page.route('https://meet.google.com/**', async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/pretend/page.js')
      return route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: pageScript() });
    if (route.request().resourceType() !== 'document') return route.fulfill({ status: 404 });
    return route.fulfill({ headers: HEADERS, body: html(options) });
  });
}
