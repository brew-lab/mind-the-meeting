import { expect, test } from 'bun:test';
import type { PageSigns, PlaceSign, ToggleSigns } from '../shared/contract';
import { cleanSigns, MOST_TOGGLES } from './signs';

const none: Record<PlaceSign, number> = {
  exitHeading: 0,
  leaveButton: 0,
  leaveIcon: 0,
  closed_caption: 0,
  closed_caption_off: 0,
  chat: 0,
  computer_arrow_up: 0,
  present_to_all: 0,
  screen_share: 0,
  tile: 0,
  person: 0,
};
const toggle: ToggleSigns = {
  device: 'mic',
  shown: true,
  promo: true,
  jsname: true,
  muteButton: true,
  muted: 'false',
  icon: 'on',
  label: 'turn off',
  warning: false,
  disabled: false,
  words: false,
  someones: false,
};
const signs: PageSigns = {
  page: { window: 'tab', address: '/code', width: 1280, hidden: false, icons: 12 },
  found: { ...none, leaveButton: 1 },
  shown: none,
  toggles: [toggle],
};

test('passes known signs on as a copy', () => {
  const copy = cleanSigns(signs);
  expect(copy).toEqual(signs);
  expect(copy?.toggles[0]).not.toBe(toggle);
});

test('drops what it does not know beside them', () => {
  expect(cleanSigns({ ...signs, title: 'Quarterly turnip planning' })).toEqual(signs);
});

test.each([
  ['an address', { ...signs, page: { ...signs.page, address: '/abc-defg-hij' } }],
  ['a label', { ...signs, toggles: [{ ...toggle, label: 'Turn off microphone' }] }],
  ['an extra field', { ...signs, toggles: [{ ...toggle, title: 'Desk microphone' }] }],
  ['an unknown sign', { ...signs, found: { ...none, Alice: 1 } }],
  ['a missing part', { page: signs.page, found: none, shown: none }],
  ['a huge number', { ...signs, page: { ...signs.page, width: 1e9 } }],
  ['a word for a number', { ...signs, shown: { ...none, tile: 'Alice' } }],
  ['a string', '/abc-defg-hij'],
  ['nothing', undefined],
])('refuses all of it for %s', (_what, input) => {
  expect(cleanSigns(input)).toBeNull();
});

test('keeps a report small when a page has very many such buttons', () => {
  const many = { ...signs, toggles: Array.from({ length: 500 }, () => toggle) };
  expect(cleanSigns(many)?.toggles).toHaveLength(MOST_TOGGLES);
});
