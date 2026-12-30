import { beforeEach, describe, expect, test } from 'bun:test';
import { IDLE, type Device, type Phase, type Reading } from '../shared/contract';
import { HOLD_MS, createSteady, type Steady } from './steady';

const reading = (phase: Phase, mic: Device = 'on', camera: Device = 'on'): Reading => ({
  phase,
  mic,
  camera,
});

let clock = 0;
let steady: Steady;

/** Reports what comes out when the page shows `raw` some milliseconds later. */
function after(ms: number, raw: Reading): Reading {
  clock += ms;
  return steady.next(raw);
}

beforeEach(() => {
  clock = 0;
  steady = createSteady(() => clock);
});

describe('at once', () => {
  test('the first reading, joining, and pressing a toggle', () => {
    expect(after(0, IDLE)).toEqual(IDLE);
    expect(after(1, reading('lobby', 'off'))).toEqual(reading('lobby', 'off'));
    expect(after(1, reading('in_call', 'off'))).toEqual(reading('in_call', 'off'));
    expect(after(1, reading('in_call', 'on', 'off'))).toEqual(reading('in_call', 'on', 'off'));
  });

  test('an unreadable toggle on arrival, which was never seen to be off', () => {
    after(0, IDLE);
    expect(after(1, reading('lobby', 'unknown')).mic).toBe('unknown');
  });
});

describe('held first', () => {
  test('leaving a call, with its toggles', () => {
    after(0, reading('in_call'));
    expect(after(10, IDLE)).toEqual(reading('in_call'));
    expect(after(HOLD_MS - 1, IDLE)).toEqual(reading('in_call'));
    expect(after(1, IDLE)).toEqual(IDLE);
  });

  test('losing the lobby or gaining a contradiction', () => {
    after(0, reading('lobby'));
    expect(after(10, IDLE)).toEqual(reading('lobby'));
    expect(after(HOLD_MS, IDLE)).toEqual(IDLE);

    const unknown = reading('unknown', 'unknown', 'unknown');
    expect(after(10, unknown)).toEqual(IDLE);
    expect(after(HOLD_MS, unknown)).toEqual(unknown);
  });

  test('losing sight of a toggle, but not the other one', () => {
    after(0, reading('in_call'));
    expect(after(10, reading('in_call', 'unknown', 'off'))).toEqual(
      reading('in_call', 'on', 'off'),
    );
    expect(after(HOLD_MS, reading('in_call', 'unknown', 'off'))).toEqual(
      reading('in_call', 'unknown', 'off'),
    );
    expect(after(1, reading('in_call', 'off', 'off')).mic).toBe('off');
  });

  test('from the last time it was seen, not the first time it was missed', () => {
    after(0, reading('in_call'));
    for (let i = 0; i < 5; i++) {
      expect(after(HOLD_MS - 1, IDLE)).toEqual(reading('in_call'));
      expect(after(1, reading('in_call'))).toEqual(reading('in_call'));
    }
    expect(steady.dueIn()).toBeUndefined();
  });

  test('a toggle that goes just before the call does, on one clock', () => {
    after(0, reading('in_call'));
    after(100, reading('in_call', 'unknown'));
    after(100, IDLE);
    expect(after(HOLD_MS - 100, IDLE)).toEqual(reading('in_call', 'unknown', 'on'));
    expect(after(100, IDLE)).toEqual(IDLE);
  });
});

describe('a call that looks like the waiting room again', () => {
  test('is unknown, not over: Meet shows that when the connection is lost', () => {
    after(0, reading('in_call', 'on', 'off'));
    expect(after(10, reading('lobby', 'on', 'off'))).toEqual(reading('in_call', 'on', 'off'));
    expect(after(HOLD_MS, reading('lobby', 'on', 'off'))).toEqual(reading('unknown', 'on', 'off'));
    expect(after(60_000, reading('lobby', 'off', 'off'))).toEqual(reading('unknown', 'off', 'off'));
    expect(after(1, reading('in_call'))).toEqual(reading('in_call'));
  });

  test('is the lobby once the call was seen to end', () => {
    after(0, reading('in_call'));
    after(10, IDLE);
    after(HOLD_MS, IDLE);
    expect(after(10, reading('lobby'))).toEqual(reading('lobby'));
  });

  test('is not in a call for ever because of one wrong look', () => {
    after(0, reading('lobby'));
    expect(after(500, reading('in_call')).phase).toBe('in_call');
    after(500, reading('lobby'));
    expect(after(HOLD_MS, reading('lobby')).phase).toBe('unknown');
  });
});

test('says when to look again', () => {
  after(0, reading('in_call'));
  expect(steady.dueIn()).toBeUndefined();
  after(100, IDLE);
  expect(steady.dueIn()).toBe(HOLD_MS);
  clock += 600;
  expect(steady.dueIn()).toBe(HOLD_MS - 600);
  after(HOLD_MS, IDLE);
  expect(steady.dueIn()).toBeUndefined();
});
