import { afterAll, beforeEach, expect, test } from 'bun:test';
import { openHookEnd, openRelayEnd } from './channel';

let received: unknown[];

const realWindow = globalThis.window;
afterAll(() => void (globalThis.window = realWindow));

beforeEach(() => {
  received = [];
  Object.assign(globalThis, { window: new EventTarget() });
});

const relay = () => openRelayEnd((message) => received.push(message));
const delivery = () => Bun.sleep(10);

test('connects when the hook runs first', async () => {
  const send = openHookEnd();
  relay();
  send('hello');
  await delivery();
  expect(received).toEqual(['hello']);
});

test('connects when the relay runs first, and stops when it closes', async () => {
  const close = relay();
  const send = openHookEnd();
  send('hello');
  await delivery();
  close();
  send('anyone?');
  await delivery();
  expect(received).toEqual(['hello']);
});

test.each(['hook', 'relay'])('gives a page that asks later nothing (%s first)', (first) => {
  if (first === 'relay') relay();
  openHookEnd();
  if (first === 'hook') relay();

  const offers: Event[] = [];
  window.addEventListener('meeting-diagnostics-offer', (event) => offers.push(event));
  window.dispatchEvent(new Event('meeting-diagnostics-ask'));
  expect(offers).toEqual([]);
});
