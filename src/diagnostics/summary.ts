/**
 * Reads a finished check for the question behind it: does anything in Meet, besides its buttons, change reliably when
 * you mute, turn the camera off, join or leave? If so, a later version could use it.
 */
import type { CheckStep, DiagEvent, DiagReport } from '../shared/contract';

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
  const say = (found: () => string) => (hooked ? found() : 'not recorded');
  const lines = report.steps.flatMap(({ step }) => {
    if (step === 'background') return [];
    const signals = () =>
      signalsBefore(events, step, SUBJECT[step]).join('; ') || 'no sign of it besides the buttons';
    return `${nameOf(step)}: ${say(signals)}`;
  });
  if (report.pretendHeadset) lines.push(`Pretend headset: ${say(() => headsetUse(events))}`);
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
    if (what === 'connection/state') return `a connection became ${detail.state}`;
    if (what === 'connection/closed') return 'a connection was closed';
    if (what === 'connection/track-replaced') {
      // On joining, a connection from before gets something to send for the first time.
      if (detail.track === null) return 'a sender was given nothing to send';
      if (detail.was === null) return 'a sender that had nothing got a track';
    }
    if (what === 'headset/lights')
      return `the headset's call light was set ${detail.offHook ? 'on' : 'off'}`;
    return null;
  }

  if (subject === 'audio') {
    if (what === 'page/gain')
      return detail.silent ? 'a volume went to zero' : 'a volume came up from zero';
    if (what === 'page/audio-linked') return `the ${pathName(detail.path)} was connected`;
    if (what === 'page/audio-unlinked') return `the ${pathName(detail.path)} was disconnected`;
    if (what === 'headset/lights')
      return `the headset's mute light was set ${detail.mute ? 'on' : 'off'}`;
  }

  // Other people's tracks change all the time, and say nothing about this user.
  if (detail.kind !== subject || detail.origin === 'remote') return null;
  const track = detail.sent ? 'the sent track' : 'a track that is not sent';
  if (what === 'track/enabled') return `${track} was switched ${detail.enabled ? 'on' : 'off'}`;
  if (what === 'track/stopped') return `${track} was stopped`;
  if (what === 'track/ended') return 'a track was ended by the browser';
  if (what === 'track/captured') return 'the device was opened';
  if (what === 'connection/track-replaced')
    return detail.track === null
      ? 'a sender was given nothing to send'
      : 'a sender got a new track';
  return null;
}

const pathName = (path: unknown): string =>
  path === 'microphone' ? "microphone's sound" : 'sound that is sent';

function headsetUse(events: DiagEvent[]): string {
  const used = (name: string) =>
    events.some((event) => event.source === 'headset' && event.name === name);
  if (used('lights')) return 'Meet used its lights';
  if (used('opened')) return 'Meet opened it, but never used its lights';
  if (used('devices-listed') || used('device-asked'))
    return 'Meet looked for headsets, but did not open it';
  return 'Meet never looked for one';
}
