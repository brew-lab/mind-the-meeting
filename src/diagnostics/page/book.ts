/** Remembers tracks, connections and senders by number, so that reports never need a real id. */
import type { Report } from '../events';

export type Origin = 'capture' | 'screen' | 'remote' | 'made-by-page';

interface KnownTrack {
  number: number;
  origin: Origin;
}

/** Counts objects from 1, without keeping them alive. */
export function numbering(): (object: object) => number {
  const numbers = new WeakMap<object, number>();
  let last = 0;
  return (object) => {
    const number = numbers.get(object) ?? ++last;
    numbers.set(object, number);
    return number;
  };
}

export function createBook(report: Report) {
  const tracks = new WeakMap<MediaStreamTrack, KnownTrack>();
  const trackNumber = numbering();
  const senderNumber = numbering();
  const connectionNumber = numbering();
  let connections: WeakRef<RTCPeerConnection>[] = [];

  function open(): RTCPeerConnection[] {
    const alive = connections.flatMap((ref) => ref.deref() ?? []);
    const usable = alive.filter((connection) => connection.signalingState !== 'closed');
    connections = connections.filter((ref) => usable.includes(ref.deref()!));
    return usable;
  }

  const isRemote = (track: MediaStreamTrack): boolean =>
    open().some((connection) => connection.getReceivers().some((r) => r.track === track));

  function describe(track: MediaStreamTrack) {
    let known = tracks.get(track);
    if (!known) {
      const origin = isRemote(track) ? 'remote' : 'made-by-page';
      known = { number: trackNumber(track), origin };
      tracks.set(track, known);
    }
    return {
      track: known.number,
      kind: track.kind as 'audio' | 'video',
      origin: known.origin,
    };
  }

  return {
    describe,

    /** Takes note of a track whose origin is known, and reports when the browser ends it. */
    add(track: MediaStreamTrack, origin: Origin) {
      tracks.set(track, { number: trackNumber(track), origin });
      track.addEventListener('ended', () => report('track', 'ended', describe(track)));
      return describe(track);
    },

    isSent: (track: MediaStreamTrack): boolean =>
      open().some((connection) => connection.getSenders().some((s) => s.track === track)),

    addConnection(connection: RTCPeerConnection): number {
      connections.push(new WeakRef(connection));
      return connectionNumber(connection);
    },

    connectionNumber,
    senderNumber,

    /** The open connection a sender belongs to, and what kind of media it is for. */
    whereIs(sender: RTCRtpSender) {
      for (const connection of open()) {
        const transceiver = connection.getTransceivers().find((t) => t.sender === sender);
        if (transceiver)
          return {
            connection: connectionNumber(connection),
            kind: transceiver.receiver.track.kind as 'audio' | 'video',
          };
      }
      return { connection: null, kind: 'unknown' as const };
    },
  };
}

export type Book = ReturnType<typeof createBook>;
