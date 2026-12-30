/** What the pretend Meet shows, and in which of Meet's known or feared variations it shows it. */

export type Screen =
  | 'landing'
  | 'pre-join'
  | 'waiting' // asked to join, not let in yet
  | 'in-call'
  | 'reconnecting' // in the call, but without a connection for 10 seconds
  | 'left'
  | 'removed'
  | 'cant-join';

export type Language = 'en' | 'de' | 'ja';

export type ToggleName = 'mic' | 'camera';

export interface ToggleLook {
  on: boolean;
  /**
   * `warning`: works, but Meet shows its warning sign. `broken`: blocked, missing or failed; Meet can still say
   * `data-is-muted="false"`. `locked`: disabled, with a message of its own as the label.
   */
  trouble: 'none' | 'warning' | 'broken' | 'locked';
}

/** Attributes that Meet sets only in some renderings, or that may go away. */
export type Attribute =
  | 'data-promo-anchor-id'
  | 'data-is-muted'
  | 'data-mute-button'
  | 'data-participant-id'
  | 'jsname'
  | 'aria-label';

export interface Look {
  screen: Screen;
  language: Language;
  mic: ToggleLook;
  camera: ToggleLook;
  /** Your own name, on your own tile. */
  you: string;
  /** Names of the others in the call. */
  others: string[];
  /** The meeting's name, also shown in the tab's title. */
  title: string;
  chat: string[];
  /** The list of participants, with a microphone button for each of them. */
  peoplePanel: boolean;
  captions: boolean;
  without: Attribute[];
  /** False draws the two toggles with pictures instead of icon names. */
  toggleIconNames: boolean;
  /** A second pair of toggles that says the opposite: hidden with CSS, or in plain sight. */
  duplicates: 'none' | 'hidden' | 'visible';
  /** A Meet that has been redesigned beyond recognition. */
  redesigned: boolean;
}

export const DEFAULT_LOOK: Look = {
  screen: 'pre-join',
  language: 'en',
  mic: { on: true, trouble: 'none' },
  camera: { on: true, trouble: 'none' },
  you: 'Wilhelmina Featherstone',
  others: [],
  title: 'Quarterly turnip planning',
  chat: [],
  peoplePanel: false,
  captions: false,
  // Known from other people's notes, but not there on the real call that was checked.
  without: ['data-mute-button'],
  toggleIconNames: true,
  duplicates: 'none',
  redesigned: false,
};

/** How Meet does things underneath. Nobody knows which of these is true, so tests try them all. */
export interface Plumbing {
  /** False skips the microphone, camera and connections altogether. */
  media: boolean;
  /** Mute by `track.enabled`, by taking the track off the connection, or by turning WebAudio down. */
  muteBy: 'enabled' | 'replace-track' | 'gain';
  /** Camera off by `track.enabled`, by taking the track off the connection, or by stopping the camera. */
  cameraOffBy: 'enabled' | 'replace-track' | 'stop';
}

export const DEFAULT_PLUMBING: Plumbing = {
  media: false,
  muteBy: 'enabled',
  cameraOffBy: 'stop',
};

/** What is embedded in the served page. */
export interface PageOptions {
  look: Partial<Look>;
  plumbing: Partial<Plumbing>;
}
