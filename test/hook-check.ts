/**
 * Proves in a real Chromium that the page hook changes nothing for the page and reports what happened.
 *
 *   bun run test:hook
 *
 * Runs one script on a stand-in page three times (no hook, hook, hook with the pretend headset) with synthetic devices
 * and a real two-ended call, and compares everything the page could notice. The stand-in is served from memory under
 * Meet's address, so that the real registration is used. Nothing is requested from the network.
 */
import { chromium, type Page, type Worker } from '@playwright/test';
import { deepStrictEqual } from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DiagReport } from '../src/shared/contract';
import type { createRecorder } from '../src/diagnostics/recorder';

// A global of the background script below, for the functions that run in it.
declare const recorder: ReturnType<typeof createRecorder>;

const DIAGNOSTICS = join(import.meta.dir, '../src/diagnostics');
const ADDRESS = 'https://meet.google.com/aaa-bbbb-ccc';

// The first script of the page looks for traces of the hook, as hostile or merely curious page code could.
const PAGE = `<!doctype html><title>Stand-in</title><script>
  window.seen = [];
  for (const type of ['message', 'meeting-diagnostics-offer', 'meeting-diagnostics-ask'])
    addEventListener(type, () => seen.push(type), true);
  dispatchEvent(new Event('meeting-diagnostics-ask'));
  window.unhandled = [];
  addEventListener('unhandledrejection', (event) => {
    event.preventDefault();
    unhandled.push(event.reason.name);
  });
</script>`;

const folder = await mkdtemp(join(process.env.TMPDIR ?? tmpdir(), 'meeting-diagnostics-'));

async function buildExtension(): Promise<void> {
  const background = join(folder, 'background.ts');
  await Bun.write(
    background,
    `import { createRecorder } from ${JSON.stringify(join(DIAGNOSTICS, 'recorder.ts'))};
     const recorder = (globalThis.recorder = createRecorder());
     chrome.runtime.onMessage.addListener((message, _sender, answer) => {
       if (message.type === 'diag-events') recorder.add(message.events).then(() => answer({ ok: true }));
       return true;
     });`,
  );
  const entries = {
    'background.js': background,
    'diag-hook.js': join(DIAGNOSTICS, 'hook.ts'),
    'diag-hook-headset.js': join(DIAGNOSTICS, 'hook-headset.ts'),
    'diag-relay.js': join(DIAGNOSTICS, 'relay.ts'),
  };
  for (const [name, entry] of Object.entries(entries)) {
    const built = await Bun.build({ entrypoints: [entry], target: 'browser', format: 'iife' });
    await Bun.write(join(folder, name), built.outputs[0]!);
  }
  await Bun.write(
    join(folder, 'manifest.json'),
    JSON.stringify({
      manifest_version: 3,
      name: 'Diagnostics check',
      version: '1.2.3',
      permissions: ['storage', 'scripting'],
      host_permissions: ['https://meet.google.com/*'],
      background: { service_worker: 'background.js' },
    }),
  );
}

