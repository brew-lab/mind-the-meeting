import { describe, expect, test } from 'bun:test';
import type { Delivery, HaPayload, MeetingState } from '../shared/contract';
import { toSettings } from '../shared/settings';
import { isKey, newKey, post, toPayload, toTarget, type Fetch } from './home-assistant';

const KEY = 'a1'.repeat(32);
const target = { origins: ['http://ha.local:8123'], key: KEY };
const payload = {} as HaPayload;
const now = () => 5;

const address = (haUrl: string, { outsideUrl = '', key = KEY } = {}) =>
  toTarget({ haUrl, outsideUrl, key });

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
    expect(address('http://ha.local', { key: '' })).toBeNull();
    expect(toTarget(toSettings(undefined))).toBeNull();
    expect(toTarget(toSettings({ haUrl: 7, key: null }))).toBeNull();
    expect(toSettings(undefined).enabled).toBe(true);
  });

  test('every key is new', () => {
    const keys = Array.from({ length: 50 }, newKey);
    expect(new Set(keys).size).toBe(50);
    expect(keys.every(isKey)).toBe(true);
  });
});

describe('what is sent', () => {
  const at = Date.UTC(2026, 0, 2, 3, 4, 5);

  test('a call', () => {
    const state: MeetingState = { phase: 'in_call', mic: 'on', camera: 'off', health: 'ok' };
    expect(toPayload(state, 'change', at)).toEqual({
      version: 1,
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

describe('how it went', () => {
  const attempt = async (fetch: Fetch) => (await post(target, payload, null, now, fetch)).delivery;
  const failed = (problem: Delivery['problem']): Delivery => ({
    status: 'failed',
    at: 5,
    problem,
  });

  test('delivered', async () => {
    let asked: { url: string; init: RequestInit } | undefined;
    const delivery = await attempt(async (url, init) => {
      asked = { url, init };
      return Response.json({ app: 'mind_the_meeting', result: 'accepted' });
    });
    expect(delivery).toEqual({ status: 'delivered', at: 5 });
    expect(asked?.url).toBe('http://ha.local:8123/api/mind_the_meeting/report');
    expect(asked?.init).toMatchObject({ method: 'POST', credentials: 'omit', redirect: 'error' });
    expect(JSON.parse(String(asked?.init.body))).toEqual({ key: KEY });
  });

  test('only Mind the Meeting itself can say that it arrived, whatever the status', async () => {
    for (const text of ['', 'OK', 'null', '[]', '{"result":"accepted"}', '<!doctype html>'])
      expect(await attempt(async () => new Response(text))).toEqual(failed('no-answer'));
  });

  test('what Mind the Meeting answers is passed on', async () => {
    const answer = (result: string, status: number) => () =>
      attempt(async () => Response.json({ app: 'mind_the_meeting', result }, { status }));
    expect(await answer('removed', 410)()).toEqual(failed('removed'));
    expect(await answer('starting', 503)()).toEqual(failed('starting'));
    expect(await answer('not-understood', 400)()).toEqual(failed('version'));
    expect(await answer('something new', 200)()).toEqual(failed('version'));
  });

  test('no connection is no answer, and says nothing about the key', async () => {
    const delivery = await attempt(() => Promise.reject(new TypeError(`Failed to fetch ${KEY}`)));
    expect(delivery).toEqual(failed('no-answer'));
    expect(JSON.stringify(delivery)).not.toContain(KEY);
  });
});
