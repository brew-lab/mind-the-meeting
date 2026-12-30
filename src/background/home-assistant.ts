/** The addresses, the messages and the requests to Home Assistant. */
import type {
  Delivery,
  Device,
  HaPayload,
  HaReply,
  Invitation,
  JoinAnswer,
  NameChoice,
  MeetingState,
  Problem,
  SendReason,
  Settings,
} from '../shared/contract';

/** Where to send, and as whom. The key is as good as a password: never log it or put it in an error. */
export interface Target {
  /** The address in the invitation and, if there is one, the address away from home. */
  origins: string[];
  key: string;
}

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

const TIMEOUT_MS = 5000;

const KEY = /^[0-9a-f]{64}$/;

export function newKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function isKey(value: string): boolean {
  return KEY.test(value);
}

/** Null when not connected, or not in a way that can be used. */
export function toTarget({
  haUrl,
  outsideUrl,
  key,
}: Pick<Settings, 'haUrl' | 'outsideUrl' | 'key'>): Target | null {
  const inside = toOrigin(haUrl);
  if (!inside || !isKey(key)) return null;
  const outside = toOrigin(outsideUrl);
  return { origins: outside && outside !== inside ? [inside, outside] : [inside], key };
}

function toOrigin(url: string): string | null {
  if (!URL.canParse(url)) return null;
  const { protocol, origin } = new URL(url);
  return protocol === 'http:' || protocol === 'https:' ? origin : null;
}

export function sameTarget(a: Target | null, b: Target | null): boolean {
  return a?.key === b?.key && a?.origins.join() === b?.origins.join();
}

export function toPayload(state: MeetingState, reason: SendReason, now: number): HaPayload {
  const { phase } = state;
  return {
    version: 1,
    reason,
    phase,
    in_call: phase === 'unknown' ? null : phase === 'in_call',
    lobby: phase === 'unknown' ? null : phase === 'lobby',
    camera: toBoolean(state.camera),
    mic: toBoolean(state.mic),
    healthy: state.health === 'ok',
    sent_at: new Date(now).toISOString(),
  };
}

function toBoolean(device: Device): boolean | null {
  return device === 'unknown' ? null : device === 'on';
}

/**
 * Makes one attempt, at the address that worked last and then at the other. Never throws. `route` is the address that
 * worked, or null.
 */
export async function post(
  { origins, key }: Target,
  payload: HaPayload,
  lastRoute: string | null,
  now: () => number,
  fetch: Fetch,
): Promise<{ delivery: Delivery; route: string | null }> {
  let problem: Problem = 'no-answer';
  for (const origin of origins.toSorted((a, b) => +(b === lastRoute) - +(a === lastRoute))) {
    const reply = await request(
      `${origin}/api/mind_the_meeting/report`,
      { ...payload, key },
      fetch,
    );
    if (reply?.result === 'accepted')
      return { delivery: { status: 'delivered', at: now() }, route: origin };
    // Even "removed" is not the last word: away from home, somebody else's Home Assistant can have the same address.
    if (reply && problem === 'no-answer') problem = toProblem(reply);
  }
  return { delivery: { status: 'failed', at: now(), problem }, route: null };
}

/** Asks to be let in. Never throws. */
export async function join(
  { origin, code }: Invitation,
  as: { key: string; name: string; choice: NameChoice | null },
  fetch: Fetch,
): Promise<{ answer: JoinAnswer; outside: string }> {
  const reply = await request(
    `${origin}/api/mind_the_meeting/join`,
    { version: 1, code, ...as },
    fetch,
  );
  const refused = (result: Exclude<JoinAnswer['result'], 'accepted'>) => ({
    answer: { result },
    outside: '',
  });
  if (!reply) return refused('no-answer');
  switch (reply.result) {
    case 'accepted': {
      const outside = typeof reply.outside === 'string' ? reply.outside : '';
      return {
        answer: { result: 'accepted', name: typeof reply.name === 'string' ? reply.name : as.name },
        outside: outside.startsWith('https:') ? outside : '',
      };
    }
    case 'taken':
    case 'no-invitation':
    case 'starting':
      return refused(reply.result);
    default:
      return refused('version');
  }
}

function toProblem({ result }: HaReply): Problem {
  return result === 'removed' || result === 'starting' ? result : 'version';
}

/** Null when it is not Mind the Meeting that answered. */
async function request(url: string, body: object, fetch: Fetch): Promise<HaReply | null> {
  try {
    const response = await fetch(url, {
      method: 'POST',
      // Sent as plain text, which spares the browser a request beforehand to ask whether it may send JSON.
      body: JSON.stringify(body),
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      // It could lead anywhere, and what is on must not follow it.
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const reply = JSON.parse(await response.text()) as Partial<HaReply> | null;
    return reply?.app === 'mind_the_meeting' && typeof reply.result === 'string'
      ? (reply as HaReply)
      : null;
  } catch {
    return null;
  }
}