/** Runs in the page: uses everything the hook watches, and returns all the page can tell about it. */
async function scenario() {
  const seen: Record<string, unknown> = {};
  const failure = async (work: () => unknown): Promise<string> => {
    try {
      await work();
      return 'no error';
    } catch (error) {
      return `${(error as Error).constructor.name} ${(error as Error).name}: ${(error as Error).message}`;
    }
  };
  /** Whether it throws at once or gives a rejected promise is a difference too. */
  const throwsAtOnce = (work: () => unknown): boolean => {
    try {
      void Promise.resolve(work()).catch(() => {});
      return false;
    } catch {
      return true;
    }
  };
  const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
  const w = window as any;

  const shape = (owner: any, name: string) => {
    const { value, get, set, ...flags } = Object.getOwnPropertyDescriptor(owner, name)!;
    return [value, get, set]
      .map((f) => f && [f.name, f.length, typeof f, Object.keys(f)])
      .concat([flags as any]);
  };
  seen.shapes = [
    shape(MediaDevices.prototype, 'getUserMedia'),
    shape(MediaDevices.prototype, 'getDisplayMedia'),
    shape(MediaStreamTrack.prototype, 'enabled'),
    shape(MediaStreamTrack.prototype, 'stop'),
    shape(MediaStreamTrack.prototype, 'clone'),
    shape(RTCRtpSender.prototype, 'replaceTrack'),
    shape(RTCPeerConnection.prototype, 'close'),
    shape(RTCPeerConnection.prototype, 'constructor'),
    shape(window, 'RTCPeerConnection'),
    shape(window, 'webkitRTCPeerConnection'),
    shape(GainNode.prototype, 'gain'),
    shape(AudioParam.prototype, 'value'),
    shape(AudioNode.prototype, 'connect'),
    shape(w.HID.prototype, 'getDevices'),
    shape(w.HID.prototype, 'requestDevice'),
  ];
  seen.globals = Object.getOwnPropertyNames(window).sort();
  seen.nativeCode = /\[native code\]/.test(Function.prototype.toString.call(RTCPeerConnection));

  class Sub extends RTCPeerConnection {
    extra = 1;
  }
  const sub = new Sub();
  const plain = new RTCPeerConnection();
  seen.classes = [
    sub instanceof Sub,
    sub instanceof RTCPeerConnection,
    sub.constructor === Sub,
    plain.constructor === RTCPeerConnection,
    Object.getPrototypeOf(plain) === RTCPeerConnection.prototype,
    w.webkitRTCPeerConnection === RTCPeerConnection,
    Object.prototype.toString.call(plain),
    (await RTCPeerConnection.generateCertificate({ name: 'ECDSA', namedCurve: 'P-256' } as any))
      .constructor.name,
  ];
  sub.close();
  plain.close();
  plain.close();

  const media = navigator.mediaDevices;
  const P = RTCPeerConnection as any;
  const attempts: Record<string, () => unknown> = {
    'getUserMedia()': () => media.getUserMedia(),
    'getUserMedia({})': () => media.getUserMedia({}),
    'getUserMedia(number)': () => media.getUserMedia(3 as any),
    'getUserMedia, no such device': () =>
      media.getUserMedia({ video: { deviceId: { exact: 'nope' } } }),
    'getUserMedia, wrong this': () => MediaDevices.prototype.getUserMedia.call({} as any, {}),
    'getUserMedia, no this': () => (0, media.getUserMedia)({ audio: true }),
    'getDisplayMedia, no click': () => media.getDisplayMedia({ video: false }),
    'enabled, wrong this': () => {
      Object.create(MediaStreamTrack.prototype).enabled = true;
    },
    'stop, wrong this': () => MediaStreamTrack.prototype.stop.call({} as any),
    'clone, wrong this': () => MediaStreamTrack.prototype.clone.call({} as any),
    'connection without new': () => P(),
    'connection, bad argument': () => new P({ iceServers: [{ urls: 'nonsense' }] }),
    'connection, bad type': () => new P(3),
    'close, wrong this': () => P.prototype.close.call({}),
    'replaceTrack, wrong this': () => RTCRtpSender.prototype.replaceTrack.call({} as any, null),
    'connect()': () => (new AudioContext().createGain() as any).connect(),
    'disconnect, not connected': () => {
      const context = new AudioContext();
      context.createGain().disconnect(context.destination);
    },
    'gain, not a number': () => {
      new AudioContext().createGain().gain.value = 'loud' as any;
    },
    'getDevices, wrong this': () => w.HID.prototype.getDevices.call({}),
    'requestDevice()': () => w.navigator.hid.requestDevice(),
  };
  const errors: Record<string, [string, boolean]> = {};
  for (const [name, attempt] of Object.entries(attempts))
    errors[name] = [await failure(attempt), throwsAtOnce(attempt)];
  seen.errors = errors;

  w.unhandled.length = 0;
  void media.getUserMedia({});
  await wait(100);
  seen.unhandled = [...w.unhandled];

  // A real call, as far as media goes: capture, sound graph, two ends, mute in several ways, leave.
  const stream = await media.getUserMedia({ audio: true, video: true });
  const [camera] = stream.getVideoTracks() as [MediaStreamTrack];
  const [microphone] = stream.getAudioTracks() as [MediaStreamTrack];
  const context = new AudioContext();
  const source = context.createMediaStreamSource(stream);
  const volume = context.createGain();
  const output = context.createMediaStreamDestination();
  seen.connectReturns = source.connect(volume) === volume;
  volume.connect(output);
  const [sentAudio] = output.stream.getAudioTracks() as [MediaStreamTrack];

  const a = new RTCPeerConnection();
  const b = new RTCPeerConnection();
  a.onicecandidate = ({ candidate }) => void b.addIceCandidate(candidate ?? undefined);
  b.onicecandidate = ({ candidate }) => void a.addIceCandidate(candidate ?? undefined);
  const states: string[] = [];
  a.onconnectionstatechange = () => states.push(a.connectionState);
  const received: MediaStreamTrack[] = [];
  b.ontrack = ({ track }) => {
    received.push(track);
    if (track.kind !== 'audio') return;
    // Received sound is only decoded while something plays it.
    const player = new Audio();
    player.srcObject = new MediaStream([track]);
    void player.play();
  };
  const video = a.addTrack(camera, stream);
  const audio = a.addTrack(sentAudio, stream);
  await a.setLocalDescription();
  await b.setRemoteDescription(a.localDescription!);
  await b.setLocalDescription();
  await a.setRemoteDescription(b.localDescription!);

  const inbound = async (kind: string) => {
    for (const stat of (await b.getStats()).values())
      if (stat.type === 'inbound-rtp' && stat.kind === kind)
        return kind === 'video' ? stat.framesDecoded : stat.totalAudioEnergy;
    return 0;
  };
  /** Whether new pictures, or sound well above the faint noise of a muted line, arrive within the time. */
  const grows = async (kind: string, ms = 5000) => {
    const start = (await inbound(kind)) + (kind === 'audio' ? 0.001 : 0);
    for (const end = Date.now() + ms; Date.now() < end; await wait(50))
      if ((await inbound(kind)) > start) return true;
    return false;
  };
  seen.flows = [await grows('video'), await grows('audio')];

  // What was sent just before still arrives for a moment, and for longer on a busy computer.
  const underWay = 1000;
  sentAudio.enabled = false;
  await wait(underWay);
  seen.enabledOff = [sentAudio.enabled, await grows('audio', 1500)];
  sentAudio.enabled = true;
  sentAudio.enabled = true; // no change, no event
  seen.enabledOn = [sentAudio.enabled, await grows('audio')];

  volume.gain.value = 0;
  await wait(underWay);
  seen.gainOff = [volume.gain.value, await grows('audio', 1500)];
  seen.gainReturns = volume.gain.setValueAtTime(1, 0) === volume.gain;
  seen.gainOn = await grows('audio');

  source.disconnect();
  await wait(underWay);
  seen.unplugged = await grows('audio', 1500);
  source.connect(volume);
  seen.pluggedIn = await grows('audio');

  seen.replaceReturns = await video.replaceTrack(null);
  seen.replaced = video.track;
  await wait(underWay);
  seen.videoGone = await grows('video', 1000);
  const copy = camera.clone();
  seen.clone = [copy.kind, copy !== camera, copy.constructor.name];
  await video.replaceTrack(copy);
  seen.videoBack = [video.track === copy, await grows('video')];
  seen.wrongKind = await failure(() => audio.replaceTrack(copy));

  received[0]!.enabled = false;
  camera.stop();
  camera.stop();
  seen.stopped = [camera.readyState, copy.readyState];
  seen.received = received.map((track) => track.kind).sort();
  seen.states = states.filter((state) => state === 'connected');
  a.close();
  b.close();
  seen.afterClose = await failure(() => video.replaceTrack(null));
  copy.stop();
  microphone.stop();
  const screen = await media.getDisplayMedia({ video: true });
  seen.screen = screen.getTracks().map((track) => track.kind);
  for (const track of screen.getTracks()) track.stop();
  seen.listenedIn = w.seen;
  return seen;
}

