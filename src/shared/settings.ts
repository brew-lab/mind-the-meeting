import type { Settings } from './contract';

/** Reads settings from storage, where anything could be, or nothing. */
export function toSettings(value: unknown): Settings {
  const stored = (typeof value === 'object' && value !== null ? value : {}) as Partial<Settings>;
  const text = (part: unknown) => (typeof part === 'string' ? part : '');
  return {
    haUrl: text(stored.haUrl),
    outsideUrl: text(stored.outsideUrl),
    name: text(stored.name),
    key: text(stored.key),
    enabled: stored.enabled !== false,
    trying: stored.trying === true,
  };
}

/** What disconnecting changes. */
export const DISCONNECTED = { haUrl: '', outsideUrl: '', name: '' } satisfies Partial<Settings>;
