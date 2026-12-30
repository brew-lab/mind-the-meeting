import { beforeEach, expect, test } from 'bun:test';
import { loadSettings, saveSettings } from './settings';

let stored: Record<string, unknown>;

beforeEach(() => {
  stored = {};
  const local = {
    get: async (key: string) => (key in stored ? { [key]: stored[key] } : {}),
    set: async (items: Record<string, unknown>) => void Object.assign(stored, items),
  };
  Object.assign(globalThis, { chrome: { storage: { local } } });
});

test('changing one setting keeps the others', async () => {
  await saveSettings({ haUrl: 'http://homeassistant.local:8123', name: 'Anna', key: 'a1' });
  await saveSettings({ enabled: false });
  expect(await loadSettings()).toEqual({
    haUrl: 'http://homeassistant.local:8123',
    outsideUrl: '',
    name: 'Anna',
    key: 'a1',
    enabled: false,
    trying: false,
  });
});

test('damaged settings are repaired rather than passed on', async () => {
  stored.settings = { haUrl: 7, key: null, localOnly: true };
  expect(await loadSettings()).toEqual({
    haUrl: '',
    outsideUrl: '',
    name: '',
    key: '',
    enabled: true,
    trying: false,
  });
});
