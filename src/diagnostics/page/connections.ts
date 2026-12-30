/** Watches peer connections come, go and change what they send. */
import type { Report } from '../events';
import type { Book } from './book';
import { quietly, watch } from './wrap';

export function watchConnections(report: Report, book: Book): void {
  function created(connection: RTCPeerConnection): void {
    const number = book.addConnection(connection);
    report('connection', 'created', { connection: number });
    connection.addEventListener('connectionstatechange', () =>
      report('connection', 'state', { connection: number, state: connection.connectionState }),
    );
  }

  const Original = window.RTCPeerConnection;
  const Watched: typeof RTCPeerConnection = new Proxy(Original, {
    construct(target, args, newTarget) {
      const connection = Reflect.construct(
        target,
        args,
        newTarget === Watched ? target : newTarget,
      );
      quietly(() => created(connection));
      return connection;
    },
  });

  // Everything that led to the original leads to the watched one, so that they still compare equal.
  const swap = (owner: object, name: string): void => {
    const property = Object.getOwnPropertyDescriptor(owner, name);
    if (property?.value === Original)
      Object.defineProperty(owner, name, { ...property, value: Watched });
  };
  swap(window, 'RTCPeerConnection');
  swap(window, 'webkitRTCPeerConnection');
  swap(Original.prototype, 'constructor');

  watch(Original.prototype, 'close', 'value', (connection: RTCPeerConnection) => {
    if (connection.signalingState === 'closed') return;
    return {
      returned: () =>
        report('connection', 'closed', { connection: book.connectionNumber(connection) }),
    };
  });

  watch(RTCRtpSender.prototype, 'replaceTrack', 'value', (sender: RTCRtpSender, [track]) => {
    const was = sender.track && book.describe(sender.track).track;
    const now = track instanceof MediaStreamTrack ? book.describe(track).track : null;
    return {
      resolved: () =>
        report('connection', 'track-replaced', {
          ...book.whereIs(sender),
          sender: book.senderNumber(sender),
          track: now,
          was,
        }),
    };
  });
}
