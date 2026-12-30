/**
 * Everything a snapshot of Meet's page can say, as a closed vocabulary like the one for events. It comes from our own
 * script, but what it looks at is Meet's: this is what makes sure that no name, title or code gets into a report.
 */
import type { PageSigns, PlaceSign, ToggleSigns } from '../shared/contract';
import { cleanFields, type Fields } from './events';

/** A page has two or four. A list of participants can have hundreds that look alike. */
export const MOST_TOGGLES = 12;

const PAGE = {
  window: ['tab', 'floating'],
  address: ['/code', '/meet/code', 'other'],
  width: 'number',
  hidden: 'flag',
  icons: 'number',
} as const satisfies Fields & Record<keyof PageSigns['page'], unknown>;

const PLACES = {
  exitHeading: 'number',
  leaveButton: 'number',
  leaveIcon: 'number',
  closed_caption: 'number',
  closed_caption_off: 'number',
  chat: 'number',
  computer_arrow_up: 'number',
  present_to_all: 'number',
  screen_share: 'number',
  tile: 'number',
  person: 'number',
} as const satisfies Fields & Record<PlaceSign, unknown>;

const TOGGLE = {
  device: ['mic', 'camera', 'unknown'],
  shown: 'flag',
  promo: 'flag',
  jsname: 'flag',
  muteButton: 'flag',
  muted: ['true', 'false', 'other', 'none'],
  icon: ['on', 'off', 'mixed', 'none'],
  label: ['turn on', 'turn off', 'problem', 'other', 'none'],
  warning: 'flag',
  disabled: 'flag',
  words: 'flag',
  someones: 'flag',
} as const satisfies Fields & Record<keyof ToggleSigns, unknown>;

/** A fresh copy of a snapshot, or null when anything in it is not known. */
export function cleanSigns(input: unknown): PageSigns | null {
  if (typeof input !== 'object' || input === null) return null;
  const signs = input as Record<string, unknown>;
  const page = cleanFields(PAGE, signs.page);
  const found = cleanFields(PLACES, signs.found);
  const shown = cleanFields(PLACES, signs.shown);
  if (!page || !found || !shown || !Array.isArray(signs.toggles)) return null;
  const toggles = signs.toggles.slice(0, MOST_TOGGLES).map((each) => cleanFields(TOGGLE, each));
  if (toggles.includes(null)) return null;
  return { page, found, shown, toggles } as unknown as PageSigns;
}
