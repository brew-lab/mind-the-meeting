/** Keeps a reading steady while Meet redraws its page. */
import { IDLE, type Device, type Phase, type Reading } from '../shared/contract';

/** How long something must stay gone before it is believed. */
export const HOLD_MS = 1500;

type Part = keyof Reading;

export interface Steady {
  /** Takes what the page shows now and returns what to report. */
  next(raw: Reading): Reading;
  /** Milliseconds until something that is gone will be believed, or undefined when nothing is. */
  dueIn(): number | undefined;
}

export function createSteady(now: () => number): Steady {
  let shown: Reading | undefined;
  /** In a call that has not been seen to end. */
  let calling = false;
  const goneSince = new Map<Part, number>();

  function isGone(part: Part): boolean {
    const since = goneSince.get(part) ?? now();
    goneSince.set(part, since);
    return now() - since >= HOLD_MS;
  }

  function nextPhase(before: Phase, raw: Phase): Phase {
    if (raw !== before && !isStepUp(before, raw) && !isGone('phase')) return before;
    goneSince.delete('phase');
    return raw;
  }

  function nextDevice(part: 'mic' | 'camera', before: Reading, raw: Reading): Device {
    // A page that shows nothing says "off", but its toggles are only out of sight.
    const seen = raw.phase === 'none' ? 'unknown' : raw[part];
    // Before the lobby, "off" was not read from a toggle, so there is nothing to hold on to.
    const canHold = before.phase !== 'none' && before[part] !== 'unknown';
    if (seen === 'unknown' && canHold && !isGone(part)) return before[part];
    goneSince.delete(part);
    return seen;
  }

  return {
    next(raw) {
      if (raw.phase === 'in_call') calling = true;
      // After 10 s without a connection, Meet shows only its toggles and the leave button, like the waiting room.
      else if (raw.phase === 'lobby' && calling) raw = { ...raw, phase: 'unknown' };
      if (!shown) return (shown = raw);
      const phase = nextPhase(shown.phase, raw.phase);
      if (phase === 'none') {
        calling = false;
        goneSince.delete('mic');
        goneSince.delete('camera');
        return (shown = IDLE);
      }
      const mic = nextDevice('mic', shown, raw);
      const camera = nextDevice('camera', shown, raw);
      return (shown = { phase, mic, camera });
    },
    dueIn() {
      if (goneSince.size === 0) return undefined;
      return Math.max(0, Math.min(...goneSince.values()) + HOLD_MS - now());
    },
  };
}

/** Whether a change is one towards a call, which is believed at once. */
function isStepUp(before: Phase, raw: Phase): boolean {
  return raw === 'in_call' || (raw === 'lobby' && before !== 'in_call');
}
