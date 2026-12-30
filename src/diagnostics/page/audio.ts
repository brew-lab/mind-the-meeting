/**
 * Watches the two ways to mute inside a WebAudio graph: turning a volume to zero, and pulling a plug. Meet runs the
 * microphone through such a graph, so muting may never touch the microphone's own track.
 */
import type { Report } from '../events';
import type { Book } from './book';
import { numbering } from './book';
import { watch } from './wrap';

/** Volumes that fade to "nothing" often stop just above zero. */
const SILENT = 0.001;
/** A volume that keeps going up and down is an effect, not a mute button. */
const MOST_PER_GAIN = 40;

export function watchAudio(report: Report, book: Book): void {
  watchGains(report);
  watchPlugs(report, book);
}

function watchGains(report: Report): void {
  const numberOf = numbering();
  const gains = new WeakMap<AudioParam, { silent: boolean; reports: number }>();

  // All parameters share one class. Reading `node.gain` is the page's only way to one that is a volume.
  watch(GainNode.prototype, 'gain', 'get', () => ({
    returned(gain: AudioParam) {
      if (!gains.has(gain)) gains.set(gain, { silent: gain.value < SILENT, reports: 0 });
    },
  }));

  const changed = (gain: AudioParam, [target]: unknown[]) => ({
    returned() {
      const known = gains.get(gain);
      if (!known || typeof target !== 'number') return;
      const silent = target < SILENT;
      if (silent === known.silent) return;
      known.silent = silent;
      if (++known.reports > MOST_PER_GAIN) return;
      report('page', 'gain', { gain: numberOf(gain), silent });
    },
  });
  watch(AudioParam.prototype, 'value', 'set', changed);
  watch(AudioParam.prototype, 'setValueAtTime', 'value', changed);
  watch(AudioParam.prototype, 'linearRampToValueAtTime', 'value', changed);
  watch(AudioParam.prototype, 'exponentialRampToValueAtTime', 'value', changed);
  watch(AudioParam.prototype, 'setTargetAtTime', 'value', changed);
}

function watchPlugs(report: Report, book: Book): void {
  /** Nodes that were connected to an output the page can send. */
  const feedsOutput = new WeakSet<AudioNode>();

  function pathOf(node: AudioNode): 'microphone' | 'sent-audio' | null {
    if (feedsOutput.has(node)) return 'sent-audio';
    if (!(node instanceof MediaStreamAudioSourceNode)) return null;
    const [track] = node.mediaStream.getAudioTracks();
    return track && book.describe(track).origin === 'capture' ? 'microphone' : null;
  }

  watch(AudioNode.prototype, 'connect', 'value', (node: AudioNode, [to]) => ({
    returned() {
      if (to instanceof MediaStreamAudioDestinationNode) feedsOutput.add(node);
      const path = pathOf(node);
      if (path) report('page', 'audio-linked', { path });
    },
  }));

  watch(AudioNode.prototype, 'disconnect', 'value', (node: AudioNode) => ({
    returned() {
      const path = pathOf(node);
      if (path) report('page', 'audio-unlinked', { path });
    },
  }));
}
