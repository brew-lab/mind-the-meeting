import { describe, expect, test } from 'bun:test';
import { SealedHome, SEALED, type Asked, type Reply } from '../../test/support/sealed-home';
import type { Delivery, HaReply, MeetingState } from '../shared/contract';
import { toSettings } from '../shared/settings';
import { createSay, join, post, toPayload, toTarget, type Fetch } from './home-assistant';
import { newKeyPair } from './sealed';

const { home, browser } = SEALED;
const target = { origins: ['http://ha.local:8123'], homeKey: home.open, key: browser };
const now = () => 5;
const CALL: MeetingState = { phase: 'in_call', mic: 'on', camera: 'off', health: 'ok' };

const address = (haUrl: string, { outsideUrl = '', homeKey = home.open } = {}) =>
  toTarget({ haUrl, outsideUrl, homeKey, key: browser });

describe('where to send', () => {
  test('only the origin of the address is used', () => {
    expect(address('http://ha.local:8123/lovelace?x=1')).toEqual(target);
    expect(address('https://me:secret@ha.example')?.origins).toEqual(['https://ha.example']);
  });

  test('the outside address comes second, and once', () => {
    const at = (outsideUrl: string) => address('https://ha.example', { outsideUrl })?.origins;
    expect(at('https://out.example/x')).toEqual(['https://ha.example', 'https://out.example']);
    expect(at('https://ha.example')).toEqual(['https://ha.example']);
    expect(at('nonsense')).toEqual(['https://ha.example']);
  });

  test('anything but http and https is refused', () => {
    for (const url of ['', 'ha.local', 'ftp://ha.local', 'file:///etc', 'javascript:alert(1)'])
      expect(address(url)).toBeNull();
  });

  test('missing or damaged settings mean not connected', () => {
    expect(address('http://ha.local', { homeKey: '' })).toBeNull();
    expect(toTarget({ ...toSettings({ haUrl: 'http://ha.local', homeKey: 'x' }) })).toBeNull();
    expect(toTarget(toSettings(undefined))).toBeNull();
    expect(toTarget(toSettings({ haUrl: 7, key: null }))).toBeNull();
    expect(toSettings(undefined).enabled).toBe(true);
  });
});

describe('what is sent', () => {
  const at = Date.UTC(2026, 0, 2, 3, 4, 5);

  test('a call', () => {
    expect(toPayload(CALL, 'change', at)).toEqual({
      reason: 'change',
      phase: 'in_call',
      in_call: true,
      lobby: false,
      camera: false,
      mic: true,
      healthy: true,
      sent_at: '2026-01-02T03:04:05.000Z',
    });
  });

  test('unknown is null and never false', () => {
    const state: MeetingState = {
      phase: 'unknown',
      mic: 'unknown',
      camera: 'unknown',
      health: 'degraded',
    };
    expect(toPayload(state, 'heartbeat', at)).toMatchObject({
      in_call: null,
      lobby: null,
      camera: null,
      mic: null,
      healthy: false,
    });
  });
});

/** A pretend Home Assistant, and everything that went over the line to it. */
function pretendHome(own = home, take: () => Reply = () => ({ result: 'accepted' })) {
  const sealed = new SealedHome(own);
  const heard: string[] = [];
  const taken: { message: object; browser: string }[] = [];
  const fetch = async (_: string, init: RequestInit) => {
    heard.push(String(init.body));
    const asked = JSON.parse(String(init.body)) as Asked;
    const reply = await sealed.answer(asked, (message, from) => {
      taken.push({ message, browser: from });
      return take();
    });
    return Response.json({ app: 'mind_the_meeting', ...reply });
  };
  return { fetch, heard, taken };
}

const report = async (fetch: Fetch, state = CALL) =>
  (await post(target, toPayload(state, 'change', 0), null, now, createSay(fetch))).delivery;
const failed = (problem: Delivery['problem']): Delivery => ({ status: 'failed', at: 5, problem });
const DELIVERED: Delivery = { status: 'delivered', at: 5 };

