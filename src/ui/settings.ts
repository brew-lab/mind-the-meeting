import { KEYS, type Settings } from '../shared/contract';
import { toSettings } from '../shared/settings';

/** Reads the settings, filling in whatever is missing or damaged. */
export async function loadSettings(): Promise<Settings> {
  return toSettings((await chrome.storage.local.get(KEYS.settings))[KEYS.settings]);
}

/** Changes some settings and keeps the rest, so the popup and the settings page do not undo each other. */
export async function saveSettings(change: Partial<Settings>): Promise<Settings> {
  const settings = { ...(await loadSettings()), ...change };
  await chrome.storage.local.set({ [KEYS.settings]: settings });
  return settings;
}
