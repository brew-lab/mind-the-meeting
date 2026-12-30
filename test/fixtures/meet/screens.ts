/** The screens of Meet, built from what docs/meet-evidence.md says is on each of them. */
import { el, icon, svg } from './dom';
import type { Look } from './look';
import { pick, toggles } from './toggles';
import { WORDS } from './words';

/** `floating` says whether Meet's floating window is open. Its tiles are in that window then, and not in the tab. */
export function screen(look: Look, floating = false): HTMLElement {
  if (look.redesigned) return redesigned(look);
  switch (look.screen) {
    case 'landing':
      return landing(look);
    case 'pre-join':
      return preJoin(look);
    case 'waiting':
      return waiting(look);
    case 'in-call':
      return inCall(look, floating);
    case 'reconnecting':
      return reconnecting(look);
    case 'left':
    case 'removed':
    case 'cant-join':
      return exit(look);
  }
}

function iconButton(name: string, label: string, attributes: Record<string, string> = {}) {
  return el('button', { 'aria-label': label, ...attributes }, icon(name));
}

function leaveButton(look: Look) {
  return el(
    'button',
    {
      ...pick(look, { jsname: 'CQylAd', 'aria-label': WORDS[look.language].leave }),
      'data-pretend': 'leave',
    },
    icon('call_end'),
  );
}

/** Your own picture with the effects button. It is there before you are let in, so it says nothing about a call. */
function effectsTile(look: Look) {
  const words = WORDS[look.language];
  return el(
    'div',
    { ...pick(look, { 'data-participant-id': 'spaces/pretend/devices/1' }), class: 'tile' },
    el('button', { 'data-promo-anchor-id': 'th9PUb' }, icon('visual_effects'), words.effects),
  );
}

function tile(look: Look, name: string, device: number) {
  return el(
    'div',
    {
      ...pick(look, { 'data-participant-id': `spaces/pretend/devices/${device}` }),
      class: 'tile',
      'data-self-name': device === 1 ? name : undefined,
    },
    el('span', { class: 'notranslate' }, name),
    // Everyone else is muted: their icons must not be taken for yours.
    device > 1 && icon('mic_off'),
    iconButton('more_vert', WORDS[look.language].more),
  );
}

function landing(look: Look) {
  const words = WORDS[look.language];
  return el(
    'main',
    {},
    el('h1', {}, 'Google Meet'),
    el('button', { 'data-pretend': 'new' }, icon('video_call'), words.newMeeting),
    el('input', { placeholder: 'abc-defg-hij' }),
  );
}

function preJoin(look: Look) {
  const words = WORDS[look.language];
  return el(
    'main',
    {},
    effectsTile(look),
    toggles(look),
    el('h1', {}, look.title),
    el('button', { 'data-pretend': 'join' }, words.join),
    el('button', { 'data-pretend': 'ask' }, words.askToJoin),
    // Pickers for the devices, with the same icons as the toggles but with words beside them.
    el('button', {}, icon('videocam'), 'Turnip Cam 3000'),
    // Part of a menu that is closed.
    el('div', { class: 'hidden' }, el('button', {}, icon('present_to_all'), words.present)),
  );
}

function waiting(look: Look) {
  return el(
    'main',
    {},
    el('p', {}, WORDS[look.language].waiting),
    effectsTile(look),
    controls(look),
  );
}

/** Drawn in place of the call. Nothing on it says that you had been let in. */
function reconnecting(look: Look) {
  return el(
    'main',
    {},
    el('span', { role: 'alert' }, WORDS[look.language].reconnecting),
    controls(look),
  );
}

/** Microphone, camera and leave. */
export function controls(look: Look) {
  return el('div', { class: 'bar' }, toggles(look), leaveButton(look));
}

function tiles(look: Look) {
  const people = [look.you, ...look.others];
  return el('div', { class: 'tiles' }, ...people.map((name, index) => tile(look, name, index + 1)));
}

/** What the floating window shows: during a call the tiles and fewer buttons than the tab, which keeps its own. */
export function floatingWindow(look: Look) {
  if (look.screen !== 'in-call') return controls(look);
  const present = iconButton('computer_arrow_up', WORDS[look.language].present);
  return el('main', {}, tiles(look), present, controls(look));
}

function inCall(look: Look, floating: boolean) {
  const words = WORDS[look.language];
  return el(
    'main',
    { 'data-meeting-title': look.title },
    el('h1', { class: 'visually-hidden' }, look.title),
    !floating && tiles(look),
    look.others.length === 0 &&
      el(
        'section',
        {},
        el('h2', {}, words.ready),
        el('span', {}, `${location.host}${location.pathname}`),
        iconButton('content_copy', 'Copy link'),
      ),
    look.captions && el('div', { role: 'region' }, `${look.you}: and now the turnips`),
    look.chat.length > 0 &&
      el('aside', {}, ...look.chat.map((line) => el('p', { 'data-message-text': line }, line))),
    look.peoplePanel &&
      el(
        'aside',
        {},
        ...look.others.map((name) =>
          el(
            'div',
            { role: 'listitem', 'aria-label': name },
            name,
            iconButton('mic_off', words.muteSomeone(name)),
          ),
        ),
      ),
    el(
      'div',
      { class: 'bar' },
      toggles(look),
      iconButton('back_hand', words.hand),
      iconButton('computer_arrow_up', words.present),
      iconButton('more_vert', words.more),
      leaveButton(look),
      iconButton('people', words.people),
      iconButton('chat', words.chat),
    ),
  );
}

function exit(look: Look) {
  const words = WORDS[look.language];
  const heading = { left: words.left, removed: words.removed, 'cant-join': words.cantJoin }[
    look.screen as 'left' | 'removed' | 'cant-join'
  ];
  return el(
    'main',
    {},
    el('h1', { jsname: 'r4nke' }, heading),
    look.screen !== 'cant-join' && el('button', { 'data-pretend': 'rejoin' }, words.rejoin),
    el('button', { 'data-pretend': 'home' }, words.home),
  );
}

/** The same call with no attribute, icon name, label or element that is known today. */
function redesigned(look: Look) {
  const control = (name: string, shape: string) =>
    el('meet-control', { 'data-pretend': name, tabindex: '0' }, svg('0 0 24 24', shape));
  return el(
    'meet-stage',
    {},
    ...[look.you, ...look.others].map((name) => el('meet-person', {}, name)),
    control('mic', look.mic.on ? 'M4 4h16v16H4z' : 'M4 4l16 16'),
    control('camera', look.camera.on ? 'M2 6h20v12H2z' : 'M2 6l20 12'),
    control('leave', 'M3 12h18'),
  );
}
