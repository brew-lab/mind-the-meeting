/** Watches Meet's page and reports a reading whenever it changes. */
import { IDLE, type Reading } from '../shared/contract';
import { readMeet } from './read';
import { createSteady } from './steady';

const EVALUATE_EVERY_MS = 150;
const POLL_EVERY_MS = 2000;

/** Tells an earlier copy of this script in the same page to stop. Copies may live in separate worlds: only the DOM is shared. */
const TAKE_OVER = 'mind-the-meeting-take-over';

const UNREADABLE: Reading = { phase: 'unknown', mic: 'unknown', camera: 'unknown' };

/** What the watcher needs from the browser. */
export interface Host {
  doc: Document;
  url(): URL;
  now(): number;
  /** False once the extension was updated, disabled or removed under this copy. */
  isAlive(): boolean;
  /** Rejects when nobody was there to take it. */
  send(reading: Reading): Promise<unknown>;
  /** Answers every `read-now` with `read()`. Returns how to stop. */
  answer(read: () => Reading): () => void;
}

/** Starts watching, and returns how to stop. */
export function watchMeet(host: Host): () => void {
  const { doc } = host;
  const win = doc.defaultView!;
  const steady = createSteady(() => host.now());
  let sent: Reading | undefined;
  let soon: ReturnType<typeof setTimeout> | undefined;
  let whenDue: ReturnType<typeof setTimeout> | undefined;

  function read(): Reading {
    let raw = UNREADABLE;
    try {
      raw = readMeet(doc, host.url());
    } catch {
      // An error here would show up in Meet's console and tell the user nothing.
    }
    return steady.next(raw);
  }

  function report(reading: Reading): void {
    if (sent && isSame(sent, reading)) return;
    sent = reading;
    host.send(reading).catch(() => {
      // Nobody took it, so the next poll sends it again.
      if (sent === reading) sent = undefined;
    });
  }

  function evaluate(): void {
    if (!host.isAlive()) return stop();
    report(read());
    clearTimeout(whenDue);
    const due = steady.dueIn();
    if (due !== undefined) whenDue = setTimeout(evaluate, Math.max(due, EVALUATE_EVERY_MS));
  }

  /** Waits rather than evaluating at once: Meet redraws in bursts, and first draws can show a default state. */
  function evaluateSoon(): void {
    soon ??= setTimeout(() => {
      soon = undefined;
      evaluate();
    }, EVALUATE_EVERY_MS);
  }

  /** The page is going away, and any call with it. */
  function onPageHide(): void {
    if (host.isAlive()) report(IDLE);
  }

  /** The page came back as it was, from the browser's back/forward cache. */
  function onPageShow(event: PageTransitionEvent): void {
    if (event.persisted) evaluate();
  }

  doc.dispatchEvent(new win.Event(TAKE_OVER));
  doc.addEventListener(TAKE_OVER, stop);
  win.addEventListener('pagehide', onPageHide);
  win.addEventListener('pageshow', onPageShow);
  const stopAnswering = host.answer(() => {
    // The answer can differ from what was sent last, and it can come too late to count. So the next look sends again.
    sent = undefined;
    return read();
  });
  const poll = setInterval(evaluate, POLL_EVERY_MS);
  const observer = new win.MutationObserver(evaluateSoon);
  // Not `class` or `style`: they change all the time while people talk, and the poll catches what matters.
  observer.observe(doc, {
    subtree: true,
    childList: true,
    characterData: true,
    attributeFilter: ['data-is-muted', 'aria-label', 'disabled', 'hidden', 'jsname'],
  });
  evaluate();

  function stop(): void {
    observer.disconnect();
    clearInterval(poll);
    clearTimeout(soon);
    clearTimeout(whenDue);
    doc.removeEventListener(TAKE_OVER, stop);
    win.removeEventListener('pagehide', onPageHide);
    win.removeEventListener('pageshow', onPageShow);
    stopAnswering();
  }
  return stop;
}

function isSame(a: Reading, b: Reading): boolean {
  return a.phase === b.phase && a.mic === b.mic && a.camera === b.camera;
}