/** Runs in the page: uses the pretend headset the way a page uses a real one. */
async function useHeadset() {
  const { hid, HIDDevice } = { hid: (navigator as any).hid, HIDDevice: (window as any).HIDDevice };
  const seen: Record<string, unknown> = {};
  const [device, ...others] = await hid.getDevices();
  if (!device) return { found: false };
  let inputs = 0;
  device.addEventListener('inputreport', () => inputs++);
  device.oninputreport = () => inputs++;
  seen.device = [others.length, device instanceof HIDDevice, device instanceof EventTarget];
  seen.identity = [device.productName, device.vendorId, device.productId, String(device)];
  const early = await device.sendReport(2, new Uint8Array([1])).catch((e: Error) => e.name);
  await device.open();
  const twice = await device.open().catch((e: Error) => e.name);
  seen.errors = [early, twice];

  // Find the lights the way a page must: by usage, counting bits.
  const mask: Record<number, number> = {};
  let reportId = 0;
  for (const collection of device.collections)
    for (const report of collection.outputReports) {
      let offset = 0;
      for (const item of report.items) {
        item.usages.forEach((usage: number, i: number) => (mask[usage] = 1 << (offset + i)));
        offset += item.reportSize * item.reportCount;
      }
      reportId = report.reportId;
    }
  const [mute, offHook] = [mask[0x080009]!, mask[0x080017]!];
  for (const lights of [offHook, offHook | mute, offHook, 0])
    await device.sendReport(reportId, new Uint8Array([lights]));
  await device.close();
  const chosen = hid.requestDevice({ filters: [{ usagePage: 0x0b }] });
  const answer = await Promise.race([chosen, new Promise((r) => setTimeout(r, 1500, 'open'))]);
  seen.chosen = Array.isArray(answer) ? answer.map((d: any) => d === device) : answer;
  seen.inputs = inputs;
  return seen;
}

