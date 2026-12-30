import { expect, test } from 'bun:test';
import { fromPage, mayAsk, type Sender } from './trust';

const own = { id: 'me', origin: 'chrome-extension://me' };
const meet: Sender = {
  id: 'me',
  url: 'https://meet.google.com/abc-defg-hij',
  frameId: 0,
  tab: { id: 1 },
};
const page: Sender = { id: 'me', url: 'chrome-extension://me/popup.html' };

test('Meet tabs may report and nothing else', () => {
  expect(mayAsk('reading', meet, own)).toBe(true);
  expect(mayAsk('diag-events', meet, own)).toBe(true);
  for (const type of ['get-status', 'send-test', 'join', 'diag-start', 'diag-report'] as const)
    expect(mayAsk(type, meet, own)).toBe(false);
});

test('own pages may ask everything but cannot pose as a Meet tab', () => {
  expect(mayAsk('send-test', page, own)).toBe(true);
  expect(mayAsk('reading', page, own)).toBe(false);
  expect(mayAsk('diag-events', page, own)).toBe(false);
});

test('other extensions, other sites and lookalikes are refused', () => {
  expect(mayAsk('get-status', { ...page, id: 'other' }, own)).toBe(false);
  expect(mayAsk('get-status', { id: 'me', url: 'chrome-extension://meow/x' }, own)).toBe(false);
  expect(mayAsk('get-status', { id: 'me' }, own)).toBe(false);
  for (const url of ['https://meet.google.com.evil.example/', 'http://meet.google.com/', undefined])
    expect(mayAsk('reading', { ...meet, url }, own)).toBe(false);
});

test('a reading must come from the page the user is on', () => {
  expect(mayAsk('reading', { ...meet, frameId: 7 }, own)).toBe(false);
  expect(mayAsk('reading', { ...meet, documentLifecycle: 'prerender' }, own)).toBe(false);
});

test('a page can only ask, and the address is the one that the browser names', () => {
  const site: Sender = { origin: 'https://some-news.example', frameId: 0, tab: { id: 1 } };
  const connect = { type: 'connect', code: 'ABCDEFGH23' };
  expect(fromPage({ type: 'hello' }, site)).toBe('hello');
  const claims = { ...connect, origin: 'http://homeassistant.local:8123' };
  expect(fromPage(claims, site)).toEqual({ origin: site.origin!, code: 'ABCDEFGH23' });

  for (const wrong of [null, 'hello', {}, { type: 'join' }, { ...connect, code: 'short' }])
    expect(fromPage(wrong, site)).toBeNull();
  for (const wrong of [
    { frameId: 3 },
    { tab: undefined },
    { documentLifecycle: 'prerender' },
    { origin: 'null' },
    { origin: undefined },
    { origin: 'chrome-extension://other' },
  ])
    expect(fromPage(connect, { ...site, ...wrong })).toBeNull();
});
