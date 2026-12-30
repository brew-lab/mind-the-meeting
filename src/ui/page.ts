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
  // For style.css, where it is said before a warning.
  root.style.setProperty('--note', JSON.stringify(t('note')));
  for (const part of document.querySelectorAll<HTMLElement>('[data-i18n]'))
    write(part, t(part.dataset.i18n as Plain));
  for (const name of ATTRIBUTES)
    for (const part of document.querySelectorAll(`[data-i18n-${name}]`))
      part.setAttribute(name, t(part.getAttribute(`data-i18n-${name}`) as Plain));
  body.hidden = false;
}

/** Writes a text in which what is between ** and ** is strong. */
export function write(into: Element, text: string): void {
  const parts = text.split('**').map((part, index) => {
    if (index % 2 === 0) return part;
    const strong = document.createElement('strong');
    strong.textContent = part;
    return strong;
  });
  into.replaceChildren(...parts);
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
