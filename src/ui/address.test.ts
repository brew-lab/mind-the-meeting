import { expect, test } from 'bun:test';
import { isPrivateHost, safetyOf } from './address';

test('only plain http to a public name counts as exposed', () => {
  expect(safetyOf('http://home.example.com:8123')).toBe('exposed');
  expect(safetyOf('http://8.8.8.8:8123')).toBe('exposed');
  expect(safetyOf('https://home.example.com')).toBe('encrypted');
  expect(safetyOf('http://homeassistant.local:8123')).toBe('plain');
  expect(safetyOf('http://10.0.0.4:8123')).toBe('plain');
  expect(safetyOf('http://[fd00::5]:8123')).toBe('plain');
});

test('private ranges stop where they should', () => {
  for (const host of ['172.16.0.1', '172.31.9.9', '100.64.0.1', '[::1]', '[fe80::1]', 'nas'])
    expect([host, isPrivateHost(host)]).toEqual([host, true]);
  for (const host of [
    '172.32.0.1',
    '192.169.0.1',
    '100.128.0.1',
    '[2001:db8::1]',
    'local.example.com',
  ])
    expect([host, isPrivateHost(host)]).toEqual([host, false]);
});
