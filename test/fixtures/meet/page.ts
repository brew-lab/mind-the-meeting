/**
 * The script of the pretend Meet. It behaves like a small Meet by itself (its buttons work), and `window.pretendMeet`
 * lets a test do what a click cannot: be let in, be removed, lose a device, redraw, or change language.
 */
import { el, morph } from './dom';
import { connectHeadset, type Headset } from './headset';
import {
  DEFAULT_LOOK,
  DEFAULT_PLUMBING,
  type Look,
  type PageOptions,
  type Screen,
  type ToggleName,
} from './look';
import { startMedia, type Media } from './media';
import { floatingWindow, screen } from './screens';

const options: PageOptions = JSON.parse(document.getElementById('options')?.textContent ?? '{}');
const plumbing = { ...DEFAULT_PLUMBING, ...options.plumbing };
const isMeeting = /^\/(?:(?:meet\/)?[a-z]{3}-[a-z]{4}-[a-z]{3}|call\/\w+)$/.test(location.pathname);

let look: Look = { ...DEFAULT_LOOK, ...options.look };
if (!isMeeting) look.screen = 'landing';
let media: Media | undefined;
let headset: Headset | null = null;
/** The small window that Meet can keep in front while its tab is hidden. Here its buttons only show the state. */
let floating: Window | undefined;
/** Media work runs one step at a time, in the order of the clicks. */
let work: Promise<void> = Promise.resolve();

const root = document.getElementById('root') ?? document.body;
const noise = document.getElementById('noise') ?? document.body;

/** What was on the page and since when, by the same clock as the pretend Home Assistant. */
interface Entry {
  at: number;
  screen: Screen;
  mic: boolean;
  camera: boolean;
  /** Whether the tab was in the background at the time. */
  hidden: boolean;
}
const history: Entry[] = [];
/** Things that happened to this page which it did not do itself. */
const intrusions: string[] = [];

// ---- Drawing ------------------------------------------------------------------------------------------------------

/** Everything this page made, so that nodes added by anyone else stand out. */
const own = new WeakSet<Node>();

function build(): HTMLElement {
  const next = screen(look, floating !== undefined);
  const walker = document.createTreeWalker(next);
  for (let node: Node | null = next; node; node = walker.nextNode()) own.add(node);
  return next;
}

function draw(): void {
  document.documentElement.lang = look.language;
  document.title = isMeeting ? `Meet - ${look.title}` : 'Google Meet';
  if (root.firstChild) morph(root.firstChild, build());
  else root.append(build());
  floating?.document.body.replaceChildren(floatingWindow(look));
  const last = history.at(-1);
  const now = { screen: look.screen, mic: look.mic.on, camera: look.camera.on };
  if (last?.screen !== now.screen || last.mic !== now.mic || last.camera !== now.camera)
    history.push({ at: Date.now(), ...now, hidden: document.hidden });
}

function change(next: Partial<Look>): void {
  const before = look;
  look = { ...look, ...next };
  draw();
  const joined = before.screen !== 'in-call' && look.screen === 'in-call';
  const gone = before.screen === 'in-call' && look.screen !== 'in-call';
  work = work.then(async () => {
    if (before.mic.on !== look.mic.on) await media?.setMic(look.mic.on);
    if (before.camera.on !== look.camera.on) await media?.setCamera(look.camera.on);
    if (joined) await media?.join();
    if (gone) await media?.leave();
    await headset?.show({ inCall: look.screen === 'in-call', muted: !look.mic.on });
  });
}

function press(name: ToggleName): void {
  change({ [name]: { ...look[name], on: !look[name].on } });
}

// Like Meet, one listener for the whole page, so buttons can be redrawn freely.
document.addEventListener('click', (event) => {
  const target = event.target instanceof Element ? event.target.closest('[data-pretend]') : null;
  switch (target?.getAttribute('data-pretend')) {
    case 'mic':
      return press('mic');
    case 'camera':
      return press('camera');
    case 'join':
      return change({ screen: 'in-call' });
    case 'ask':
      return change({ screen: 'waiting' });
    case 'leave':
      return change({ screen: 'left' });
    case 'rejoin':
      return change({ screen: 'pre-join' });
    case 'home':
      return location.assign('/landing');
    case 'new':
      return location.assign('/new-meet-ing');
  }
});

// ---- Noticing others ----------------------------------------------------------------------------------------------

for (const type of ['click', 'pointerdown', 'mousedown', 'keydown', 'keyup', 'input', 'submit'])
  document.addEventListener(
    type,
    (event) => event.isTrusted || intrusions.push(`untrusted ${type}`),
    true,
  );