type Mode = 'no hook' | 'hook' | 'headset';

async function run(mode: Mode) {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: [
      `--disable-extensions-except=${folder}`,
      `--load-extension=${folder}`,
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
    ],
  });
  try {
    await context.route('**/*', (route) =>
      route.fulfill({
        contentType: 'text/html',
        headers: { 'content-security-policy': "require-trusted-types-for 'script'" },
        body: PAGE,
      }),
    );
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    if (mode !== 'no hook')
      await worker.evaluate((flag) => recorder.start({ pretendHeadset: flag }), mode === 'headset');

    const page = await context.newPage();
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(String(error)));
    await page.goto(ADDRESS);
    const seen = await page.evaluate(scenario);
    const headset = mode === 'headset' ? await page.evaluate(useHeadset) : undefined;
    await page.waitForTimeout(300);
    const report = await worker.evaluate(() => recorder.report());
    await worker.evaluate(() => recorder.stop());
    const ignored = await ignoredAfterStop(page, worker);
    return { seen, headset, report, problems, ignored, left: await leftBehind(page, worker) };
  } finally {
    await context.close();
  }
}

/** The hook stays until the page is reloaded. What it says in the meantime must be ignored. */
async function ignoredAfterStop(page: Page, worker: Worker): Promise<boolean> {
  const count = () => worker.evaluate(async () => (await recorder.status()).eventCount);
  const before = await count();
  await page.evaluate(() => new RTCPeerConnection().close());
  await page.waitForTimeout(500);
  return (await count()) === before;
}

/** After stopping and reloading, the page must have its own functions back. */
async function leftBehind(page: Page, worker: Worker) {
  await page.reload();
  return {
    scripts: await worker.evaluate(async () => {
      return (await chrome.scripting.getRegisteredContentScripts()).length;
    }),
    original: await page.evaluate(() => RTCPeerConnection.toString()),
  };
}

const lines = (report: DiagReport | null) =>
  (report?.events ?? []).map(({ source, name, detail }) => {
    const words = Object.entries(detail ?? {}).map(([key, value]) => `${key}=${value}`);
    return [source, name, ...words.sort()].join(' ');
  });

