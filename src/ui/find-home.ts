/** Finds Home Assistant at the address that somebody typed, and whether Mind the Meeting is in it. */

export type Found = { at: string; ready: boolean } | { at: null };

/** Whether there is a picture at this address. */
type Loads = (url: string) => Promise<boolean>;

/** Home Assistant's own port, for people who type only its name. */
const PORT = 8123;
const TIMEOUT_MS = 5000;

/** Every version of Home Assistant has this one. */
const ITS_ICON = '/static/icons/favicon-192x192.png';
/** This one is there while Mind the Meeting is. See views.py. */
const OUR_ICON = '/api/mind_the_meeting/icon.png';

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

/** Looks in every place at once. Never throws. */
export async function findHome(typed: string, loads: Loads = pictureLoads): Promise<Found> {
  const places = placesFor(typed);
  const firstWith = async (icon: string) => {
    const seen = await Promise.all(places.map((place) => loads(place + icon)));
    return places[seen.indexOf(true)];
  };
  const [ready, home] = await Promise.all([firstWith(OUR_ICON), firstWith(ITS_ICON)]);
  const at = ready ?? home;
  return at ? { at, ready: at === ready } : { at: null };
}

/**
 * A picture, because every website may show one of another. To read an answer, Home Assistant has to allow it, and it does not
 * for what is not there. The browser would then list an error for the extension.
 */
function pictureLoads(url: string): Promise<boolean> {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  const picture = new Image();
  picture.referrerPolicy = 'no-referrer';
  picture.addEventListener('load', () => resolve(true));
  picture.addEventListener('error', () => resolve(false));
  setTimeout(() => {
    resolve(false);
    picture.src = '';
  }, TIMEOUT_MS);
  // Never the same address twice, or the browser shows the one that it kept from last time.
  picture.src = `${url}?${Date.now()}`;
  return promise;
}
