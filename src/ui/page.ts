/** Small helpers every extension page uses. */
import type { Answers, ToBackground } from '../shared/contract';
import { language, t, type Plain } from '../shared/words';

const ATTRIBUTES = ['aria-label', 'title', 'placeholder'];

/**
 * Puts the texts into the page and then shows it. Its HTML has only their names, and hides the body until then, so that
 * nobody sees a page without words.
 */
export function fillPage(): void {
  const { documentElement: root, body } = document;
  const locale = new Intl.Locale(language());
  root.lang = locale.baseName;
  // Not @@bidi_dir, which is the direction of the browser: in Arabic, that would turn our English around.
  root.dir = locale.getTextInfo().direction ?? 'ltr';
  for (const part of document.querySelectorAll<HTMLElement>('[data-i18n]'))
    write(part, t(part.dataset.i18n as Plain));
  for (const name of ATTRIBUTES)
    for (const part of document.querySelectorAll(`[data-i18n-${name}]`))
      part.setAttribute(name, t(part.getAttribute(`data-i18n-${name}`) as Plain));
  body.hidden = false;
}

/** Marks a name or an address, which has a direction of its own in the middle of a sentence. For `write`. */
export const apart = (value: string) => `\u2068${value}\u2069`;

/** Writes a text in which what is between ** and ** is strong, and what is `apart` keeps its direction. */
export function write(into: Element, text: string): void {
  const parts = text.split(/\*\*(.*?)\*\*|\u2068(.*?)\u2069/s).flatMap((part, index) => {
    if (!part || index % 3 === 0) return part || [];
    const marked = document.createElement(index % 3 === 1 ? 'strong' : 'bdi');
    marked.textContent = part;
    return marked;
  });
  into.replaceChildren(...parts);
}

const SVG = 'http://www.w3.org/2000/svg';

/** Puts one of Google's symbols, which the build adds to every page, into the `use` of an icon. */
export function draw(icon: Element, symbol: string): void {
  icon.querySelector('use')!.setAttribute('href', `#symbol-${symbol}`);
}

function newIcon(symbol: string): SVGElement {
  const icon = document.createElementNS(SVG, 'svg');
  icon.classList.add('icon');
  icon.append(document.createElementNS(SVG, 'use'));
  draw(icon, symbol);
  return icon;
}

/** Whether a line is something to act on, or good news, or neither. The names are classes in style.css. */
type Tone = 'note' | 'good' | 'small' | '';

/** Says something in a line that has nothing else in it, or nothing at all. */
export function say(id: string, text: string, tone: Tone = ''): void {
  const line = element(id);
  line.className = tone;
  const words = document.createElement('span');
  write(words, text);
  if (!text) return line.replaceChildren();
  if (tone !== 'note' && tone !== 'good') return line.replaceChildren(words);
  const icon = newIcon(tone === 'note' ? 'error' : 'check_circle');
  if (tone === 'note') {
    icon.role = 'img';
    icon.ariaLabel = t('note');
  } else icon.ariaHidden = 'true';
  line.replaceChildren(icon, words);
}

/** Finds an element that the page's HTML promises. */
export function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`#${id} is missing from the page`);
  return found as T;
}

/** Sends a message to the background and returns its answer. */
export async function ask<T extends ToBackground['type']>(
  message: Extract<ToBackground, { type: T }>,
): Promise<Answers[T]> {
  const answer: Answers[T] | undefined = await chrome.runtime.sendMessage(message);
  // Only 'diag-report' may answer with nothing; from anything else it means no one is listening.
  if (answer === undefined) throw new Error(`no answer to ${message.type}`);
  return answer;
}

/** Keeps a button from being pressed twice while it works. */
export async function busy(id: string, work: () => Promise<void>): Promise<void> {
  const button = element<HTMLButtonElement>(id);
  if (button.ariaBusy === 'true') return;
  button.ariaBusy = 'true';
  try {
    await work();
  } finally {
    button.ariaBusy = 'false';
  }
}

const CHECK_SIZE = { width: 420, height: 640 };

/** Opens the guided check at the right edge of this window, or brings it forward when it is already open. */
export async function openCheck(page: string): Promise<void> {
  const open = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.TAB],
    documentUrls: [chrome.runtime.getURL(page)],
  });
  const existing = open[0];
  if (existing) {
    await chrome.windows.update(existing.windowId, { focused: true });
    return;
  }
  const { left, top, width } = await chrome.windows.getCurrent();
  const beside =
    left !== undefined && top !== undefined && width !== undefined
      ? { left: Math.max(0, left + width - CHECK_SIZE.width), top }
      : {};
  const check = { url: page, type: 'popup', ...CHECK_SIZE } as const;
  // Refused when this window hangs so far over the edge of the screen that the new one would be mostly out of sight.
  await chrome.windows.create({ ...check, ...beside }).catch(() => chrome.windows.create(check));
}