/** What the hook must have said about the call in the scenario, in this order. */
const THE_CALL = [
  'page capture-asked audio=true video=true',
  'track captured kind=audio origin=capture track=1',
  'track captured kind=video origin=capture track=2',
  'page audio-linked path=microphone',
  'page audio-linked path=sent-audio',
  'connection created connection=3',
  'connection created connection=4',
  'connection state connection=3 state=connected',
  'track enabled enabled=false kind=audio origin=made-by-page sent=true track=3',
  'track enabled enabled=true kind=audio origin=made-by-page sent=true track=3',
  'page gain gain=1 silent=true',
  'page gain gain=1 silent=false',
  'page audio-unlinked path=microphone',
  'page audio-linked path=microphone',
  'connection track-replaced connection=3 kind=video sender=1 track=null was=2',
  'track cloned from=2 kind=video origin=capture track=4',
  'connection track-replaced connection=3 kind=video sender=1 track=4 was=null',
  'track enabled enabled=false kind=video origin=remote sent=false track=5',
  'track stopped kind=video origin=capture sent=false track=2',
  'connection closed connection=3',
  'connection closed connection=4',
  'track stopped kind=video origin=capture sent=false track=4',
  'track stopped kind=audio origin=capture sent=false track=1',
  'page screen-asked',
  'track captured kind=video origin=screen track=6',
  'track stopped kind=video origin=screen sent=false track=6',
];
const THE_HEADSET = [
  'headset devices-listed',
  'headset opened',
  'headset lights mute=false offHook=true',
  'headset lights mute=true offHook=true',
  'headset lights mute=false offHook=true',
  'headset lights mute=false offHook=false',
  'headset closed',
  'headset device-asked telephony=true',
];

function check(name: string, actual: unknown, expected: unknown): void {
  deepStrictEqual(actual, expected, name);
  console.log(`ok  ${name}`);
}

/** The lines of `expected` that are missing, or not in this order. */
function missing(actual: string[], expected: string[]): string[] {
  let from = 0;
  return expected.filter((line) => {
    const at = actual.indexOf(line, from);
    if (at >= 0) from = at + 1;
    return at < 0;
  });
}

try {
  await buildExtension();
  const [none, hook, headset] = await Promise.all([run('no hook'), run('hook'), run('headset')]);
  if (process.argv.includes('--print')) console.log(JSON.stringify([none, hook, headset], null, 1));

  const { seen } = none;
  check('the scenario works by itself: video and sound arrive', seen.flows, [true, true]);
  check(
    'and each way to mute really mutes',
    [seen.enabledOff, seen.gainOff, seen.unplugged],
    [[false, false], [0, false], false],
  );
  check(
    'and unmutes again',
    [seen.enabledOn, seen.gainOn, seen.pluggedIn],
    [[true, true], true, true],
  );
  check('without a check there is no hook and no report', none.report, null);

  for (const [name, result] of Object.entries({ hook, headset })) {
    check(`${name}: the page sees and gets exactly the same`, result.seen, seen);
    check(`${name}: no error reaches the page`, result.problems, none.problems);
    check(
      `${name}: every event of the call is reported`,
      missing(lines(result.report), THE_CALL),
      [],
    );
    check(`${name}: what happens after stopping is ignored`, result.ignored, true);
    check(`${name}: nothing is left after stopping`, result.left, none.left);
    const text = JSON.stringify(result.report);
    check(
      `${name}: no code, title or label in the report`,
      /aaa-bbbb|Stand|fake/i.test(text),
      false,
    );
  }
  check('headset: a page can use it like a real one', headset.headset, {
    device: [0, true, true],
    identity: ['Mind the Meeting status listener', 0, 0, '[object HIDDevice]'],
    errors: ['InvalidStateError', 'InvalidStateError'],
    chosen: 'open', // the browser's own chooser is up, and nobody can close it in a headless browser
    inputs: 0,
  });
  check('headset: its lights are reported', missing(lines(headset.report), THE_HEADSET), []);
  const others = lines(hook.report).filter((line) => line.startsWith('headset'));
  check('hook: without the pretend headset, WebHID is not watched', others, []);
} finally {
  await rm(folder, { recursive: true, force: true });
}
