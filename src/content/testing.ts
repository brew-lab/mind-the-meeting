/** Builds pretend Meet pages for the tests in this folder, from the markup described in docs/meet-evidence.md. */
import { Window } from 'happy-dom';

export const CALL_URL = new URL('https://meet.google.com/abc-defg-hij');

export function pageWith(...parts: string[]): Document {
  const window = new Window({ url: CALL_URL.href });
  window.document.body.innerHTML = parts.join('\n');
  return window.document as unknown as Document;
}

export const icon = (name: string) =>
  `<i class="google-symbols notranslate" aria-hidden="true">${name}</i>`;

export const WARNING = '<svg viewBox="0 0 12 16"><path d="M6,0h0"></path></svg>';

interface ToggleParts {
  /** Attributes beside the ones that give the state; replaces Meet's own names for the button. */
  names?: string;
  muted?: boolean | null;
  icon?: string | null;
  label?: string;
  extra?: string;
}

/** A microphone button as Meet draws it, on unless told otherwise. */
export function mic(parts: ToggleParts = {}): string {
  return toggle('data-promo-anchor-id="aSBQL" jsname="hw0c9"', 'mic', 'microphone', parts);
}

/** A camera button as Meet draws it, on unless told otherwise. */
export function camera(parts: ToggleParts = {}): string {
  return toggle('data-promo-anchor-id="yhZxwc" jsname="psRWwc"', 'videocam', 'camera', parts);
}

function toggle(ownNames: string, ownIcon: string, device: string, parts: ToggleParts): string {
  const muted = parts.muted ?? false;
  const name = parts.icon === undefined ? ownIcon + (muted ? '_off' : '') : parts.icon;
  const label = parts.label ?? `Turn ${muted ? 'on' : 'off'} ${device}`;
  const state = parts.muted === null ? '' : `data-is-muted="${muted}"`;
  return `<button ${parts.names ?? ownNames} ${state} aria-label="${label}">
    <span>${parts.extra ?? ''}${name ? icon(name) : ''}</span></button>`;
}

export const LEAVE = `<button jsname="CQylAd" aria-label="Leave call">${icon('call_end')}</button>`;
export const CAPTIONS = `<button aria-label="Turn on captions">${icon('closed_caption_off')}</button>`;
export const EXIT = '<h1 jsname="r4nke">You left the meeting</h1>';
export const PERSON = `<div data-participant-id="spaces/x/devices/1">${icon('mic_off')}<span class="notranslate">Someone</span></div>`;
export const EFFECTS_TILE = `<div data-participant-id="spaces/x/devices/2">${icon('visual_effects')}<span class="notranslate">Backgrounds and effects</span></div>`;
