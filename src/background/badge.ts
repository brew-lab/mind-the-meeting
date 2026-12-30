/** What the toolbar button shows. */
import type { OnAirState, Status } from '../shared/contract';

export interface Badge {
  text: '' | '!';
  title: string;
}

const FAILING_AFTER_MS = 60_000;

/** `failingSince` is when sending began to fail, or null when it works. */
export function toBadge(status: Status, failingSince: number | null, now: number): Badge {
  const { state } = status;
  if (!status.configured && !status.trying)
    return { text: '', title: 'OnAir: not connected to Home Assistant yet' };
  const unreadable = state.health === 'degraded';
  const kept = !status.meetAllowed;
  const failing =
    status.enabled &&
    state.phase === 'in_call' &&
    failingSince !== null &&
    now - failingSince > FAILING_AFTER_MS;
  return {
    text: unreadable || failing || kept ? '!' : '',
    title: [
      // Without access, "not in a call" only means that nobody could look.
      `OnAir: ${describe(kept && state.phase === 'none' ? { ...state, phase: 'unknown' } : state)}`,
      kept && 'Your browser does not let it read Google Meet',
      unreadable && "Meet's page can no longer be read properly",
      failing && 'Home Assistant is not getting this',
      status.trying && 'Only shown here, not sent',
      status.configured && !status.enabled && 'Sending is paused',
    ]
      .filter(Boolean)
      .join('. '),
  };
}

function describe({ phase, mic, camera }: OnAirState): string {
  const devices = `camera ${camera}, microphone ${mic}`;
  switch (phase) {
    case 'none':
      return 'not in a call';
    case 'lobby':
      return `about to join, ${devices}`;
    case 'in_call':
      return `in a call, ${devices}`;
    case 'unknown':
      return "can't tell if you are in a call";
  }
}
