/** Small helpers for looking at Meet's page without disturbing it. */

/** Meet's icons are text in an icon font, such as `mic_off`. Their names are the same in every language. */
const ICON = 'i, .google-symbols';

export const BUTTON = 'button, [role="button"]';

/**
 * Whether an element is shown. This resolves styles but never measures boxes, so it does not force a layout.
 *
 * `aria-hidden` is ignored on purpose: an open dialog can put it on the whole call behind it. Opacity is ignored
 * because controls that have faded out still work.
 */
export function isShown(element: Element): boolean {
  return element.checkVisibility({ checkVisibilityCSS: true });
}

/** Every icon on the page, by name. Hidden ones are included: checking them all would cost more than it is worth. */
export function iconsByName(doc: Document): Map<string, Element[]> {
  const icons = new Map<string, Element[]>();
  for (const icon of doc.querySelectorAll(ICON)) {
    const name = icon.textContent.trim();
    const sameName = icons.get(name);
    if (sameName) sameName.push(icon);
    else icons.set(name, [icon]);
  }
  return icons;
}

/** The names of the icons inside an element. */
export function iconNamesIn(element: Element): string[] {
  return [...element.querySelectorAll(ICON)].map((icon) => icon.textContent.trim());
}

const SHOW_TEXT = 4; // NodeFilter.SHOW_TEXT

/** The pieces of text inside an element, in order, each with whether it is an icon's name. */
export function* textsIn(element: Element): Generator<{ text: string; isIcon: boolean }> {
  const walker = element.ownerDocument.createTreeWalker(element, SHOW_TEXT);
  while (walker.nextNode()) {
    const { nodeValue, parentElement } = walker.currentNode;
    const text = nodeValue?.trim();
    if (text) yield { text, isIcon: parentElement?.closest(ICON) != null };
  }
}
