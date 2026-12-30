/** Every type and message shared between the parts. See docs/design.md. */

/** Where the user is in Meet. `unknown` means it cannot be told, and is never a stand-in for `none`. */
export type Phase = 'none' | 'lobby' | 'in_call' | 'unknown';

/** A device as Meet's own toggle shows it. `on` means Meet is set to send it. */
export type Device = 'on' | 'off' | 'unknown';

/** What one Meet tab shows. */
export interface Reading {
  phase: Phase;
  mic: Device;
  camera: Device;
}

/** Nothing going on. */
export const IDLE: Reading = { phase: 'none', mic: 'off', camera: 'off' };

/** The browser's merged state. `degraded` means Meet's page can probably no longer be read. */
export interface MeetingState extends Reading {
  health: 'ok' | 'degraded';
}

/** Both halves of a key, in base64. See src/background/sealed.ts. */
export interface KeyPair {
  /** Not a secret. Home Assistant knows this browser by it. */
  open: string;
  /** Never leaves the browser. */
  secret: string;
}

export interface Settings {
  /** Origin of Home Assistant in the invitation, such as `http://homeassistant.local:8123`, or empty when not connected. */
  haUrl: string;
  /** Where Home Assistant says that it can be reached away from home, or empty. Always https. */
  outsideUrl: string;
  /** What this browser is called in Home Assistant. */
  name: string;
  /** The open half of Home Assistant's own key, from when it connected. Empty when not connected. */
  homeKey: string;
  /**
   * What this browser proves itself with, or null before it first connects. Whoever has the secret half can fake these sensors
   * and nothing else. Kept after disconnecting, so that Home Assistant recognises this browser when it comes back.
   */
  key: KeyPair | null;
  /** Sending can be paused without losing the setup. */
  enabled: boolean;
  /** The user wants to see here what it would tell, without Home Assistant. Over when the browser closes or it connects. */
  trying: boolean;
}

/** What the link from Home Assistant holds. */
export interface Invitation {
  /** Where the page behind the link came from, as the browser says it. */
  origin: string;
  code: string;
}

/** What to do when the name is taken. */
export type NameChoice = 'replace' | 'keep-both';

export type SendReason = 'change' | 'heartbeat' | 'test';

/** What Home Assistant is told, sealed. `null` means unknown. See custom_components/mind_the_meeting/message.py. */
export interface HaPayload {
  reason: SendReason;
  phase: Phase;
  in_call: boolean | null;
  lobby: boolean | null;
  camera: boolean | null;
  mic: boolean | null;
  healthy: boolean;
  /** ISO 8601, UTC. */
  sent_at: string;
}

/**
 * What the integration answers. `app` tells it from something else at the same address, but anyone can say it. Only the box
 * proves that this Home Assistant answered, so `accepted` counts for nothing without one.
 */
export interface HaReply {
  app: 'mind_the_meeting';
  result:
    /** To the question who is there, with `key` and `challenge`. */
    | 'go-on'
    | 'accepted'
    /** The challenge is used or older than 10 seconds: the message was repeated, or the laptop slept in between. */
    | 'too-late'
    /** Not now, because Home Assistant is starting or Mind the Meeting is switched off in it. */
    | 'starting'
    /** One of the two is older than the other. */
    | 'not-understood'
    /** To a report: this browser is not, or no longer, known. */
    | 'removed'
    /** To a request to join. */
    | 'no-invitation'
    | 'taken';
  /** The open half of Home Assistant's key. */
  key?: string;
  /** Has to come back with the message, sealed, so that nobody can say it again later. */
  challenge?: string;
  /** What is only for the browser that asked, and proves who answered. */
  box?: string;
  /** From the box, after joining: the name it got, and the address away from home. */
  name?: string;
  outside?: string | null;
}

/** How the last attempt to reach Home Assistant went. */
export interface Delivery {
  status: 'never' | 'delivered' | 'failed';
  /** Epoch milliseconds of the last attempt, or null. */
  at: number | null;
  problem?: 'not-set-up' | Problem;
}

/**
 * Only `removed` is final. The browser keeps the reason for `no-answer` to itself: nobody was there, it took too long, the
 * certificate is not trusted, or something else than Mind the Meeting answered. Or it could not prove who it is.
 */
export type Problem = 'no-answer' | 'starting' | 'removed' | 'version';

/** How a request to be let in went. */
export type JoinAnswer =
  | { result: 'accepted'; name: string }
  | { result: 'taken' | 'no-invitation' | Exclude<Problem, 'removed'> };

export interface Status {
  state: MeetingState;
  delivery: Delivery;
  enabled: boolean;
  /** Whether it is connected to a Home Assistant. */
  configured: boolean;
  /** Not connected, but the user asked to see here what it would tell. Without either, nothing is read from Meet. */
  trying: boolean;
  /** False when the user or the browser keeps the extension out of Meet. Then `state` says nothing about new tabs. */
  meetAllowed: boolean;
}

// ---- Guided check -------------------------------------------------------------------------------------------------

export type CheckStep =
  'pre-join' | 'joined' | 'muted' | 'unmuted' | 'camera-off' | 'camera-on' | 'background' | 'left';

/** One thing that happened, with no page words, codes, names, URLs or device labels in it. */
export interface DiagEvent {
  /** Milliseconds since the check started. */
  t: number;
  source: 'reading' | 'page' | 'track' | 'connection' | 'headset' | 'step';
  name: string;
  detail?: Record<string, string | number | boolean | null>;
}

