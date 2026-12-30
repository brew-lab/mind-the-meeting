/**
 * Real capture and a real connection, from Chromium's synthetic devices to itself. Shaped like what is reported of Meet:
 * the devices and a connection are open before joining, and the microphone goes through WebAudio on its way out.
 */
import type { Plumbing } from './look';

/** Running totals of what leaves the page, so a test can see whether muting really mutes. */
export interface Sent {
  connection: RTCPeerConnectionState;
  audioPackets: number;
  /** Zero growth means silence is being sent. */
  audioEnergy: number;
  videoFrames: number;
}

export interface Media {
  setMic(on: boolean): Promise<void>;
  setCamera(on: boolean): Promise<void>;
  /** Starts sending, as on joining. */
  join(): Promise<void>;
  leave(): Promise<void>;
  sent(): Promise<Sent>;
}

const VIDEO = { width: 160, height: 120, frameRate: 10 };

export async function startMedia(plumbing: Plumbing, mic: boolean, camera: boolean) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: VIDEO });
  for (const track of stream.getTracks())
    if (!track.label.toLowerCase().includes('fake')) {
      stream.getTracks().forEach((each) => each.stop());
      throw new Error(
        'The pretend Meet was given a real device. Start the browser with fake ones.',
      );
    }

  const [microphone] = stream.getAudioTracks();
  let [picture] = stream.getVideoTracks();
  const audio = new AudioContext();
  const volume = audio.createGain();
  const output = audio.createMediaStreamDestination();
  audio.createMediaStreamSource(stream).connect(volume).connect(output);
  const [voice] = output.stream.getAudioTracks();
  if (!microphone || !picture || !voice) throw new Error('No synthetic devices');

  let connections = await connect();
  let senders: { audio: RTCRtpSender; video: RTCRtpSender } | undefined;

  const media: Media = {
    async setMic(on) {
      mic = on;
      if (plumbing.muteBy === 'enabled') microphone.enabled = on;
      if (plumbing.muteBy === 'gain') volume.gain.value = on ? 1 : 0;
      if (plumbing.muteBy === 'replace-track') await senders?.audio.replaceTrack(on ? voice : null);
    },
    async setCamera(on) {
      camera = on;
      if (plumbing.cameraOffBy === 'enabled' && picture) picture.enabled = on;
      if (plumbing.cameraOffBy === 'replace-track')
        await senders?.video.replaceTrack(on ? (picture ?? null) : null);
      if (plumbing.cameraOffBy === 'stop') {
        if (on && !picture) {
          const again = await navigator.mediaDevices.getUserMedia({ video: VIDEO });
          picture = again.getVideoTracks()[0];
          await senders?.video.replaceTrack(picture ?? null);
        } else if (!on && picture) {
          await senders?.video.replaceTrack(null);
          picture.stop();
          picture = undefined;
        }
      }
    },
    async join() {
      if (connections.here.connectionState === 'closed') connections = await connect();
      senders = {
        audio: connections.here.addTransceiver('audio', { direction: 'sendonly' }).sender,
        video: connections.here.addTransceiver('video', { direction: 'sendonly' }).sender,
      };
      await negotiate(connections);
      await senders.audio.replaceTrack(voice);
      if (picture) await senders.video.replaceTrack(picture);
      await media.setMic(mic);
      await media.setCamera(camera);
    },
    async leave() {
      senders = undefined;
      connections.here.close();
      connections.there.close();
    },
    async sent() {
      const total: Sent = {
        connection: connections.here.connectionState,
        audioPackets: 0,
        audioEnergy: 0,
        videoFrames: 0,
      };
      for (const entry of (await connections.here.getStats()).values()) {
        if (entry.type === 'outbound-rtp' && entry.kind === 'audio')
          total.audioPackets += entry.packetsSent;
        if (entry.type === 'outbound-rtp' && entry.kind === 'video')
          total.videoFrames += entry.framesSent ?? 0;
        if (entry.type === 'media-source' && entry.kind === 'audio')
          total.audioEnergy += entry.totalAudioEnergy ?? 0;
      }
      return total;
    },
  };
  await media.setMic(mic);
  await media.setCamera(camera);
  return media;
}

interface Connections {
  here: RTCPeerConnection;
  there: RTCPeerConnection;
}

/** Connects the page to itself, with only a data channel until the call is joined. */
async function connect(): Promise<Connections> {
  const pair = { here: new RTCPeerConnection(), there: new RTCPeerConnection() };
  pair.here.onicecandidate = ({ candidate }) =>
    void pair.there.addIceCandidate(candidate ?? undefined);
  pair.there.onicecandidate = ({ candidate }) =>
    void pair.here.addIceCandidate(candidate ?? undefined);
  pair.here.createDataChannel('collections');
  await negotiate(pair);
  return pair;
}

async function negotiate({ here, there }: Connections) {
  await here.setLocalDescription();
  if (here.localDescription) await there.setRemoteDescription(here.localDescription);
  await there.setLocalDescription();
  if (there.localDescription) await here.setRemoteDescription(there.localDescription);
}