describe('what goes over the line', () => {
  test('a report reaches the Home Assistant that is meant, and only the box says what it is', async () => {
    const there = pretendHome();
    const requests: { url: string; init: RequestInit }[] = [];
    const delivery = await report((url, init) => {
      requests.push({ url, init });
      return there.fetch(url, init);
    });
    expect(delivery).toEqual(DELIVERED);
    expect(there.taken).toEqual([{ message: toPayload(CALL, 'change', 0), browser: browser.open }]);
    expect(requests).toHaveLength(2);
    for (const { url, init } of requests) {
      expect(url).toBe('http://ha.local:8123/api/mind_the_meeting/report');
      expect(init).toMatchObject({ method: 'POST', credentials: 'omit', redirect: 'error' });
    }
    const [question, message] = there.heard.map((text) => JSON.parse(text) as object);
    expect(question).toEqual({ version: 1 });
    expect(message).toEqual({ version: 1, key: browser.open, box: expect.any(String) });
  });

  test('every report is as long as any other', async () => {
    const { fetch, heard } = pretendHome();
    const off: MeetingState = { phase: 'none', mic: 'off', camera: 'off', health: 'ok' };
    const unknown = { phase: 'unknown', mic: 'unknown', camera: 'unknown' } as const;
    for (const state of [CALL, off, { ...unknown, health: 'degraded' } as const])
      for (const reason of ['change', 'heartbeat', 'test'] as const)
        await post(target, toPayload(state, reason, 0), null, now, createSay(fetch));
    expect(new Set(heard.filter((text) => text.includes('box')).map((t) => t.length)).size).toBe(1);
  });

  test('joining hides the name and the code too, and finds out whose home it is', async () => {
    const accepted = {
      result: 'accepted',
      name: 'Anna 2',
      outside: 'https://home.example',
    } as const;
    const { fetch, heard, taken } = pretendHome(home, () => accepted);
    const invitation = { origin: 'http://ha.local:8123', code: 'ABCDEFGHJK' };
    const wish = { name: 'Anna', choice: null };
    const joined = await join(invitation, { key: browser, ...wish }, createSay(fetch));
    expect(joined).toEqual({
      answer: { result: 'accepted', name: 'Anna 2' },
      outside: 'https://home.example',
      homeKey: home.open,
    });
    expect(taken.map(({ message }) => message)).toEqual([{ code: 'ABCDEFGHJK', ...wish }]);
    // With the quote, because four letters can be in a box by chance.
    for (const text of heard) expect(text).not.toMatch(/"Anna|ABCDEFGHJK/);
  });
});

describe('something else at the same address', () => {
  test('gets the question who is there, and nothing more', async () => {
    const other = pretendHome(await newKeyPair());
    expect(await report(other.fetch)).toEqual(failed('removed'));
    const says = (reply: object) => async (_: string, init: RequestInit) => {
      other.heard.push(String(init.body));
      return Response.json({ app: 'mind_the_meeting', ...reply });
    };
    for (const reply of [{ result: 'accepted' }, { result: 'accepted', box: 'AAAA' }, {}])
      expect(await report(says(reply))).toEqual(failed('no-answer'));
    expect(await report(says({ result: 'go-on' }))).toEqual(failed('no-answer'));
    expect(other.taken).toEqual([]);
    expect(new Set(other.heard)).toEqual(new Set(['{"version":1}']));
  });

  test('cannot open a report when it knows whom to pass for, or say that it arrived', async () => {
    const real = new SealedHome();
    const box = (await real.answer({}, () => ({ result: 'accepted' }))) as Required<Reply>;
    const heard: string[] = [];
    // What it heard at home: who Home Assistant is, and an answer to an earlier report.
    const mimic = (reply: object) => async (_: string, init: RequestInit) => {
      const text = String(init.body);
      if (!text.includes('box')) return Response.json({ app: 'mind_the_meeting', ...box });
      heard.push(text);
      return Response.json({ app: 'mind_the_meeting', ...reply });
    };
    const echo = { result: 'accepted', box: SEALED.answer.box };
    for (const reply of [{ result: 'accepted' }, echo])
      expect(await report(mimic(reply))).toEqual(failed('no-answer'));
    expect(heard).toHaveLength(2);
    for (const text of heard) expect(text).not.toMatch(/in_call|"camera/);
  });

  test('cannot make the box longer with a challenge of its own, until the length tells', async () => {
    let nested: unknown = 'x'.repeat(22);
    for (let i = 0; i < 250; i++) nested = [nested];
    for (const challenge of ['x'.repeat(400), nested, [], {}, 7, null]) {
      let asked = 0;
      const delivery = await report(async () => {
        asked++;
        return Response.json({
          app: 'mind_the_meeting',
          result: 'go-on',
          key: home.open,
          challenge,
        });
      });
      expect([delivery, asked]).toEqual([failed('no-answer'), 1]);
    }
  });
});

describe('how it went', () => {
  test('only Mind the Meeting itself can say that it arrived, whatever the status', async () => {
    for (const text of ['', 'OK', 'null', '[]', '{"result":"accepted"}', '<!doctype html>'])
      expect(await report(async () => new Response(text))).toEqual(failed('no-answer'));
  });

  test('what Mind the Meeting answers is passed on, to the question or to the message', async () => {
    for (const [result, problem] of [
      ['removed', 'removed'],
      ['starting', 'starting'],
      ['not-understood', 'version'],
      ['something new', 'version'],
      ['too-late', 'no-answer'],
    ] as const) {
      const reply = { result: result as HaReply['result'] };
      expect(await report(pretendHome(home, () => reply).fetch)).toEqual(failed(problem));
      const at = async () => Response.json({ app: 'mind_the_meeting', ...reply });
      expect(await report(at)).toEqual(failed(problem));
    }
  });

  test('no connection is no answer, and says nothing about the key', async () => {
    const { secret } = browser;
    const delivery = await report(() => Promise.reject(new TypeError(`Failed to fetch ${secret}`)));
    expect(delivery).toEqual(failed('no-answer'));
    expect(JSON.stringify(delivery)).not.toContain(secret);
  });

  test('a connection that is lost halfway is no answer, and the next report arrives', async () => {
    const there = pretendHome();
    let left = 1;
    const once: Fetch = (url, init) =>
      left-- > 0 ? there.fetch(url, init) : Promise.reject(new TypeError('Failed to fetch'));
    expect(await report(once)).toEqual(failed('no-answer'));
    expect(await report(there.fetch)).toEqual(DELIVERED);
  });
});
