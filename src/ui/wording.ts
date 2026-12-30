/** Which words the pages show. Kept apart from the pages so they can be tested. */
import type {
  Delivery,
  Device,
  JoinAnswer,
  MeetingState,
  Problem,
  Status,
} from '../shared/contract';
import { language, sentences, t, type Plain } from '../shared/words';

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

export function describeStatus({ state, meetAllowed }: Status): StateView {
  // Nothing was found, but nobody could look. A call that was already being read goes on being read.
  if (!meetAllowed && state.phase === 'none')
    return {
      ...describeState({ phase: 'unknown', mic: 'unknown', camera: 'unknown', health: 'ok' }),
      detail: t('detail_no_access'),
    };
  return describeState(state);
}

export function describeState(state: MeetingState): StateView {
  return {
    title: t(`state_${state.phase}`),
    detail: detail(state),
    camera: describeDevice('camera', state),
    mic: describeDevice('mic', state),
  };
}

function detail({ phase, health }: MeetingState): string {
  if (health === 'degraded') return t('detail_unreadable');
  if (phase === 'lobby') return t('detail_lobby');
  if (phase === 'unknown') return t('detail_unknown');
  return '';
}

function describeDevice(name: 'camera' | 'mic', state: MeetingState): DeviceView {
  const { phase, [name]: device } = state;
  return { device, live: phase === 'in_call' && device === 'on', text: deviceText(name, state) };
}

/** Other languages have another word for "on" with a camera than with a microphone, so each has its own texts. */
function deviceText(name: 'camera' | 'mic', { phase, [name]: device }: MeetingState): string {
  if (device === 'unknown') return t(`device_${name}_unknown`);
  // In the lobby the toggle is only the setting you would join with.
  return phase === 'lobby' ? t(`device_${name}_will_be_${device}`) : t(`device_${name}_${device}`);
}

/** Each says in one sentence what is wrong and what to do. */
const PROBLEMS: Record<Problem, Plain> = {
  'no-answer': 'problem_no_answer',
  starting: 'problem_starting',
  removed: 'problem_removed',
  version: 'problem_version',
};

/** One plain sentence on how the last attempt went and, when it failed, what to do. */
export function describeDelivery({ status, problem }: Delivery): string {
  if (status === 'never') return t('delivery_never');
  if (status === 'delivered') return t('delivery_up_to_date');
  if (problem === 'not-set-up' || !problem) return t('delivery_not_set_up');
  return t(PROBLEMS[problem]);
}

/** The same for a test. */
export function describeTest(delivery: Delivery, haUrl: string): string {
  if (delivery.status === 'delivered') return t('test_works');
  return sentences(describeDelivery(delivery), suspicion(delivery.problem, haUrl));
}

/** Why connecting did not work. A name that is taken is a question, and not a problem. */
export function describeRefusal(
  result: Exclude<JoinAnswer['result'], 'accepted' | 'taken'>,
  origin: string,
): string {
  if (result === 'no-invitation') return t('problem_invitation');
  return sentences(t(PROBLEMS[result]), suspicion(result, origin));
}

/** The browser does not say why a connection failed, but with https there is one more suspect. */
function suspicion(problem: string | undefined, address: string): string {
  return problem === 'no-answer' && address.startsWith('https:') ? t('problem_certificate') : '';
}

/** When Home Assistant was `updated`, or was last `tried`, as a sentence. Both times are epoch milliseconds. */
export function sayWhen(what: 'updated' | 'tried', at: number, now: number): string {
  const seconds = Math.max(0, Math.floor((now - at) / 1000));
  if (seconds < 10) return t(`last_${what}_now`);
  if (seconds < 60) return t(`last_${what}_ago`, ago(seconds, 'second'));
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return t(`last_${what}_ago`, ago(minutes, 'minute'));
  const sameDay = new Date(at).toDateString() === new Date(now).toDateString();
  return sameDay ? t(`last_${what}_at`, clock(at)) : t(`last_${what}_on`, day(at), clock(at));
}

function ago(number: number, unit: 'second' | 'minute'): string {
  return new Intl.RelativeTimeFormat(language()).format(-number, unit);
}

/** The time of day, with 12 or 24 hours as this browser has it, also when its language is not that of the texts. */
function clock(at: number): string {
  const inBrowser = new Intl.DateTimeFormat(chrome.i18n.getUILanguage(), { hour: 'numeric' });
  const { hourCycle } = inBrowser.resolvedOptions();
  const style = { hour: 'numeric', minute: '2-digit', hourCycle } as const;
  return new Intl.DateTimeFormat(language(), style).format(at);
}

function day(at: number): string {
  return new Intl.DateTimeFormat(language(), { day: 'numeric', month: 'long' }).format(at);
}

/** The day here, such as `2026-12-29`. `toISOString` would give the day in Greenwich. */
export function isoDay(date: Date): string {
  const two = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}
