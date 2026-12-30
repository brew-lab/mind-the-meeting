import { afterEach, expect, test } from 'bun:test';
import { IDLE, type Reading } from '../shared/contract';
import { CALL_URL, CAPTIONS, EXIT, LEAVE, camera, mic, pageWith } from './testing';
import { watchMeet, type Host } from './watch';

const ON: Reading = { phase: 'in_call', mic: 'on', camera: 'on' };
const CALL = [LEAVE, CAPTIONS, mic(), camera()];

const stops: (() => void)[] = [];
afterEach(() => stops.splice(0).forEach((stop) => stop()));

/** A copy of the script in a page, with a pretend extension around it. A `deaf` background takes nothing. */
function start(doc: Document, { deaf = false } = {}) {
  const copy = {
    sent: [] as Reading[],
    alive: true,
    deaf,
    readNow: undefined as (() => Reading) | undefined,
  };
  const host: Host = {
    doc,
    url: () => CALL_URL,
    now: () => performance.now(),
    isAlive: () => copy.alive,
    async send(reading) {
      if (!copy.alive) throw new Error('Extension context invalidated.');
      copy.sent.push(reading);
      if (copy.deaf) throw new Error('Receiving end does not exist.');
    },
    answer(read) {
      copy.readNow = read;
      return () => (copy.readNow = undefined);
    },
  };
  stops.push(watchMeet(host));
  return copy;
}

const muteMic = (doc: Document) => {
  const button = doc.querySelector('[jsname="hw0c9"]')!;
  button.setAttribute('data-is-muted', 'true');
  button.setAttribute('aria-label', 'Turn on microphone');
  button.querySelector('i')!.textContent = 'mic_off';
};

test('sends the first reading and then only changes', async () => {
  const doc = pageWith(...CALL);
  const copy = start(doc);
  expect(copy.sent).toEqual([ON]);

  doc.body.append(doc.createElement('p'));
  await Bun.sleep(250);
  expect(copy.sent).toHaveLength(1);

  muteMic(doc);
  await Bun.sleep(250);
  expect(copy.sent).toEqual([ON, { ...ON, mic: 'off' }]);
});

test('answers read-now with what the page shows at that moment', () => {
  const doc = pageWith(...CALL);
  const copy = start(doc);
  muteMic(doc);
  expect(copy.readNow?.()).toEqual({ ...ON, mic: 'off' });
});

test('says again by itself what it answered, because the answer may have come too late', async () => {
  const doc = pageWith(...CALL);
  const copy = start(doc);
  const before = doc.body.innerHTML;
  muteMic(doc);
  expect(copy.readNow?.().mic).toBe('off');
  // Back to what was sent before, which the background no longer has when it took the answer.
  doc.body.innerHTML = before;
  await Bun.sleep(250);
  expect(copy.sent).toEqual([ON, ON]);

  // And when it did not take it, it still has to hear what the page shows.
  muteMic(doc);
  copy.readNow?.();
  await Bun.sleep(250);
  expect(copy.sent.at(-1)).toEqual({ ...ON, mic: 'off' });
});

test('reports the end of a call once it has held, without waiting for another change', async () => {
  const doc = pageWith(...CALL);
  const copy = start(doc);
  doc.body.innerHTML = EXIT;
  await Bun.sleep(1400);
  expect(copy.sent).toEqual([ON]);
  await Bun.sleep(500);
  expect(copy.sent).toEqual([ON, IDLE]);
});

test('reports none when the page goes away', () => {
  const doc = pageWith(...CALL);
  const copy = start(doc);
  doc.defaultView!.dispatchEvent(new doc.defaultView!.Event('pagehide'));
  expect(copy.sent).toEqual([ON, IDLE]);
});

test('sends again at the next poll when nobody took the last reading', async () => {
  const copy = start(pageWith(...CALL), { deaf: true });
  await Bun.sleep(100);
  expect(copy.sent).toEqual([ON]);
  copy.deaf = false;
  await Bun.sleep(2000);
  expect(copy.sent).toEqual([ON, ON]);
  await Bun.sleep(2000);
  expect(copy.sent).toHaveLength(2);
}, 10_000);

test('a second copy takes over', async () => {
  const doc = pageWith(...CALL);
  const first = start(doc);
  const second = start(doc);
  expect(first.readNow).toBeUndefined();
  expect(second.sent).toEqual([ON]);

  muteMic(doc);
  await Bun.sleep(250);
  expect(first.sent).toHaveLength(1);
  expect(second.sent).toHaveLength(2);
});

test('a copy whose extension is gone stops quietly', async () => {
  const doc = pageWith(...CALL);
  const copy = start(doc);
  copy.alive = false;
  muteMic(doc);
  await Bun.sleep(250);
  expect(copy.readNow).toBeUndefined();
  expect(copy.sent).toEqual([ON]);
});
