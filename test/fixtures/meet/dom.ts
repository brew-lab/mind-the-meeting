/** Small helpers to build the page. No HTML strings: Meet enforces Trusted Types, and so does this page. */

type Child = Node | string | false | undefined;

export function el(
  tag: string,
  attributes: Record<string, string | boolean | undefined> = {},
  ...children: Child[]
): HTMLElement {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === undefined || value === false) continue;
    element.setAttribute(name, value === true ? '' : value);
  }
  for (const child of children) if (child) element.append(child);
  return element;
}

export function svg(viewBox: string, ...paths: string[]): SVGElement {
  const namespace = 'http://www.w3.org/2000/svg';
  const picture = document.createElementNS(namespace, 'svg');
  picture.setAttribute('viewBox', viewBox);
  for (const d of paths) {
    const path = document.createElementNS(namespace, 'path');
    path.setAttribute('d', d);
    picture.append(path);
  }
  return picture;
}

/** An icon as Meet draws it: the icon's name as text, in Google's icon font. */
export function icon(name: string): HTMLElement {
  return el('i', { class: 'quRWN-Bz112c google-symbols notranslate', 'aria-hidden': 'true' }, name);
}

/**
 * Changes `current` into `next` while keeping its nodes, as Meet does: on a mute the button stays, and only its
 * attributes and icon text change.
 */
export function morph(current: Node, next: Node): void {
  if (current.nodeName !== next.nodeName) {
    current.parentNode?.replaceChild(next, current);
    return;
  }
  if (current instanceof Text && next instanceof Text) {
    if (current.data !== next.data) current.data = next.data;
    return;
  }
  if (current instanceof Element && next instanceof Element) {
    for (const name of current.getAttributeNames())
      if (!next.hasAttribute(name)) current.removeAttribute(name);
    for (const name of next.getAttributeNames()) {
      const value = next.getAttribute(name) ?? '';
      if (current.getAttribute(name) !== value) current.setAttribute(name, value);
    }
  }
  const before = [...current.childNodes];
  const after = [...next.childNodes];
  after.forEach((child, index) => {
    const old = before[index];
    if (old) morph(old, child);
    else current.appendChild(child);
  });
  for (const extra of before.slice(after.length)) extra.remove();
}
