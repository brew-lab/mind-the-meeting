/** Reads Meet's own microphone and camera buttons. See docs/meet-evidence.md. */
import type { Device, ToggleSigns } from '../shared/contract';
import { BUTTON, iconNamesIn, isShown, textsIn } from './page';

type Kind = 'mic' | 'camera';

interface Sign {
  kind: Kind;
  state?: Device;
}

/** Names from Meet's code. They tell the two buttons apart in every language. */
const PROMO: Record<string, Kind> = { aSBQL: 'mic', yhZxwc: 'camera' };
const JSNAME: Record<string, Kind> = { hw0c9: 'mic', psRWwc: 'camera' };

const ICONS: Record<string, Sign> = {
  mic: { kind: 'mic', state: 'on' },
  mic_off: { kind: 'mic', state: 'off' },
  videocam: { kind: 'camera', state: 'on' },
  videocam_off: { kind: 'camera', state: 'off' },
};

const MARKED = '[data-is-muted], [data-mute-button]';
const NAMED = [
  ...Object.keys(PROMO).map((id) => `[data-promo-anchor-id="${id}"]`),
  ...Object.keys(JSNAME).map((name) => `[jsname="${name}"]`),
].join();
const WORDED = ['Turn on ', 'Turn off ', 'Microphone problem', 'Camera problem']
  .map((words) => `button[aria-label^="${words}" i]`)
  .join();

/** Other people's microphone icons and mute buttons live in their tile or their row in the people panel. */
const SOMEONE = '[data-participant-id], [role="listitem"]';

const WARNING_VIEW_BOX = '0 0 12 16';

export interface Toggles {
  mic: Device;
  camera: Device;
  /** Whether any toggle is shown, readable or not. */
  any: boolean;
}

export function readToggles(doc: Document, icons: Map<string, Element[]>): Toggles {
  const marked = findMarked(doc);
  const lookalikes = findLookalikes(doc, icons);
  const read = (kind: Kind) => agree(marked, kind) ?? agree(lookalikes, kind) ?? 'unknown';
  return {
    mic: read('mic'),
    camera: read('camera'),
    any: marked.length + lookalikes.length > 0,
  };
}

/**
 * For the guided check: every button that is or resembles a toggle, with what speaks for and against it. Other people's
 * come last, because a report has room for only a few.
 */
export function describeToggles(doc: Document, icons: Map<string, Element[]>): ToggleSigns[] {
  const drawn = Object.keys(ICONS).flatMap((name) => icons.get(name) ?? []);
  const worded = [...doc.querySelectorAll(WORDED)].filter(readLabel);
  const buttons = new Set([
    ...doc.querySelectorAll(`${MARKED}, ${NAMED}`),
    ...worded,
    ...drawn.flatMap((icon) => icon.closest(BUTTON) ?? []),
  ]);
  const described = [...buttons].map((button): ToggleSigns => {
    const device = signs(button)[0]?.kind ?? 'unknown';
    const muted = button.getAttribute('data-is-muted');
    return {
      device,
      shown: isShown(button),
      promo: Object.hasOwn(PROMO, button.getAttribute('data-promo-anchor-id') ?? ''),
      jsname: Object.hasOwn(JSNAME, button.getAttribute('jsname') ?? ''),
      muteButton: button.hasAttribute('data-mute-button'),
      muted: muted === null ? 'none' : muted === 'true' || muted === 'false' ? muted : 'other',
      icon: describeIcons(button, device),
      label: describeLabel(button),
      warning: hasWarning(button),
      disabled: isDisabled(button),
      words: [...textsIn(button)].some(({ isIcon }) => !isIcon),
      someones: button.closest(SOMEONE) !== null,
    };
  });
  return described.sort((a, b) => Number(a.someones) - Number(b.someones));
}

function describeIcons(button: Element, device: ToggleSigns['device']): ToggleSigns['icon'] {
  const found = iconNamesIn(button).flatMap((name) => ICONS[name] ?? []);
  const states = new Set(found.map(({ kind, state }) => (kind === device ? state : 'mixed')));
  if (states.size === 0) return 'none';
  if (states.size > 1 || states.has('mixed')) return 'mixed';
  return states.has('on') ? 'on' : 'off';
}

