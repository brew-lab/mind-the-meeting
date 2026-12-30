/** Checks, slows down and bundles what comes from the page before the background sees it. */
import { cleanEvent, type NewEvent } from './events';

const BUNDLE_MS = 100;
/** A page may send this many at once, then this many a second. Joining a call is a burst, everything else is slow. */
const BURST = 300;
const PER_SECOND = 20;

export function createForwarder(
  send: (events: NewEvent[]) => void,
  now: () => number = Date.now,
): (data: unknown) => void {
  let waiting: NewEvent[] = [];
  let skipped = 0;
  let allowance = BURST;
  let refilledAt = now();

  function flush(): void {
    const events = waiting;
    if (skipped > 0)
      events.push({ source: 'page', name: 'events-skipped', detail: { count: skipped } });
    waiting = [];
    skipped = 0;
    send(events);
  }

  return (data) => {
    const event = cleanEvent(data);
    if (!event) return;

    const at = now();
    allowance = Math.min(BURST, allowance + ((at - refilledAt) / 1000) * PER_SECOND);
    refilledAt = at;

    if (waiting.length === 0 && skipped === 0) setTimeout(flush, BUNDLE_MS);
    if (allowance < 1) {
      skipped += 1;
      return;
    }
    allowance -= 1;
    waiting.push(event);
  };
}
