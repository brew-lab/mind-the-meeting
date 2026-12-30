/**
 * Reads a finished check for the question behind it: does anything in Meet, besides its buttons, change reliably when
 * you mute, turn the camera off, join or leave? If so, a later version could use it.
 */
import type { CheckStep, DiagEvent, DiagReport } from '../shared/contract';
import { t } from '../shared/words';
import type { ConnectionState } from './events';

type Subject = 'audio' | 'video' | 'call';

/** What each step changes. With Meet in the background nothing should change, so there is nothing to look for. */
const SUBJECT: Record<Exclude<CheckStep, 'background'>, Subject> = {
  'pre-join': 'call',
  joined: 'call',
  muted: 'audio',
  unmuted: 'audio',
  'camera-off': 'video',
  'camera-on': 'video',
  left: 'call',
};

/** One plain line for each step that changed something, and one about the pretend headset. */
export function summarize(report: DiagReport, nameOf: (step: CheckStep) => string): string[] {
  const { events, hooked } = report;
  // Without the hook nobody looked, which is not the same as finding nothing.
  const say = (found: () => string) => (hooked ? found() : t('signs_not_recorded'));
  const lines = report.steps.flatMap(({ step }) => {
    if (step === 'background') return [];
    const signals = () => {
      const [first, ...more] = signalsBefore(events, step, SUBJECT[step]);
      if (!first) return t('signs_none');
      return more.reduce((all, next) => t('signs_and', all, next), first);
    };
    return t('signs_line', nameOf(step), say(signals));
  });
  if (report.pretendHeadset)
    lines.push(
      t(
        'signs_headset',
        say(() => headsetUse(events)),
      ),
    );
  return lines;
}

/** What changed between the step before and this one: the user acts first and confirms afterwards. */
function signalsBefore(events: DiagEvent[], step: CheckStep, subject: Subject): string[] {
  const end = events.findLastIndex((event) => event.source === 'step' && event.name === step);
  if (end < 0) return [];
  const before = events.slice(0, end);
  const start = before.findLastIndex((event) => event.source === 'step') + 1;
  const signals = before.slice(start).flatMap((event) => describe(event, subject) ?? []);
  return [...new Set(signals)];
}

function describe({ source, name, detail = {} }: DiagEvent, subject: Subject): string | null {
  const what = `${source}/${name}`;
  if (subject === 'call') {
    if (what === 'connection/state') return t(`sign_connection_${detail.state as ConnectionState}`);
    if (what === 'connection/closed') return t('sign_connection_ended');
    if (what === 'connection/track-replaced') {
      // On joining, a connection from before gets something to send for the first time.
      if (detail.track === null) return t('sign_sender_empty');
      if (detail.was === null) return t('sign_sender_first');
    }
    if (what === 'headset/lights') return t(`sign_call_light_${detail.offHook ? 'on' : 'off'}`);
    return null;
  }
  if (subject === 'audio') {
    const sound = detail.path === 'microphone' ? 'mic' : 'sound';
    if (what === 'page/gain') return t(detail.silent ? 'sign_volume_down' : 'sign_volume_up');
    if (what === 'page/audio-linked') return t(`sign_${sound}_linked`);
    if (what === 'page/audio-unlinked') return t(`sign_${sound}_unlinked`);
    if (what === 'headset/lights') return t(`sign_mute_light_${detail.mute ? 'on' : 'off'}`);
  }
  // Other people's tracks change all the time, and say nothing about this user.
  if (detail.kind !== subject || detail.origin === 'remote') return null;
  const track = detail.sent ? 'sent' : 'unsent';
  if (what === 'track/enabled') return t(`sign_${track}_${detail.enabled ? 'on' : 'off'}`);
  if (what === 'track/stopped') return t(`sign_${track}_stopped`);
  if (what === 'track/ended') return t('sign_track_ended');
  if (what === 'track/captured') return t('sign_device_opened');
  if (what === 'connection/track-replaced')
    return t(detail.track === null ? 'sign_sender_empty' : 'sign_sender_new');
  return null;
}

function headsetUse(events: DiagEvent[]): string {
  const used = (name: string) =>
    events.some((event) => event.source === 'headset' && event.name === name);
  if (used('lights')) return t('sign_headset_lights');
  if (used('opened')) return t('sign_headset_opened');
  if (used('devices-listed') || used('device-asked')) return t('sign_headset_listed');
  return t('sign_headset_unseen');
}