/** The signs that say where in a meeting the user is. Those with an underscore are icons, by Meet's name for them. */
export type PlaceSign =
  | 'exitHeading'
  | 'leaveButton'
  | 'leaveIcon'
  | 'closed_caption'
  | 'closed_caption_off'
  | 'chat'
  | 'computer_arrow_up'
  | 'present_to_all'
  | 'screen_share'
  | 'tile'
  /** A tile that counts as a person, and not as your own preview. */
  | 'person';

/** A button that is, or looks like, a microphone or camera toggle. */
export interface ToggleSigns {
  device: 'mic' | 'camera' | 'unknown';
  shown: boolean;
  /** Which of Meet's own markers it carries. */
  promo: boolean;
  jsname: boolean;
  muteButton: boolean;
  /** Its `data-is-muted`. */
  muted: 'true' | 'false' | 'other' | 'none';
  icon: 'on' | 'off' | 'mixed' | 'none';
  label: 'turn on' | 'turn off' | 'problem' | 'other' | 'none';
  warning: boolean;
  disabled: boolean;
  /** It has words beside its icon, as a device picker does. */
  words: boolean;
  /** It is in someone's tile or list row, where it does not count. */
  someones: boolean;
}

/** Everything the reader goes by, as one window of Meet showed it. Counts, booleans and words from a fixed list. */
export interface PageSigns {
  page: {
    window: 'tab' | 'floating';
    address: '/code' | '/meet/code' | 'other';
    width: number;
    hidden: boolean;
    /** How many icons there are in all. None means that icons are no longer found. */
    icons: number;
  };
  found: Record<PlaceSign, number>;
  /** How many of those found can be seen. */
  shown: Record<PlaceSign, number>;
  toggles: ToggleSigns[];
}

export interface StepResult {
  step: CheckStep;
  expected: Partial<Reading>;
  detected: Reading;
  matched: boolean;
  /** One for each Meet tab and its floating window, whether the step matched or not. Null for a tab without an answer. */
  signs: (PageSigns | null)[];
}

export interface DiagReport {
  version: 1;
  extensionVersion: string;
  /** Such as `Chrome 161`. */
  browser: string;
  startedAt: string;
  pretendHeadset: boolean;
  /** Whether the page hook was in any page. Without it, events say nothing about tracks, connections or a headset. */
  hooked: boolean;
  steps: StepResult[];
  events: DiagEvent[];
  /** How many events were dropped once the limit was reached. */
  dropped: number;
}

export interface DiagStatus {
  running: boolean;
  pretendHeadset: boolean;
  /** Whether a Meet page has loaded, with the page hook in it, since the check started. */
  hooked: boolean;
  steps: StepResult[];
  eventCount: number;
}

// ---- Messages (chrome.runtime.sendMessage) ------------------------------------------------------------------------

/** Meet tab or extension page to background. */
export type ToBackground =
  | { type: 'reading'; reading: Reading }
  | { type: 'get-status' }
  | { type: 'send-test' }
  /** Uses the invitation in `KEYS.invitation`. */
  | { type: 'join'; name: string; choice: NameChoice | null }
  | { type: 'diag-start'; pretendHeadset: boolean }
  | { type: 'diag-step'; step: CheckStep }
  | { type: 'diag-stop' }
  | { type: 'diag-status' }
  | { type: 'diag-report' }
  | { type: 'diag-clear' }
  | { type: 'diag-events'; events: Omit<DiagEvent, 't'>[] };

/** What the background answers, by message type. */
export interface Answers {
  reading: { ok: true };
  'get-status': Status;
  'send-test': Delivery;
  join: JoinAnswer;
  'diag-start': DiagStatus;
  'diag-step': StepResult;
  'diag-stop': DiagStatus;
  'diag-status': DiagStatus;
  'diag-report': DiagReport | null;
  'diag-clear': DiagStatus;
  'diag-events': { ok: true };
}

/**
 * Background to a Meet tab. The tab answers with a fresh `Reading`, or with `PageSigns[]`: only during a check. After `stop`
 * it reads nothing more.
 */
export type ToTab = { type: 'read-now' } | { type: 'read-signs' } | { type: 'stop' };

/** Background to any open extension page, when something changed. */
export type Broadcast = { type: 'status-changed'; status: Status };

/** Storage keys. Scripts in Meet's page cannot read either storage. */
export const KEYS = {
  // storage.local
  settings: 'settings',
  /** Set once the starting page has opened by itself. */
  welcomed: 'welcomed',
  diag: 'diag',
  /** What Home Assistant was last told, so that a call cut off by a crash can still be ended. In both storages. */
  outbox: 'outbox',
  // storage.session
  tabs: 'tabs',
  delivery: 'delivery',
  /** The link that was opened last, until it is used. */
  invitation: 'invitation',
  /** The address at which Home Assistant answered last. */
  route: 'route',
  /** Set once the Meet tabs that were already open have been read. */
  ready: 'ready',
  /** Whether Meet is read, once that is so in every tab. Null when tabs have to be looked at again. */
  reads: 'reads',
} as const;

// ---- Built file names, relative to the extension root ---------------------------------------------------------------

export const FILES = {
  content: 'content.js',
  diagHook: 'diag-hook.js',
  diagHookHeadset: 'diag-hook-headset.js',
  diagRelay: 'diag-relay.js',
  popup: 'popup.html',
  options: 'options.html',
  connect: 'connect.html',
  check: 'check.html',
} as const;

export const MEET_MATCH = 'https://meet.google.com/*';

/** What the pretend headset is called in Meet's settings. */
export const HEADSET_NAME = 'Mind the Meeting status listener';
