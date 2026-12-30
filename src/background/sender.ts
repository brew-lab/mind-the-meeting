/**
 * Decides what Home Assistant must be told and when. One request at a time, always with the newest state, and with
 * enough written down to carry on after the service worker or the whole browser dies between any two lines.
 */
import type { Delivery, HaPayload, MeetingState, SendReason } from '../shared/contract';
import { IDLE } from '../shared/contract';
import { sameTarget, toPayload, type Target } from './home-assistant';

/** What Home Assistant can be expected to believe. Kept in storage.local, so that it outlives a browser crash. */
export interface Outbox {
  /** Whom the rest is about. */
  target: Target | null;
  /** The last state it took, or null when a later one may have arrived without us knowing. */
  told: string | null;
  /** The state that did not get through, and since when. Cleared by any success. */
  failure: { state: string; since: number } | null;
}

/** What Home Assistant should be told now. */
export interface Wanted {
  state: MeetingState;
  target: Target | null;
}

export interface SenderPorts {
  now(): number;
  /** Asked anew before every request, so that a request never carries an old state. */
  wanted(): Promise<Wanted>;
  loadOutbox(): Promise<Outbox>;
  saveOutbox(outbox: Outbox): Promise<void>;
  saveDelivery(delivery: Delivery): Promise<void>;
  post(target: Target, payload: HaPayload): Promise<Delivery>;
}

/** What to send besides changes. */
export interface Extra {
  /** Try again what failed before. */
  retry?: boolean;
  /** Repeat what Home Assistant already knows, while something is on: the heartbeat. */
  repeat?: boolean;
}

export interface Sender {
  /** Sends if there is something to tell. */
  flush(extra: Extra): Promise<void>;
  /** Sends the current state whatever happened before. */
  test(): Promise<Delivery>;
}

const IDLE_STATE: MeetingState = { ...IDLE, health: 'ok' };
const IDLE_KEY = keyOf(IDLE_STATE);

/** Before anything is sent, there is nothing Home Assistant needs to be told is over. */
export const EMPTY_OUTBOX: Outbox = { target: null, told: IDLE_KEY, failure: null };

const RETRY_SLOWLY_AFTER_MS = 5 * 60_000;

function keyOf(state: MeetingState): string {
  return [state.phase, state.mic, state.camera, state.health].join('/');
}

/** Minutes between attempts to say that everything is over, or null when Home Assistant knows. */
export function retryMinutes({ told, failure }: Outbox, now: number): number | null {
  if (told === IDLE_KEY) return null;
  const failing = failure?.state === IDLE_KEY ? now - failure.since : 0;
  return failing < RETRY_SLOWLY_AFTER_MS ? 0.5 : 5;
}

export function createSender(ports: SenderPorts): Sender {
  let last: Promise<unknown> = Promise.resolve();
  let queued: { extra: Extra; done: Promise<void> } | null = null;

  /** Runs jobs one after the other. */
  function enqueue<T>(job: () => Promise<T>): Promise<T> {
    const run = last.then(job);
    last = run.catch(() => undefined);
    return run;
  }

  function flush(extra: Extra): Promise<void> {
    // A flush that has not started yet will read the newest state anyway, so one is enough.
    if (queued) {
      queued.extra = {
        retry: queued.extra.retry || extra.retry,
        repeat: queued.extra.repeat || extra.repeat,
      };
      return queued.done;
    }
    const mine = { extra, done: Promise.resolve() };
    queued = mine;
    mine.done = enqueue(async () => {
      queued = null;
      await sendIfNeeded(mine.extra);
    });
    return mine.done;
  }

  function test(): Promise<Delivery> {
    return enqueue(async () => {
      await settleTarget();
      const { state, target } = await ports.wanted();
      if (!target) return { status: 'failed', at: ports.now(), problem: 'not-set-up' };
      return send(target, state, 'test');
    });
  }

  async function sendIfNeeded({ retry, repeat }: Extra): Promise<void> {
    await settleTarget();
    const { state, target } = await ports.wanted();
    if (!target) return;
    const { told, failure } = await ports.loadOutbox();
    const key = keyOf(state);
    if (told !== key) {
      // A state that just failed waits for the next heartbeat or retry.
      if (retry || failure?.state !== key) await send(target, state, 'change');
    } else if (state.phase !== 'none') {
      if (repeat || (retry && failure)) await send(target, state, 'heartbeat');
    } else if (failure) {
      // It ended before Home Assistant heard that it began.
      await ports.saveOutbox({ target, told, failure: null });
    }
  }

  /** When the address or key changed, says goodbye to the old one. Once: if it is missed, Home Assistant's timeout helps. */
  async function settleTarget(): Promise<void> {
    const { target } = await ports.wanted();
    const outbox = await ports.loadOutbox();
    if (sameTarget(outbox.target, target)) return;
    if (outbox.target && outbox.told !== IDLE_KEY)
      await ports.post(outbox.target, toPayload(IDLE_STATE, 'change', ports.now()));
    await ports.saveDelivery({ status: 'never', at: null });
    await ports.saveOutbox({ ...EMPTY_OUTBOX, target });
  }

  async function send(target: Target, state: MeetingState, reason: SendReason): Promise<Delivery> {
    const before = await ports.loadOutbox();
    const key = keyOf(state);
    // Once the request is out, Home Assistant may know this state even if we never learn that it does.
    const told = before.told === key ? before.told : null;
    if (told !== before.told) await ports.saveOutbox({ ...before, target, told });

    const delivery = await ports.post(target, toPayload(state, reason, ports.now()));
    // Where nobody knows this browser, there is nothing left to be told that it is over.
    const known = delivery.problem === 'removed' ? IDLE_KEY : told;

    // Failing to say that a call is on and failing to say that it is over are timed separately.
    const goesOn = before.failure && isIdle(before.failure.state) === isIdle(key);
    const since = goesOn && before.failure ? before.failure.since : ports.now();
    const after: Outbox =
      delivery.status === 'delivered'
        ? { target, told: key, failure: null }
        : { target, told: known, failure: { state: key, since } };
    if (JSON.stringify(after) !== JSON.stringify(before)) await ports.saveOutbox(after);
    await ports.saveDelivery(delivery);
    return delivery;
  }

  return { flush, test };
}

function isIdle(key: string): boolean {
  return key === IDLE_KEY;
}
