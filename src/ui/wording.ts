/** The words the pages show. Kept apart from the pages so they can be tested. */
import type {
  Delivery,
  Device,
  JoinAnswer,
  OnAirState,
  Phase,
  Problem,
  Status,
} from '../shared/contract';

export interface DeviceView {
  device: Device;
  /** Meet is sending it to other people right now. The only thing that lights the lamp. */
  live: boolean;
  text: string;
}

export interface StateView {
  title: string;
  detail: string;
  camera: DeviceView;
  mic: DeviceView;
}

export const CANNOT_READ = "Meet's page has changed, so OnAir can't read it reliably.";

const TITLES: Record<Phase, string> = {
  none: 'Not in a call',
  lobby: 'In the lobby',
  in_call: 'In a call',
  unknown: "Can't tell",
};

export const NO_ACCESS = "Your browser doesn't let OnAir read Google Meet.";

export function describeStatus({ state, meetAllowed }: Status): StateView {
  // Nothing was found, but nobody could look. A call that was already being read goes on being read.
  if (!meetAllowed && state.phase === 'none')
    return {
      ...describeState({ phase: 'unknown', mic: 'unknown', camera: 'unknown', health: 'ok' }),
      detail: NO_ACCESS,
    };
  return describeState(state);
}

export function describeState(state: OnAirState): StateView {
  return {
    title: TITLES[state.phase],
    detail: detail(state),
    camera: describeDevice(state.phase, state.camera),
    mic: describeDevice(state.phase, state.mic),
  };
}

function detail({ phase, health }: OnAirState): string {
  if (health === 'degraded') return CANNOT_READ;
  if (phase === 'lobby') return "You haven't joined yet.";
  if (phase === 'unknown') return "OnAir can't see whether you're in a call.";
  return '';
}

function describeDevice(phase: Phase, device: Device): DeviceView {
  return { device, live: phase === 'in_call' && device === 'on', text: deviceText(phase, device) };
}

function deviceText(phase: Phase, device: Device): string {
  if (device === 'unknown') return "Can't tell";
  // In the lobby the toggle is only the setting you would join with.
  if (phase === 'lobby') return device === 'on' ? 'Will be on' : 'Will be off';
  return device === 'on' ? 'On' : 'Off';
}

/** Each says in one sentence what is wrong and what to do. */
const PROBLEMS: Record<Problem, string> = {
  'no-answer':
    "Home Assistant doesn't answer for OnAir, so check that it's running, that this computer can open it, and that OnAir is still added there.",
  starting:
    'Home Assistant is still starting, or OnAir is switched off in it, so wait a minute or look there.',
  removed:
    'Home Assistant no longer knows this browser, so ask for a new invitation to connect it again.',
  version:
    "Home Assistant's OnAir integration and this extension don't understand each other, so update both.",
};

/** One plain sentence on how the last attempt went and, when it failed, what to do. */
export function describeDelivery({ status, problem }: Delivery): string {
  if (status === 'never') return 'Nothing sent to Home Assistant yet.';
  if (status === 'delivered') return 'Home Assistant is up to date.';
  if (problem === 'not-set-up' || !problem)
    return "OnAir isn't connected to Home Assistant yet, so connect it in Settings.";
  return PROBLEMS[problem];
}

/** The same for a test. */
export function describeTest(delivery: Delivery, haUrl: string): string {
  if (delivery.status === 'delivered') return 'It works. Home Assistant got the test.';
  return describeDelivery(delivery) + suspicion(delivery.problem, haUrl);
}

/** Why connecting did not work. A name that is taken is a question, and not a problem. */
export function describeRefusal(
  result: Exclude<JoinAnswer['result'], 'accepted' | 'taken'>,
  origin: string,
): string {
  if (result === 'no-invitation')
    return 'This invitation no longer works. Ask whoever looks after Home Assistant for a new one: they find it there under Devices & services, OnAir, "Connect or invite".';
  return PROBLEMS[result] + suspicion(result, origin);
}

/** The browser does not say why a connection failed, but with https there is one more suspect. */
function suspicion(problem: string | undefined, address: string): string {
  if (problem !== 'no-answer' || !address.startsWith('https:')) return '';
  return " If your browser warns about this address's certificate, OnAir can't use it, even after you accepted the warning. Use an address with a valid certificate, or your http address at home.";
}

/** `at` as people say it. Both are epoch milliseconds. */
export function timeAgo(at: number, now: number): string {
  const seconds = Math.max(0, Math.floor((now - at) / 1000));
  if (seconds < 10) return 'just now';
  if (seconds < 60) return `${seconds} seconds ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return minutes === 1 ? '1 minute ago' : `${minutes} minutes ago`;
  const sameDay = new Date(at).toDateString() === new Date(now).toDateString();
  return sameDay ? `at ${clock(at)}` : `on ${day(at)} at ${clock(at)}`;
}

/** The time of day, the way this computer writes it. */
export function clock(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/** The day here, such as `2026-12-29`. `toISOString` would give the day in Greenwich. */
export function isoDay(date: Date): string {
  const two = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

function day(at: number): string {
  return new Date(at).toLocaleDateString('en', { day: 'numeric', month: 'long' });
}
