/** The addresses, the messages and the requests to Home Assistant. */
import type {
  Delivery,
  Device,
  HaPayload,
  HaReply,
  Invitation,
  JoinAnswer,
  KeyPair,
  NameChoice,
  MeetingState,
  Problem,
  SendReason,
  Settings,
} from '../shared/contract';
import { seal, sharedKey, unseal } from './sealed';

/** Where to send, to whom, and as whom. The secret half of the key is a password: never log it or put it in an error. */
export interface Target {
  /** The address in the invitation and, if there is one, the address away from home. */
  origins: string[];
  homeKey: string;
  key: KeyPair;
}

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/** Says something to Home Assistant and returns its answer. Never rejects. */
export type Say = (
  url: string,
  /** `homeKey` is null while it is not known yet, which is only when joining. */
  as: { key: KeyPair; homeKey: string | null },
  message: object,
) => Promise<HaReply | null>;

const TIMEOUT_MS = 5000;

const CHALLENGE = /^[\w-]{22}$/;

/** Null when not connected, or not in a way that can be used. */
export function toTarget({
  haUrl,
  outsideUrl,
  homeKey,
  key,
}: Pick<Settings, 'haUrl' | 'outsideUrl' | 'homeKey' | 'key'>): Target | null {
  const inside = toOrigin(haUrl);
  if (!inside || !key || !homeKey) return null;
  const outside = toOrigin(outsideUrl);
  return { origins: outside && outside !== inside ? [inside, outside] : [inside], homeKey, key };
}

function toOrigin(url: string): string | null {
  if (!URL.canParse(url)) return null;
  const { protocol, origin } = new URL(url);
  return protocol === 'http:' || protocol === 'https:' ? origin : null;
}

export function sameTarget(a: Target | null, b: Target | null): boolean {
  const parts = (target: Target | null) =>
    target && [target.key.open, target.homeKey, ...target.origins].join();
  return parts(a) === parts(b);
}

export function toPayload(state: MeetingState, reason: SendReason, now: number): HaPayload {
  const { phase } = state;
  return {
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
  { origins, ...as }: Target,
  payload: HaPayload,
  lastRoute: string | null,
  now: () => number,
  say: Say,
): Promise<{ delivery: Delivery; route: string | null }> {
  let problem: Problem = 'no-answer';
  for (const origin of origins.toSorted((a, b) => +(b === lastRoute) - +(a === lastRoute))) {
    const reply = await say(`${origin}/api/mind_the_meeting/report`, as, payload);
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
  { key, ...wish }: { key: KeyPair; name: string; choice: NameChoice | null },
  say: Say,
): Promise<{ answer: JoinAnswer; outside: string; homeKey: string }> {
  const reply = await say(
    `${origin}/api/mind_the_meeting/join`,
    { key, homeKey: null },
    { code, ...wish },
  );
  const refused = (result: Exclude<JoinAnswer['result'], 'accepted'>) => ({
    answer: { result },
    outside: '',
    homeKey: '',
  });
  if (!reply || reply.result === 'too-late') return refused('no-answer');
  switch (reply.result) {
    case 'accepted': {
      const outside = typeof reply.outside === 'string' ? reply.outside : '';
      return {
        answer: {
          result: 'accepted',
          name: typeof reply.name === 'string' ? reply.name : wish.name,
        },
        outside: outside.startsWith('https:') ? outside : '',
        homeKey: reply.key ?? '',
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
  if (result === 'too-late') return 'no-answer';
  return result === 'removed' || result === 'starting' ? result : 'version';
}

/**
 * Asks who is there, and says something only to the Home Assistant that is meant, which alone can open it. Away from home,
 * something else can have its address: that hears the question and no more, unless it knows the answer from listening at home.
 */
export function createSay(fetch: Fetch): Say {
  return async (url, { key, homeKey }, message) => {
    try {
      const hello = await request(url, {}, fetch);
      if (hello?.result !== 'go-on') return unproven(hello);
      const { key: theirs, challenge }: { key?: unknown; challenge?: unknown } = hello;
      if (typeof theirs !== 'string') return null;
      // Anything longer would make room in which the length of the box tells what is on. A list of one text passes for that
      // text in the pattern, but not in the box.
      if (typeof challenge !== 'string' || !CHALLENGE.test(challenge)) return null;
      // Another home, or this one after Mind the Meeting was removed and added again.
      if (homeKey && theirs !== homeKey) return { app: 'mind_the_meeting', result: 'removed' };
      const shared = await sharedKey(key, theirs);
      const box = await seal(shared, { ...message, challenge });
      const reply = await request(url, { key: key.open, box }, fetch);
      if (reply?.result !== 'accepted' || !reply.box) return unproven(reply);
      return { ...reply, ...(await unseal(shared, reply.box, box)), key: theirs };
    } catch {
      return null;
    }
  };
}

/** Anybody can send a refusal, and it only means trying again. That something arrived takes proof. */
function unproven(reply: HaReply | null): HaReply | null {
  return reply?.result === 'accepted' ? null : reply;
}

/**
 * Null when it is not Mind the Meeting that answered. An integration that does not know the `version` refuses the request, so
 * after raising it people have to update both.
 */
export async function request(url: string, body: object, fetch: Fetch): Promise<HaReply | null> {
  const response = await fetch(url, {
    method: 'POST',
    // Sent as plain text, which spares the browser a request beforehand to ask whether it may send JSON.
    body: JSON.stringify({ version: 1, ...body }),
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
}
