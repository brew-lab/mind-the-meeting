/** What the toolbar button shows. */
import type { MeetingState, Status } from '../shared/contract';
import { t } from '../shared/words';

export interface Badge {
  text: '' | '!';
  title: string;
}

/** Those of a note by night in style.css, which can be told from a light and a dark toolbar. Red would mean a camera. */
export const BADGE_COLORS = { background: '#52452f', text: '#f3e0c3' };

const FAILING_AFTER_MS = 60_000;

/** `failingSince` is when sending began to fail, or null when it works. */
export function toBadge(status: Status, failingSince: number | null, now: number): Badge {
  const { state } = status;
  if (!status.configured && !status.trying) return { text: '', title: t('button_not_connected') };
  const unreadable = state.health === 'degraded';
  const kept = !status.meetAllowed;
  const failing =
    status.enabled &&
    state.phase === 'in_call' &&
    failingSince !== null &&
    now - failingSince > FAILING_AFTER_MS;
  return {
    text: unreadable || failing || kept ? '!' : '',
    // Each on a line of its own, as the browser does with what it adds itself.
    title: [
      // Without access, "not in a call" only means that nobody could look.
      describe(kept && state.phase === 'none' ? { ...state, phase: 'unknown' } : state),
      kept && t('button_no_access'),
      unreadable && t('button_unreadable'),
      failing && t('button_failing'),
      status.trying && t('button_trying'),
      status.configured && !status.enabled && t('button_paused'),
    ]
      .filter(Boolean)
      .join('\n'),
  };
}

function describe({ phase, mic, camera }: MeetingState): string {
  if (phase === 'none' || phase === 'unknown') return t(`button_${phase}`);
  return t(`button_${phase}`, t(`button_camera_${camera}`), t(`button_mic_${mic}`));
}
