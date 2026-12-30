import { expect, test } from 'bun:test';
import { cleanSigns } from '../diagnostics/signs';
import { readSigns } from './signs';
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

const read = (...parts: string[]) => readSigns(pageWith(...parts), CALL_URL)[0]!;
/** The signs that are there, as `found/shown`. */
const places = (...parts: string[]) => {
  const { found, shown } = read(...parts);
  const all = Object.entries(found) as [keyof typeof found, number][];
  return Object.fromEntries(
    all.filter(([, count]) => count > 0).map(([sign, count]) => [sign, `${count}/${shown[sign]}`]),
  );
};

test('counts each sign of a call, found and shown', () => {
  expect(places(LEAVE, CAPTIONS, PERSON, EFFECTS_TILE, icon('present_to_all'))).toEqual({
    leaveButton: '1/1',
    leaveIcon: '1/1',
    closed_caption_off: '1/1',
    present_to_all: '1/1',
    tile: '2/2',
    person: '1/1',
  });
  const hidden = `<div style="visibility: hidden">${LEAVE.replace('CQylAd', 'other')}</div>`;
  expect(places(hidden, EXIT)).toEqual({ leaveIcon: '1/0', exitHeading: '1/1' });
});

test('says what each toggle has to go by', () => {
  const asExpected = {
    device: 'mic',
    shown: true,
    promo: true,
    jsname: true,
    muteButton: false,
    muted: 'true',
    icon: 'off',
    label: 'turn on',
    warning: false,
    disabled: false,
    words: false,
    someones: false,
  } as const;
  expect(read(mic({ muted: true })).toggles).toEqual([asExpected]);

  const bare = camera({ names: 'data-mute-button', muted: null, label: 'Kamera', extra: WARNING });
  expect(read(`<div style="display: none">${bare}</div>`).toggles).toEqual([
    {
      ...asExpected,
      device: 'camera',
      shown: false,
      promo: false,
      jsname: false,
      muteButton: true,
      muted: 'none',
      icon: 'on',
      label: 'other',
      warning: true,
    },
  ]);
});

test('tells the ways apart in which a toggle can fail to be read', () => {
  const one = (button: string) => read(button).toggles[0];
  expect(one(mic({ label: 'Microphone problem. Show more info' }))?.label).toBe('problem');
  expect(one(mic({ label: '' }))?.label).toBe('none');
  expect(one(mic({ icon: null }))?.icon).toBe('none');
  expect(one(mic({ extra: icon('mic_off') }))?.icon).toBe('mixed');
  expect(one(mic({ icon: 'videocam' }))?.icon).toBe('mixed');
  expect(one(mic().replace('<button', '<button disabled'))?.disabled).toBe(true);
  expect(one(`<button data-is-muted="maybe">?</button>`)).toMatchObject({
    device: 'unknown',
    muted: 'other',
  });
  expect(one(`<button>${icon('mic')} Headset (USB)</button>`)?.words).toBe(true);
  expect(one(`<div role="listitem"><button>${icon('mic_off')}</button></div>`)?.someones).toBe(
    true,
  );
});

test("lists only what could be a toggle, and your own before other people's", () => {
  const captions = `<button aria-label="Turn on captions (c)">${icon('closed_caption_off')}</button>`;
  expect(read(captions).toggles).toEqual([]);
  const row = `<div role="listitem"><button>${icon('mic_off')}</button></div>`;
  const { toggles } = cleanSigns(read(row.repeat(50), mic(), camera()))!;
  expect(toggles.slice(0, 3).map(({ device, someones }) => [device, someones])).toEqual([
    ['mic', false],
    ['camera', false],
    ['mic', true],
  ]);
});

test('knows the address only by its form', () => {
  const at = (path: string) =>
    readSigns(pageWith(), new URL(path, CALL_URL))[0]!.page.address as string;
  expect(['/abc-defg-hij', '/meet/abc-defg-hij', '/landing', '/x/abc-defg-hij'].map(at)).toEqual([
    '/code',
    '/meet/code',
    'other',
    'other',
  ]);
});

test('says nothing that the background would refuse', () => {
  const pages = [
    read(),
    read(EXIT),
    read(LEAVE, CAPTIONS, PERSON, EFFECTS_TILE, mic({ muted: true }), camera({ extra: WARNING })),
  ];
  for (const signs of pages) expect(cleanSigns(signs)).toEqual(signs);
});
