import { beforeEach, expect, test } from 'bun:test';
import { loadSettings, saveSettings } from './settings';

let stored: Record<string, unknown>;
const key = { open: 'anna', secret: 'a1' };

beforeEach(() => {
  stored = {};
  const local = {
    get: async (key: string) => (key in stored ? { [key]: stored[key] } : {}),
    set: async (items: Record<string, unknown>) => void Object.assign(stored, items),
  };
  Object.assign(globalThis, { chrome: { storage: { local } } });
});

test('changing one setting keeps the others', async () => {
  await saveSettings({
    haUrl: 'http://homeassistant.local:8123',
    name: 'Anna',
    homeKey: 'home',
    key,
  });
  await saveSettings({ enabled: false });
  expect(await loadSettings()).toEqual({
    haUrl: 'http://homeassistant.local:8123',
    outsideUrl: '',
    name: 'Anna',
    homeKey: 'home',
    key,
    enabled: false,
    trying: false,
  });
});

test('damaged settings are repaired rather than passed on', async () => {
  stored.settings = { haUrl: 7, key: { open: 'a' }, localOnly: true };
  expect(await loadSettings()).toEqual({
    haUrl: '',
    outsideUrl: '',
    name: '',
    homeKey: '',
    key: null,
    enabled: true,
    trying: false,
  });
});
