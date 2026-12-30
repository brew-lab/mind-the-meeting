/**
 * The microphone and camera buttons, after the templates in Meet's public page code (Dec 2026). Kept from there: which
 * attributes exist, when the warning sign is drawn, that a broken device still says `data-is-muted="false"`, that the
 * shortcut is in the tooltip and not in the label, and the settings arrow next to each toggle.
 */
import { el, icon, svg } from './dom';
import type { Attribute, Look, ToggleName } from './look';
import { WORDS } from './words';

const FACTS = {
  mic: { anchor: 'aSBQL', jsname: 'hw0c9', on: 'mic', off: 'mic_off', key: 'd' },
  camera: { anchor: 'yhZxwc', jsname: 'psRWwc', on: 'videocam', off: 'videocam_off', key: 'e' },
} as const;

/** Meet's warning sign, drawn on a toggle whose device has a problem. */
const warningSign = () =>
  svg(
    '0 0 12 16',
    'M6,0h0c3.3,0,6,2.7,6,6v4c0,3.3-2.7,6-6,6h0c-3.3,0-6-2.7-6-6v-4C0,2.7,2.7,0,6,0Z',
    'M5,9V3h2v6h-2ZM5,13v-2h2v2h-2Z',
  );

/** Attributes, minus those this variation of the page does not have. */
export function pick(
  look: Look,
  attributes: Record<string, string | boolean | undefined>,
): Record<string, string | boolean | undefined> {
  return Object.fromEntries(
    Object.entries(attributes).filter(([name]) => !look.without.includes(name as Attribute)),
  );
}

export function toggle(look: Look, name: ToggleName, on = look[name].on): HTMLElement {
  const words = WORDS[look.language];
  const facts = FACTS[name];
  const { trouble } = look[name];
  const action =
    name === 'mic' ? (on ? words.micOff : words.micOn) : on ? words.cameraOff : words.cameraOn;
  const problem = name === 'mic' ? words.micProblem : words.cameraProblem;
  const label = { none: action, warning: action, broken: problem, locked: words.locked }[trouble];
  const tooltip = {
    none: `${action} (${words.ctrl} + ${facts.key})`,
    warning: `${action} (${words.ctrl} + ${facts.key})`,
    broken: words.moreInfo,
    locked: words.locked,
  }[trouble];
  const hasSign = on && (trouble === 'warning' || trouble === 'broken');
  const picture = look.toggleIconNames
    ? icon(on ? facts.on : facts.off)
    : svg('0 0 24 24', on ? 'M4 4h16v16H4z' : 'M4 4l16 16');

  return el(
    'div',
    { class: 'GKGgdd z46ilf', jscontroller: 't2mBxb' },
    el(
      'div',
      { class: 'IvXy7' },
      el(
        'button',
        {
          'aria-label': name === 'mic' ? words.micSettings : words.cameraSettings,
          'aria-haspopup': 'dialog',
          'aria-expanded': 'false',
        },
        icon('keyboard_arrow_up'),
      ),
    ),
    el(
      'span',
      { 'data-is-tooltip-wrapper': 'true' },
      el(
        'button',
        {
          ...pick(look, {
            jsname: facts.jsname,
            'aria-label': label,
            'data-is-muted': String(!on),
            'data-promo-anchor-id': facts.anchor,
            'data-mute-button': true,
          }),
          role: 'button',
          class: 'hk9qKe jfzJEe',
          disabled: trouble === 'locked',
          'data-pretend': name,
        },
        el('span', { class: 'T0OZEe' }, hasSign && warningSign(), picture),
      ),
      el('div', { role: 'tooltip', class: 'tooltip', 'aria-hidden': 'true' }, tooltip),
    ),
  );
}

/** Both toggles, plus the misleading second pair when the look asks for one. */
export function toggles(look: Look): HTMLElement {
  const pair = el('div', { class: 'toggles' }, toggle(look, 'mic'), toggle(look, 'camera'));
  if (look.duplicates === 'none') return pair;
  // First in the page, so that reading "the first one" goes wrong.
  const opposite = el(
    'div',
    { class: look.duplicates === 'hidden' ? 'hidden' : 'toggles' },
    toggle(look, 'mic', !look.mic.on),
    toggle(look, 'camera', !look.camera.on),
  );
  return el('div', {}, opposite, pair);
}
