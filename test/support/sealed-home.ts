/** Home Assistant's end of the line, as views.py has it, for unit tests and for the pretend Home Assistant. */
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { seal, sharedKey, unseal } from '../../src/background/sealed';
import type { HaReply, KeyPair } from '../../src/shared/contract';

/** Keys that were made up for the tests, and boxes that each half sealed with them. */
export const SEALED = JSON.parse(
  readFileSync(new URL('../fixtures/sealed.json', import.meta.url), 'utf8'),
) as Record<'home' | 'browser', KeyPair> &
  Record<'question' | 'answer', { message: object; box: string }>;

export type Reply = Omit<HaReply, 'app'>;

/** What comes in: the question who is there, or a box from the browser with this key. */
export interface Asked {
  key?: string;
  box?: string;
}

export class SealedHome {
  private readonly challenges = new Set<string>();

  constructor(private readonly own: KeyPair = SEALED.home) {}

  /** `take` gets what was in the box and whom it came from. What it accepts goes back sealed. */
  async answer(
    { key, box }: Asked,
    take: (message: object, browser: string) => Reply,
  ): Promise<Reply> {
    if (!key || !box) {
      const challenge = randomBytes(16).toString('base64url');
      this.challenges.add(challenge);
      return { result: 'go-on', key: this.own.open, challenge };
    }
    const shared = await sharedKey(this.own, key);
    const opened = await unseal(shared, box).catch(() => null);
    if (!opened) return { result: 'not-understood' };
    const { challenge, ...message } = opened as { challenge: string };
    if (!this.challenges.delete(challenge)) return { result: 'too-late' };
    const { result, ...more } = take(message, key);
    return result === 'accepted' ? { result, box: await seal(shared, more, box) } : { result };
  }
}
