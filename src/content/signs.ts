/**
 * For the guided check only: everything that read.ts and toggles.ts go by, as it is on the page now. When a reading is
 * wrong on the real Meet, this says which sign was missing, hidden or contradicted. See docs/meet-evidence.md.
 */
import type { PageSigns, PlaceSign } from '../shared/contract';
import { iconsByName, isShown } from './page';
import {
  CALL_ICONS,
  EXIT_HEADING,
  isPerson,
  LEAVE_BUTTON,
  leaveIcons,
  PARTICIPANT,
  PRESENT_ICONS,
} from './read';
import { describeToggles } from './toggles';

/** The tab, and Meet's floating window when it is open. */
export function readSigns(doc: Document, url: URL): PageSigns[] {
  const floating = doc.defaultView?.documentPictureInPicture?.window;
  const tab = signsIn(doc, 'tab', url);
  return floating ? [tab, signsIn(floating.document, 'floating', url)] : [tab];
}

function signsIn(doc: Document, window: PageSigns['page']['window'], url: URL): PageSigns {
  const icons = iconsByName(doc);
  const tiles = [...doc.querySelectorAll(PARTICIPANT)];
  const signs = {
    exitHeading: [...doc.querySelectorAll(EXIT_HEADING)],
    leaveButton: [...doc.querySelectorAll(LEAVE_BUTTON)],
    leaveIcon: leaveIcons(icons),
    ...Object.fromEntries(
      [...CALL_ICONS, ...PRESENT_ICONS].map((name) => [name, icons.get(name) ?? []]),
    ),
    tile: tiles,
    person: tiles.filter(isPerson),
  } as Record<PlaceSign, Element[]>;
  const count = (counts: (element: Element) => boolean) =>
    Object.fromEntries(
      Object.entries(signs).map(([sign, elements]) => [sign, elements.filter(counts).length]),
    ) as Record<PlaceSign, number>;

  return {
    page: {
      window,
      address: addressForm(url),
      width: doc.defaultView?.innerWidth ?? 0,
      hidden: doc.hidden,
      icons: [...icons.values()].flat().length,
    },
    found: count(() => true),
    shown: count(isShown),
    toggles: describeToggles(doc, icons),
  };
}

function addressForm({ pathname }: URL): PageSigns['page']['address'] {
  const match = /^(\/meet)?\/[a-z]{3}-[a-z]{4}-[a-z]{3}\/?$/i.exec(pathname);
  if (!match) return 'other';
  return match[1] ? '/meet/code' : '/code';
}