document.addEventListener('securitypolicyviolation', (event) =>
  intrusions.push(`blocked by policy: ${event.effectiveDirective}`),
);
new MutationObserver((records) => {
  for (const { addedNodes } of records)
    for (const node of addedNodes)
      // Setting `document.title` makes a new text node, which is this page's own doing.
      if (!own.has(node) && node.parentElement?.tagName !== 'TITLE')
        intrusions.push(`foreign node ${node.nodeName.toLowerCase()}`);
}).observe(document.documentElement, { childList: true, subtree: true });

/** What a page can see of being tampered with: replaced browser functions, and names added to the window. */
function surroundings() {
  const source = (value: unknown) =>
    typeof value === 'function' ? Function.prototype.toString.call(value) : String(value);
  const setter = (prototype: object, name: string) =>
    source(Object.getOwnPropertyDescriptor(prototype, name)?.set);
  return {
    functions: {
      getUserMedia: source(navigator.mediaDevices.getUserMedia),
      enumerateDevices: source(navigator.mediaDevices.enumerateDevices),
      RTCPeerConnection: source(RTCPeerConnection),
      addTrack: source(RTCPeerConnection.prototype.addTrack),
      replaceTrack: source(RTCRtpSender.prototype.replaceTrack),
      enabled: setter(MediaStreamTrack.prototype, 'enabled'),
      stop: source(MediaStreamTrack.prototype.stop),
      AudioContext: source(AudioContext),
      attachShadow: source(Element.prototype.attachShadow),
      addEventListener: source(EventTarget.prototype.addEventListener),
      fetch: source(fetch),
    },
    windowNames: Object.getOwnPropertyNames(window).sort(),
    navigatorNames: Object.getOwnPropertyNames(navigator).sort(),
  };
}

// ---- Things around the call ---------------------------------------------------------------------------------------

let tone: AudioContext | undefined;

/** Makes the tab audible, as other people talking do. */
async function sound(on: boolean): Promise<void> {
  await tone?.close();
  tone = undefined;
  if (!on) return;
  tone = new AudioContext();
  const oscillator = tone.createOscillator();
  const volume = tone.createGain();
  volume.gain.value = 0.3;
  oscillator.connect(volume).connect(tone.destination);
  oscillator.start();
  await tone.resume();
}

let churn: ReturnType<typeof setInterval> | undefined;

/** A big page that never sits still: thousands of nodes, and hundreds of changes per second. */
function busy(on: boolean): void {
  clearInterval(churn);
  noise.replaceChildren();
  if (!on) return;
  const cells = Array.from({ length: 1000 }, (_, index) =>
    el('div', { class: 'cell' }, el('span', {}, el('i', {}, 'graphic_eq')), `${index}`),
  );
  const add = (node: Node) => {
    const walker = document.createTreeWalker(node);
    for (let each: Node | null = node; each; each = walker.nextNode()) own.add(each);
    return node;
  };
  noise.append(...cells.map(add));
  let round = 0;
  churn = setInterval(() => {
    round++;
    for (let index = 0; index < 20; index++) {
      const position = (round * 37 + index * 53) % cells.length;
      const cell = cells[position];
      if (!cell) continue;
      cell.className = `cell level-${round % 9}`;
      if (cell.lastChild instanceof Text) cell.lastChild.data = `${round}`;
      if (index > 0) continue;
      const fresh = cell.cloneNode(true) as HTMLElement;
      cell.replaceWith(add(fresh));
      cells[position] = fresh;
    }
  }, 16);
}

/** Replaces every node with a new one. With `gone`, the page is empty for that long first. */
async function redraw(gone = 0, what: 'everything' | 'toggles' = 'everything'): Promise<void> {
  if (gone > 0) {
    if (what === 'everything') root.replaceChildren();
    else for (const button of root.querySelectorAll('.toggles')) button.remove();
    await new Promise((resolve) => setTimeout(resolve, gone));
  }
  root.replaceChildren(build());
}

/** Only works as part of a click, like everything that opens a window. */
async function float(): Promise<void> {
  floating = await documentPictureInPicture.requestWindow({ width: 300, height: 356 });
  draw();
}

const pretendMeet = {
  change,
  press,
  redraw,
  float,
  sound,
  busy,
  /** Acts later by itself, for tests that let go of the browser meanwhile. */
  later: (ms: number, next: Partial<Look>) => void setTimeout(() => change(next), ms),
  connectHeadset: async (ask: boolean) => {
    headset = await connectHeadset(ask);
    await headset?.show({ inCall: look.screen === 'in-call', muted: !look.mic.on });
    return headset !== null;
  },
  settled: () => work,
  sent: () => media?.sent(),
  history,
  intrusions,
  surroundings,
};

export type PretendMeet = typeof pretendMeet;

declare global {
  interface Window {
    pretendMeet: PretendMeet;
  }
}

window.pretendMeet = pretendMeet;
draw();
if (isMeeting && plumbing.media)
  work = startMedia(plumbing, look.mic.on, look.camera.on).then(async (started) => {
    media = started;
    if (look.screen === 'in-call') await media.join();
  });
