/** Watches the camera, microphone and screen being opened, and what happens to their tracks. */
import { ERRORS, type Report } from '../events';
import type { Book, Origin } from './book';
import { watch } from './wrap';

type ErrorName = (typeof ERRORS)[number];

function errorName(error: unknown): ErrorName {
  const name = (error as Error | null)?.name;
  return ERRORS.find((known) => known === name) ?? 'other';
}

/** Whether the page asked for this kind. Reads plain properties only, so no getter of the page runs twice. */
function asksFor(constraints: unknown, kind: 'audio' | 'video'): boolean {
  if (typeof constraints !== 'object' || constraints === null) return false;
  return Boolean(Object.getOwnPropertyDescriptor(constraints, kind)?.value);
}

export function watchCapture(report: Report, book: Book): void {
  const captured = (origin: Origin) => (stream: MediaStream) => {
    for (const track of stream.getTracks()) report('track', 'captured', book.add(track, origin));
  };

  watch(MediaDevices.prototype, 'getUserMedia', 'value', (_devices, [constraints]) => {
    report('page', 'capture-asked', {
      audio: asksFor(constraints, 'audio'),
      video: asksFor(constraints, 'video'),
    });
    return {
      resolved: captured('capture'),
      rejected: (error) => report('page', 'capture-refused', { error: errorName(error) }),
    };
  });

  watch(MediaDevices.prototype, 'getDisplayMedia', 'value', () => {
    report('page', 'screen-asked', {});
    return {
      resolved: captured('screen'),
      rejected: (error) => report('page', 'screen-refused', { error: errorName(error) }),
    };
  });
}

export function watchTracks(report: Report, book: Book): void {
  watch(MediaStreamTrack.prototype, 'enabled', 'set', (track: MediaStreamTrack) => {
    const before = track.enabled;
    return {
      returned() {
        const { enabled } = track;
        if (enabled === before) return;
        report('track', 'enabled', { ...book.describe(track), sent: book.isSent(track), enabled });
      },
    };
  });

  watch(MediaStreamTrack.prototype, 'stop', 'value', (track: MediaStreamTrack) => {
    if (track.readyState !== 'live') return;
    const sent = book.isSent(track);
    return { returned: () => report('track', 'stopped', { ...book.describe(track), sent }) };
  });

  watch(MediaStreamTrack.prototype, 'clone', 'value', (track: MediaStreamTrack) => ({
    returned(copy: MediaStreamTrack) {
      const { track: from, origin } = book.describe(track);
      report('track', 'cloned', { ...book.add(copy, origin), from });
    },
  }));
}
