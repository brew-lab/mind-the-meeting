import { beforeEach, expect, test } from 'bun:test';
import type { NewEvent } from './events';
import { createForwarder } from './forwarder';

const created = { source: 'connection', name: 'created', detail: { connection: 1 } };
let sent: NewEvent[][];
let time: number;
let forward: (data: unknown) => void;

beforeEach(() => {
  sent = [];
  time = 0;
  forward = createForwarder(
    (events) => sent.push(events),
    () => time,
  );
});

/** Longer than events are held back. */
const sending = () => Bun.sleep(130);

test('sends events that come close together as one message, in order', async () => {
  forward(created);
  forward({ ...created, detail: { connection: 2 } });
  expect(sent).toEqual([]);
  await sending();
  expect(sent.map((events) => events.map((event) => event.detail?.connection))).toEqual([[1, 2]]);
});

test('sends nothing for a forged event', async () => {
  forward({ source: 'page', name: 'abc-defg-hij', detail: {} });
  await sending();
  expect(sent).toEqual([]);
});

test('a flood is cut off and counted, and events get through again later', async () => {
  for (let i = 0; i < 10_000; i++) forward(created);
  await sending();
  expect(sent[0]).toHaveLength(301);
  expect(sent[0]?.at(-1)).toEqual({
    source: 'page',
    name: 'events-skipped',
    detail: { count: 9700 },
  });

  time += 1000;
  forward(created);
  await sending();
  expect(sent[1]).toEqual([created as NewEvent]);
});
