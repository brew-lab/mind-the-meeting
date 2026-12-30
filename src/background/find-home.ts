/** Finds Home Assistant at the address that somebody typed, and whether Mind the Meeting is in it. */
import type { Found } from '../shared/contract';
import { request, type Fetch } from './home-assistant';

/** Home Assistant's own port, for people who type only its name. */
const PORT = 8123;
const TIMEOUT_MS = 5000;

/** Where it can be, the likeliest first. Empty when this is not an address. */
export function placesFor(typed: string): string[] {
  const [, scheme = 'https', after] = /^(?:([a-z]+):\/\/)?(.*)$/i.exec(typed.trim()) ?? [];
  const first = scheme.toLowerCase();
  const rest = /^[^\s/?#]+(?=[/?#]|$)/.exec(after ?? '')?.[0];
  if (!rest || !/^https?$/.test(first)) return [];
  const schemes = [first, first === 'https' ? 'http' : 'https'];
  const hosts = /:\d+$/.test(rest) ? [rest] : [rest, `${rest}:${PORT}`];
  const urls = hosts.flatMap((host) => schemes.map((each) => `${each}://${host}`));
  return [...new Set(urls.flatMap((url) => (URL.canParse(url) ? new URL(url).origin : [])))];
}

/** How sure it is, the surest first. */
const SIGNS = ['ready', 'home', 'something'] as const;

/** Asks every place at once. Says nothing about anybody. Never throws. */
export async function findHome(typed: string, fetch: Fetch): Promise<Found> {
  const places = placesFor(typed);
  const signs = await Promise.all(places.map((place) => signOf(place, fetch)));
  for (const sign of SIGNS) {
    const seen = places.filter((_, index) => signs[index] === sign);
    // Anything can answer at the ordinary ports. At this one it is hardly ever something else.
    const at =
      (sign === 'something' && seen.find((place) => place.endsWith(`:${PORT}`))) || seen[0];
    if (at) return { at, ready: sign === 'ready' };
  }
  return { at: null };
}

async function signOf(origin: string, fetch: Fetch): Promise<(typeof SIGNS)[number] | null> {
  const [ours, itself, anything] = await Promise.all([
    request(`${origin}/api/mind_the_meeting/join`, {}, fetch).catch(() => null),
    nameAt(origin, fetch).catch(() => null),
    answers(origin, fetch).catch(() => false),
  ]);
  // It is there but was not added, or was removed again.
  if (ours) return ours.result === 'no-invitation' ? 'home' : 'ready';
  if (itself === 'Home Assistant') return 'home';
  return anything ? 'something' : null;
}

const look = (origin: string, fetch: Fetch, mode: RequestMode) =>
  fetch(`${origin}/manifest.json`, {
    mode,
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

/** Home Assistant 2026.8 lets everybody read its name, and 2026.3 does not. */
async function nameAt(origin: string, fetch: Fetch): Promise<unknown> {
  const manifest: unknown = await (await look(origin, fetch, 'cors')).json();
  return (manifest as { name?: unknown } | null)?.name;
}

/** All there is to see when the name is kept from us. */
async function answers(origin: string, fetch: Fetch): Promise<boolean> {
  await look(origin, fetch, 'no-cors');
  return true;
}
