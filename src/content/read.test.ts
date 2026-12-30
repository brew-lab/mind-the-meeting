import { describe, expect, test } from 'bun:test';
import { IDLE, type Reading } from '../shared/contract';
import { readMeet } from './read';
import {
  CALL_URL,
  CAPTIONS,
  EFFECTS_TILE,
  EXIT,
  LEAVE,
  PERSON,
  WARNING,
  camera,
  icon,
  mic,
  pageWith,
} from './testing';

const read = (...parts: string[]) => readMeet(pageWith(...parts), CALL_URL);
const at = (path: string, ...parts: string[]) =>
  readMeet(pageWith(...parts), new URL(path, CALL_URL));
const inCall = (...toggles: string[]) => read(LEAVE, CAPTIONS, ...toggles);

describe('where in the meeting', () => {
  const both = { mic: 'on', camera: 'on' } as const;

  test('the pre-join screen is the lobby, with the setting you would join with', () => {
    expect(read(mic({ muted: true }), camera(), EFFECTS_TILE)).toEqual({
      phase: 'lobby',
      mic: 'off',
      camera: 'on',
    });
  });

  test('the waiting room is the lobby, though it has a leave button and your own tile', () => {
    expect(read(LEAVE, mic(), camera(), EFFECTS_TILE)).toEqual({ phase: 'lobby', ...both });
  });

  test('each admitted-only sign makes it a call', () => {
    const signs = ['closed_caption', 'closed_caption_off', 'chat', 'computer_arrow_up'].map(icon);
    for (const sign of [...signs, PERSON]) {
      expect(read(LEAVE, sign, mic(), camera())).toEqual({ phase: 'in_call', ...both });
    }
  });

  test('the leave button is known by its icon when its name changes', () => {
    const renamed = LEAVE.replace('CQylAd', 'XXXXXX');
    expect(read(renamed, CAPTIONS, mic(), camera()).phase).toBe('in_call');
  });

  test('the exit heading outranks buttons that are still in the page', () => {
    expect(read(EXIT, LEAVE, CAPTIONS, PERSON, mic(), camera())).toEqual(IDLE);
  });

  test('a dialog title or a hidden heading is not an exit', () => {
    const dialog = '<h2 jsname="r4nke">Settings</h2>';
    const hidden = `<div style="display: none">${EXIT}</div>`;
    expect(inCall(dialog, hidden, mic(), camera()).phase).toBe('in_call');
  });

  test('a dialog that hides the call from screen readers does not end it', () => {
    const call = `<div aria-hidden="true">${LEAVE}${CAPTIONS}${mic()}${camera()}</div>`;
    expect(read(call)).toEqual({ phase: 'in_call', ...both });
  });

  test('hidden signs prove nothing', () => {
    const hide = (part: string) => `<div style="visibility: hidden">${part}</div>`;
    expect(read(LEAVE, hide(CAPTIONS), hide(PERSON), mic(), camera()).phase).toBe('lobby');
    expect(read(hide(LEAVE), hide(CAPTIONS), mic(), camera()).phase).toBe('lobby');
  });

  test('signs of a call without a leave button are unknown, not none', () => {
    expect(read(PERSON, CAPTIONS)).toEqual({ phase: 'unknown', mic: 'unknown', camera: 'unknown' });
    // Before joining there can be a "present" button, so that one alone is no contradiction.
    expect(read(icon('present_to_all'), mic(), camera()).phase).toBe('lobby');
  });

  test('a meeting page that shows nothing yet is none', () => {
    expect(read('<div>Loading</div>')).toEqual(IDLE);
  });

  test('only meeting pages count, wherever the code is in the path', () => {
    const call = [LEAVE, CAPTIONS, mic(), camera()];
    for (const path of ['/', '/landing', '/new', '/lookup/abc-defg-hij', '/unsupported'])
      expect(at(path, ...call)).toEqual(IDLE);
    for (const path of ['/abc-defg-hij', '/abc-defg-hij?authuser=1', '/meet/abc-defg-hij'])
      expect(at(path, ...call).phase).toBe('in_call');
  });

  test('at an address without a code, only a whole call counts', () => {
    const toggles = [mic({ muted: true }), camera()];
    expect(at('/call/abc', LEAVE, CAPTIONS, ...toggles)).toEqual({
      phase: 'in_call',
      mic: 'off',
      camera: 'on',
    });
    expect(at('/call/abc', ...toggles)).toEqual(IDLE);
    expect(at('/call/abc', LEAVE, ...toggles)).toEqual(IDLE);
    expect(at('/call/abc', CAPTIONS, ...toggles)).toEqual(IDLE);
  });
});