function describeLabel(button: Element): ToggleSigns['label'] {
  if (!button.getAttribute('aria-label')) return 'none';
  const words = readLabel(button);
  if (!words) return 'other';
  if (words.state === 'unknown') return 'problem';
  // The label names what a press would do.
  return words.state === 'on' ? 'turn off' : 'turn on';
}

/** What all buttons for one device say: `unknown` when they disagree, undefined when there are none. */
function agree(buttons: Element[], kind: Kind): Device | undefined {
  const states = new Set<Device>();
  for (const button of buttons) {
    if (signs(button)[0]?.kind === kind) states.add(stateOf(button, kind));
  }
  return states.size > 1 ? 'unknown' : [...states][0];
}

/** Buttons that carry Meet's own markers. */
function findMarked(doc: Document): Element[] {
  return [...doc.querySelectorAll(`${MARKED}, ${NAMED}`)].filter(
    (button) => (button.matches(NAMED) || !button.closest(SOMEONE)) && isShown(button),
  );
}

/** Buttons that only look or read like a toggle, for when Meet draws or names them differently. */
function findLookalikes(doc: Document, icons: Map<string, Element[]>): Element[] {
  const found = new Set(doc.querySelectorAll(WORDED));
  for (const name of Object.keys(ICONS)) {
    for (const icon of icons.get(name) ?? []) {
      const button = icon.closest(BUTTON);
      // A device picker or "mute all" has the same icon, but with words beside it.
      if (button?.textContent.trim() === name) found.add(button);
    }
  }
  return [...found].filter(
    (button) =>
      !button.matches(`${MARKED}, ${NAMED}`) &&
      signs(button).length > 0 &&
      !button.closest(SOMEONE) &&
      isShown(button),
  );
}

/** Everything a button says about which device it is for, and its state. The most trustworthy comes first. */
function signs(button: Element): Sign[] {
  const found: Sign[] = [];
  const promo = PROMO[button.getAttribute('data-promo-anchor-id') ?? ''];
  if (promo) found.push({ kind: promo });
  const jsname = JSNAME[button.getAttribute('jsname') ?? ''];
  if (jsname) found.push({ kind: jsname });
  for (const name of iconNamesIn(button)) {
    const icon = ICONS[name];
    if (icon) found.push(icon);
  }
  const words = readLabel(button);
  if (words) found.push(words);
  return found;
}

function stateOf(button: Element, kind: Kind): Device {
  const found = signs(button);
  if (found.some((sign) => sign.kind !== kind)) return 'unknown';

  const states = new Set(found.flatMap((sign) => sign.state ?? []));
  const muted = button.getAttribute('data-is-muted');
  if (muted === 'true') states.add('off');
  if (muted === 'false') states.add('on');
  const [state] = states;
  if (states.size !== 1 || !state) return 'unknown';

  // With a device problem Meet can still say "not muted". Only a label we can read tells whether it works.
  if (hasWarning(button) && !readLabel(button)) return 'unknown';
  if (state === 'on' && (isDisabled(button) || isBlank(button))) return 'unknown';
  return state;
}

/** Only English is understood; other languages simply add nothing. */
function readLabel(button: Element): Sign | undefined {
  const label = button.getAttribute('aria-label') ?? '';
  const turn = /^turn (on|off) (?:your )?(microphone|camera)\b/i.exec(label);
  // The label names what a press would do, so "Turn off" means it is on now.
  if (turn) return { kind: kindNamed(turn[2]), state: /off/i.test(turn[1]!) ? 'on' : 'off' };
  const problem = /^(microphone|camera) problem\b/i.exec(label);
  if (problem) return { kind: kindNamed(problem[1]), state: 'unknown' };
  return undefined;
}

function kindNamed(word: string | undefined): Kind {
  return word?.toLowerCase() === 'camera' ? 'camera' : 'mic';
}

function hasWarning(button: Element): boolean {
  return [...button.querySelectorAll('svg')].some(
    (svg) => svg.getAttribute('viewBox') === WARNING_VIEW_BOX,
  );
}

/** Meet disables a toggle, and swaps its label for the reason, when it cannot be used. */
function isDisabled(button: Element): boolean {
  return button.hasAttribute('disabled') || button.getAttribute('aria-disabled') === 'true';
}

/** Before Meet knows the state it can draw "not muted" with neither icon nor label. */
function isBlank(button: Element): boolean {
  return !button.getAttribute('aria-label') && iconNamesIn(button).length === 0;
}
