/** Turns Meet's page into a Reading. Looks only, touches nothing. See docs/meet-evidence.md for why each sign counts. */
import { IDLE, type Phase, type Reading } from '../shared/contract';
import { BUTTON, iconsByName, isShown, textsIn } from './page';
import { readToggles } from './toggles';

const NOT_A_MEETING = /^\/(?:(?:landing|new|lookup|unsupported)(?:\/|$)|$)/;
/** A meeting code as any part of the path: calls have moved from `/<code>` to `/meet/<code>` before. */
const MEETING_CODE = /\/[a-z]{3}-[a-z]{4}-[a-z]{3}(?:\/|$)/i;

/** An `h1`: Meet's dialogs use the same jsname on an `h2`, and they can open during a call. */
export const EXIT_HEADING = 'h1[jsname="r4nke"]';
export const LEAVE_BUTTON = 'button[jsname="CQylAd"]';
export const PARTICIPANT = '[data-participant-id]';

/** Icons that are only there once you have been let in. */
export const CALL_ICONS = ['closed_caption', 'closed_caption_off', 'chat'] as const;
export const PRESENT_ICONS = ['computer_arrow_up', 'present_to_all', 'screen_share'] as const;

export function readMeet(doc: Document, url: URL): Reading {
  if (NOT_A_MEETING.test(url.pathname)) return IDLE;
  // Buttons of the call can linger on the exit page, so its heading outranks them.
  if (anyShown(doc.querySelectorAll(EXIT_HEADING))) return IDLE;

  const icons = iconsByName(doc);
  const { mic, camera, any } = readToggles(doc, icons);
  const phase = readPhase(doc, icons, any);
  // Anywhere else only a whole call counts: one-to-one calls may have an address without a code.
  if (phase !== 'in_call' && !MEETING_CODE.test(url.pathname)) return IDLE;
  return phase === 'none' ? IDLE : { phase, mic, camera };
}

function readPhase(doc: Document, icons: Map<string, Element[]>, toggles: boolean): Phase {
  const shows = (names: readonly string[]) => names.some((name) => anyShown(icons.get(name) ?? []));

  const canLeave = anyShown(doc.querySelectorAll(LEAVE_BUTTON)) || anyShown(leaveIcons(icons));
  const admitted = shows(CALL_ICONS) || hasParticipant(doc);

  // The waiting room has a leave button too, so that alone does not make a call.
  if (canLeave && (admitted || shows(PRESENT_ICONS))) return 'in_call';
  // Signs of a call with no way to leave it: something on the page is not what we know.
  if (admitted) return 'unknown';
  return canLeave || toggles ? 'lobby' : 'none';
}

export function leaveIcons(icons: Map<string, Element[]>): Element[] {
  return (icons.get('call_end') ?? []).filter((icon) => icon.closest(BUTTON));
}

function anyShown(elements: Iterable<Element>): boolean {
  for (const element of elements) if (isShown(element)) return true;
  return false;
}

function hasParticipant(doc: Document): boolean {
  for (const tile of doc.querySelectorAll(PARTICIPANT)) {
    if (isPerson(tile) && isShown(tile)) return true;
  }
  return false;
}

/** Your own preview is a tile too, labelled with the effects icon. It is there before you are let in. */
export function isPerson(tile: Element): boolean {
  for (const { text, isIcon } of textsIn(tile)) {
    if (text.startsWith('visual_effects')) return false;
    if (!isIcon) return true;
  }
  return false;
}