describe('microphone and camera', () => {
  const devices = (reading: Reading) => [reading.mic, reading.camera];

  test('are told apart without words', () => {
    const label = 'Etwas ganz anderes';
    const page = [mic({ muted: true, label }), camera({ label })];
    expect(devices(inCall(...page))).toEqual(['off', 'on']);

    const byIcon = { names: '', label };
    expect(devices(inCall(mic({ ...byIcon, muted: true }), camera(byIcon)))).toEqual(['off', 'on']);

    const byName = { icon: null, label };
    expect(devices(inCall(mic({ ...byName, muted: true }), camera(byName)))).toEqual(['off', 'on']);
  });

  test('are read from icon and jsname when Meet leaves its data attributes out', () => {
    const label = 'Etwas ganz anderes';
    const page = [
      mic({ names: 'jsname="hw0c9"', muted: null, label }),
      camera({ names: 'jsname="psRWwc"', muted: null, icon: 'videocam_off', label }),
    ];
    expect(devices(inCall(...page))).toEqual(['on', 'off']);
  });

  test('fall back to bare icon buttons, then to English words', () => {
    const plain = { names: '', muted: null };
    const byIcon = [
      mic({ ...plain, icon: 'mic_off', label: 'x' }),
      camera({ ...plain, label: 'x' }),
    ];
    expect(devices(inCall(...byIcon))).toEqual(['off', 'on']);

    const byWords = [
      mic({ ...plain, icon: null, label: 'Turn on microphone (ctrl + d)' }),
      camera({ ...plain, icon: null, label: 'Turn off camera (⌘ + e)' }),
    ];
    expect(devices(inCall(...byWords))).toEqual(['off', 'on']);
  });

  test('are unknown when missing', () => {
    expect(devices(inCall())).toEqual(['unknown', 'unknown']);
  });

  test('are unknown with a device problem, whatever the state attribute says', () => {
    for (const label of ['Camera problem. Show more info', 'Problem mit der Kamera', '']) {
      expect(inCall(mic(), camera({ label, extra: WARNING })).camera).toBe('unknown');
    }
    expect(inCall(mic({ label: 'Microphone problem. Show more info' })).mic).toBe('unknown');
  });

  test('count when they work in spite of a warning', () => {
    const label = 'Turn off camera (ctrl + e)';
    expect(inCall(mic(), camera({ label, extra: WARNING })).camera).toBe('on');
  });

  test('are unknown when one button contradicts itself', () => {
    expect(inCall(mic({ icon: 'mic_off' })).mic).toBe('unknown');
    expect(inCall(mic({ muted: true, label: 'Turn off microphone' })).mic).toBe('unknown');
    expect(devices(inCall(mic({ icon: 'videocam' })))).toEqual(['unknown', 'unknown']);
  });

  test('are unknown when several shown buttons disagree, and fine when they agree', () => {
    expect(inCall(mic(), mic({ muted: true })).mic).toBe('unknown');
    expect(inCall(mic(), mic({ names: '', muted: true })).mic).toBe('unknown');
    expect(inCall(mic(), mic()).mic).toBe('on');
  });

  test('ignore hidden copies, even when that leaves nothing', () => {
    const hidden = `<div style="display: none">${mic({ muted: true })}</div>`;
    expect(inCall(hidden, mic()).mic).toBe('on');
    expect(inCall(hidden).mic).toBe('unknown');
  });

  test('are not mistaken for other buttons with the same icons', () => {
    const others = [
      `<button>${icon('mic')} Headset (USB)</button>`,
      `<button>${icon('mic_off')} Mute all</button>`,
      `<div role="listitem"><button aria-label="x">${icon('mic_off')}</button></div>`,
      `<div data-participant-id="1">Someone <button>${icon('videocam')}</button></div>`,
    ];
    for (const other of others) expect(devices(inCall(other))).toEqual(['unknown', 'unknown']);
    expect(devices(inCall(...others, mic(), camera({ muted: true })))).toEqual(['on', 'off']);
  });

  test('are not on before Meet has drawn or enabled the button', () => {
    expect(inCall(mic({ icon: null, label: '' })).mic).toBe('unknown');
    const disable = (button: string) => button.replace('<button', '<button disabled');
    const label = 'Der Host hat Mikrofone deaktiviert';
    expect(inCall(disable(mic({ label }))).mic).toBe('unknown');
    expect(inCall(disable(mic({ label, muted: true }))).mic).toBe('off');
  });
});
