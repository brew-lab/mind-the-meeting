import { describe, expect, test } from 'bun:test';
import type { PageSigns, Reading } from '../shared/contract';
import { CANNOT_TELL } from './merge';
import {
  accepted,
  answers,
  CALL,
  down,
  LOBBY,
  meetTab,
  MUTED,
  NONE,
  SETTINGS,
  settled,
  World,
} from './testing';

type Background = ReturnType<World['start']>;

const SECOND = 1000;
const MINUTE = 60 * SECOND;

/** What Home Assistant should show for a reading. */
const shown = ({ phase, mic, camera }: Reading) => ({
  phase,
  mic: mic === 'on',
  camera: camera === 'on',
});

async function started(world = new World()): Promise<{ world: World; bg: Background }> {
  const bg = world.start();
  await bg.started();
  return { world, bg };
}

/** A tab whose page shows something new and says so. */
async function show(world: World, bg: Background, reading: Reading, id = 1): Promise<void> {
  const others = world.tabs.filter((tab) => tab.id !== id);
  const tab = meetTab(reading, { id });
  world.tabs = [...others, tab];
  await bg.read(tab, reading);
  await settled();
}

async function tick(world: World, bg: Background, passed = 30 * SECOND): Promise<void> {
  world.now += passed;
  await bg.tick();
}

describe('telling Home Assistant', () => {
  test('nothing is sent until something is on', async () => {
    const { world, bg } = await started();
    await show(world, bg, NONE);
    expect(world.received).toEqual([]);
    expect(world.alarm).toBeNull();
  });

  test('every change is sent once, and heartbeats run until it is over', async () => {
    const { world, bg } = await started();
    await show(world, bg, LOBBY);
    await show(world, bg, CALL);
    await show(world, bg, CALL);
    expect(world.phases).toEqual(['lobby', 'in_call']);
    expect(world.alarm).toBe(0.5);
    await tick(world, bg);
    expect(world.last).toMatchObject({ ...shown(CALL), reason: 'heartbeat' });
    await show(world, bg, NONE);
    expect(world.last).toMatchObject({ ...shown(NONE), reason: 'change' });
    expect(world.alarm).toBeNull();
    await tick(world, bg);
    expect(world.received).toHaveLength(4);
  });

  test('one request at a time, and only the newest state follows it', async () => {
    const { world, bg } = await started();
    let answer = () => {};
    let open = 0;
    let most = 0;
    world.reply = () => {
      most = Math.max(most, ++open);
      return new Promise((resolve) => {
        answer = () => {
          open--;
          resolve(accepted());
        };
      });
    };
    await show(world, bg, LOBBY);
    await show(world, bg, CALL);
    const beat = tick(world, bg);
    await settled();
    await show(world, bg, MUTED);
    expect(world.phases).toEqual(['lobby']);
    answer();
    await settled();
    expect(world.received).toHaveLength(2);
    expect(world.last).toMatchObject(shown(MUTED));
    answer();
    await beat;
    expect(world.received).toHaveLength(2);
    expect(most).toBe(1);
  });

  test('going back to what was sent before a failure is still sent', async () => {
    const { world, bg } = await started();
    await show(world, bg, CALL);
    world.reply = down;
    await show(world, bg, MUTED);
    world.reply = accepted;
    await show(world, bg, CALL);
    expect(world.last).toMatchObject(shown(CALL));
    expect(world.received).toHaveLength(3);
  });

  test('a failure waits for the next heartbeat', async () => {
    const { world, bg } = await started();
    world.reply = down;
    await show(world, bg, CALL);
    await bg.refresh();
    expect(world.received).toHaveLength(1);
    world.reply = accepted;
    await tick(world, bg);
    expect(world.received).toHaveLength(2);
    expect((await bg.status()).delivery.status).toBe('delivered');
  });

  test('an undelivered end is retried every 30 s for 5 min, then every 5 min, until it arrives', async () => {
    const { world, bg } = await started();
    await show(world, bg, CALL);
    world.reply = down;
    await show(world, bg, NONE);
    for (let i = 0; i < 9; i++) await tick(world, bg);
    expect(world.alarm).toBe(0.5);
    await tick(world, bg);
    expect(world.alarm).toBe(5);
    const before = world.received.length;
    await tick(world, bg, 5 * MINUTE);
    expect(world.received).toHaveLength(before + 1);
    expect(world.alarm).toBe(5);
    world.reply = accepted;
    await tick(world, bg, 5 * MINUTE);
    expect(world.last).toMatchObject(shown(NONE));
    expect(world.alarm).toBeNull();
  });

  test('what Home Assistant ignores while it restarts is sent again', async () => {
    const { world, bg } = await started();
    await show(world, bg, CALL);
    // It answers, but the integration is not there yet. Then it is, but not ready.
    world.reply = down;
    await show(world, bg, NONE);
    expect((await bg.status()).delivery).toMatchObject({ problem: 'no-answer' });
    world.reply = answers({ result: 'starting' });
    await tick(world, bg);
    expect((await bg.status()).delivery).toMatchObject({ problem: 'starting' });
    world.reply = accepted;
    await tick(world, bg);
    expect(world.phases).toEqual(['in_call', 'none', 'none', 'none']);
    expect(world.alarm).toBeNull();
  });

  test('that nobody knows this browser is not believed for good, because anybody can say it', async () => {
    const { world, bg } = await started();
    await show(world, bg, CALL);
    world.reply = answers({ result: 'removed' });
    // Over a minute of heartbeats, after which the badge says so.
    for (let i = 0; i < 4; i++) await tick(world, bg);
    expect((await bg.status()).delivery).toMatchObject({ status: 'failed', problem: 'removed' });
    expect(world.badge.text).toBe('!');
    await show(world, bg, NONE);
    expect((await bg.status()).delivery).toMatchObject({ problem: 'removed' });
    // Back home, where it is known.
    world.reply = accepted;
    await tick(world, bg);
    expect(world.last).toMatchObject(shown(NONE));
    expect(world.alarm).toBeNull();
    expect((await bg.status()).delivery).toMatchObject({ status: 'delivered' });
  });

  test('a full disk does not keep anything from being sent', async () => {
    const { world, bg } = await started();
    world.diskFull = true;
    await show(world, bg, CALL);
    await tick(world, bg);
    await show(world, bg, MUTED);
    await show(world, bg, NONE);
    expect(world.phases).toEqual(['in_call', 'in_call', 'in_call', 'none']);
    expect(world.received[2]).toMatchObject(shown(MUTED));
    expect(world.complaints).toContain('Could not write down what Home Assistant knows');
  });

  test('the address that worked last is tried first, and the other one after it', async () => {
    const world = new World();
    const [inside, outside] = [SETTINGS.haUrl, 'https://home.example'];
    world.settings = { ...SETTINGS, outsideUrl: outside };
    const { bg } = await started(world);
    const asked = () => world.received.splice(0).map(({ url }) => new URL(url).origin);
    let reachable = inside;
    world.reply = () => (new URL(world.last!.url).origin === reachable ? accepted() : down());
    await show(world, bg, CALL);
    expect(asked()).toEqual([inside]);
    // The laptop leaves the house.
    reachable = outside;
    await tick(world, bg);
    // Also after the worker slept.
    const next = world.start();
    await tick(world, next);
    expect(asked()).toEqual([inside, outside, outside]);
    expect((await next.status()).delivery.status).toBe('delivered');
    reachable = inside;
    await tick(world, next);
    expect(asked()).toEqual([outside, inside]);
  });

  test("somebody else's Home Assistant at the same address does not end it", async () => {
    const world = new World();
    world.settings = { ...SETTINGS, outsideUrl: 'https://home.example' };
    const { bg } = await started(world);
    world.reply = () =>
      world.last!.url.startsWith('https:') ? accepted() : answers({ result: 'removed' })();
    await show(world, bg, CALL);
    expect((await bg.status()).delivery.status).toBe('delivered');
  });
});

describe('following an invitation', () => {
  const invitation = { origin: 'http://homeassistant.local:8123', code: 'ABCDEFGHJK' };

  async function invited() {
    const world = new World();
    world.local.clear();
    world.session.set('invitation', invitation);
    world.tabs = [meetTab('no script', { hidden: CALL })];
    return { ...(await started(world)), world };
  }

  test('nothing is read or sent before, and the call is told right after', async () => {
    const { world, bg } = await invited();
    await tick(world, bg);
    await bg.tabChanged(world.tabs[0]!, { page: true });
    await bg.read(world.tabs[0]!, CALL);
    expect(world.reads).toBe(false);
    expect(world.tabs[0]!.page).toBe('no script');
    expect(await bg.status()).toMatchObject({ configured: false, state: NONE });
    expect(world.badge).toEqual({
      text: '',
      title: 'Mind the Meeting: not connected to Home Assistant yet',
    });
    expect([world.received, world.joins, world.recorded]).toEqual([[], [], []]);

    world.reply = answers({ result: 'accepted', name: 'Anna 2', outside: 'https://home.example' });
    expect(await bg.join('Anna', null)).toEqual({ result: 'accepted', name: 'Anna 2' });
    await settled();
    const { key } = world.settings;
    expect(key).toEqual({ open: expect.any(String), secret: expect.any(String) });
    expect(world.joins).toEqual([
      {
        url: 'http://homeassistant.local:8123/api/mind_the_meeting/join',
        code: 'ABCDEFGHJK',
        name: 'Anna',
        choice: null,
        // Whose home it is turns out when it answers.
        as: { key: key!, homeKey: null },
      },
    ]);
    expect(world.settings).toEqual({
      haUrl: 'http://homeassistant.local:8123',
      outsideUrl: 'https://home.example',
      name: 'Anna 2',
      homeKey: 'home',
      key,
      enabled: true,
      trying: false,
    });
    expect(world.reads).toBe(true);
    expect(world.last).toMatchObject({ ...shown(CALL), as: { key: key!, homeKey: 'home' } });
    expect((await bg.status()).delivery.status).toBe('delivered');
    // Used up.
    expect(await bg.join('Anna', null)).toEqual({ result: 'no-invitation' });
  });

  test('sensors do not start as unknown when nothing is on', async () => {
    const { world, bg } = await invited();
    world.tabs = [];
    await bg.join('Anna', null);
    expect(world.last).toMatchObject({ ...shown(NONE), reason: 'test' });
    expect(world.alarm).toBeNull();
  });

  test('a refusal changes nothing, and the question about a name can be answered', async () => {
    const { world, bg } = await invited();
    for (const result of ['taken', 'no-invitation', 'starting'] as const) {
      world.reply = answers({ result });
      expect(await bg.join('Anna', null)).toEqual({ result });
    }
    world.reply = answers({ result: 'not-understood' });
    expect(await bg.join('Anna', null)).toEqual({ result: 'version' });
    world.reply = down;
    expect(await bg.join('Anna', null)).toEqual({ result: 'no-answer' });
    expect((await bg.status()).configured).toBe(false);
    expect([world.reads, world.received]).toEqual([false, []]);
    world.reply = accepted;
    await bg.join('Anna', 'replace');
    expect(world.joins.at(-1)).toMatchObject({ choice: 'replace' });
    expect((await bg.status()).configured).toBe(true);
  });

  test('a lost answer is asked for again with the same key', async () => {
    const { world, bg } = await invited();
    world.reply = down;
    expect(await bg.join('Anna', null)).toEqual({ result: 'no-answer' });
    world.reply = accepted;
    await bg.join('Anna', null);
    const [first, second] = world.joins;
    expect(second?.as).toEqual(first?.as);
  });

  test('an outside address without encryption is not used', async () => {
    const { world, bg } = await invited();
    world.reply = answers({ result: 'accepted', name: 'Anna', outside: 'http://home.example' });
    await bg.join('Anna', null);
    expect(world.settings.outsideUrl).toBe('');
  });

  test('coming back after disconnecting keeps the key, and another home hears goodbye', async () => {
    const { world, bg } = await started();
    await show(world, bg, CALL);
    world.session.set('invitation', invitation);
    await bg.join('Anna', null);
    await settled();
    const sent = world.received.map(({ url, phase }) => [new URL(url).hostname, phase]);
    expect(sent.slice(0, 3)).toEqual([
      ['ha.local', 'in_call'],
      ['ha.local', 'none'],
      ['homeassistant.local', 'in_call'],
    ]);
    expect(world.settings.key).toEqual(SETTINGS.key);
  });
});

describe('trying it without Home Assistant', () => {
  const TRYING = { ...SETTINGS, haUrl: '', trying: true };

  async function trying() {
    const world = new World();
    world.local.clear();
    world.tabs = [meetTab('no script', { hidden: CALL })];
    const { bg } = await started(world);
    world.dismissed = [];
    world.settings = TRYING;
    await bg.setupChanged();
    await settled();
    return { world, bg };
  }

  test('the call is shown here and sent nowhere', async () => {
    const { world, bg } = await trying();
    expect(world.reads).toBe(true);
    expect(await bg.status()).toMatchObject({ configured: false, trying: true, state: CALL });
    expect(world.badge.title).toEndWith('Only shown here, not sent');
    await show(world, bg, MUTED);
    await tick(world, bg);
    expect(await bg.status()).toMatchObject({ state: MUTED, delivery: { status: 'never' } });
    expect([world.received, world.joins]).toEqual([[], []]);
  });

  test('a call that nobody has looked at yet is not "not in a call"', async () => {
    const world = new World();
    world.local.clear();
    const slow = meetTab('no script', {
      hidden: new Promise((show) => setTimeout(show, 20, CALL)),
    });
    // The one that is read at once is not in a call, which says nothing about the other.
    world.tabs = [slow, meetTab(NONE, { id: 2 })];
    const { bg } = await started(world);
    world.settings = TRYING;
    const ready = bg.setupChanged();
    expect((await bg.status()).state).toEqual({ ...CANNOT_TELL, health: 'ok' });
    await settled();
    expect((await bg.status()).state).toEqual({ ...CANNOT_TELL, health: 'ok' });
    await ready;
    expect((await bg.status()).state).toEqual({ ...CALL, health: 'ok' });
    const shown = world.broadcasts.filter(({ status }) => status.trying);
    expect(shown.map(({ status }) => status.state.phase)).not.toContain('none');
  });

  test('stopping it stops the reading and forgets what was seen', async () => {
    const { world, bg } = await trying();
    world.settings = { ...TRYING, trying: false };
    await bg.setupChanged();
    expect([world.reads, world.dismissed]).toEqual([false, [world.tabs[0]!.id]]);
    expect(await bg.status()).toMatchObject({ trying: false, state: NONE });
    expect(world.alarm).toBeNull();
  });

  test('it is over when the browser closes', async () => {
    const { world } = await trying();
    world.session.clear();
    const { bg } = await started(world);
    expect(world.reads).toBe(false);
    expect(world.settings).toEqual({ ...TRYING, trying: false });
    expect(await bg.status()).toMatchObject({ trying: false, state: NONE });
  });

  test('connecting ends it, so that disconnecting stops the reading', async () => {
    const { world, bg } = await trying();
    world.session.set('invitation', { origin: SETTINGS.haUrl, code: 'ABCDEFGHJK' });
    world.reply = answers({ result: 'accepted', name: 'Anna' });
    await bg.join('Anna', null);
    await settled();
    expect(await bg.status()).toMatchObject({ configured: true, trying: false, state: CALL });
    expect(world.last).toMatchObject(shown(CALL));
    world.settings = { ...world.settings, haUrl: '' };
    await bg.setupChanged();
    expect(world.reads).toBe(false);
    expect(await bg.status()).toMatchObject({ trying: false, state: NONE });
  });
});

describe('settings', () => {
  test('without an address nothing is sent, and adding one during a call sends the call', async () => {
    const world = new World();
    world.local.clear();
    const { bg } = await started(world);
    await show(world, bg, CALL);
    expect(world.received).toEqual([]);
    expect(await bg.status()).toMatchObject({ configured: false, delivery: { status: 'never' } });
    expect((await bg.test()).problem).toBe('not-set-up');
    world.settings = SETTINGS;
    // Something else can notice the new address first. That is no reason to say it twice.
    await Promise.all([bg.refresh(), bg.setupChanged()]);
    await bg.setupChanged();
    expect(world.received).toHaveLength(1);
    expect(world.last).toMatchObject(shown(CALL));
  });

  test('pausing during a call says it is over, even when that takes another try', async () => {
    const { world, bg } = await started();
    await show(world, bg, CALL);
    world.reply = down;
    world.settings = { ...SETTINGS, enabled: false };
    await bg.setupChanged();
    world.reply = accepted;
    await tick(world, bg);
    expect(world.last).toMatchObject(shown(NONE));
    const { length } = world.received;
    await show(world, bg, MUTED);
    await tick(world, bg);
    expect(world.received).toHaveLength(length);
    expect((await bg.status()).state).toMatchObject(MUTED);
    world.settings = SETTINGS;
    await bg.setupChanged();
    expect(world.last).toMatchObject(shown(MUTED));
  });

  test('a new key during a call ends it for the old one first', async () => {
    const { world, bg } = await started();
    await show(world, bg, CALL);
    world.settings = { ...SETTINGS, key: { open: 'new', secret: 'b2b2' } };
    await bg.setupChanged();
    const sent = world.received.map(({ as, phase }) => [as.key.open, phase]);
    expect(sent).toEqual([
      ['anna', 'in_call'],
      ['anna', 'none'],
      ['new', 'in_call'],
    ]);
  });

  test('disconnecting says goodbye, and stops reading Meet', async () => {
    const { world, bg } = await started();
    await show(world, bg, CALL);
    expect([world.session.get('route'), world.checksEnded]).toEqual(['http://ha.local:8123', 0]);
    world.settings = { ...SETTINGS, haUrl: '', outsideUrl: '', name: '' };
    await bg.setupChanged();
    expect([world.session.get('route'), world.checksEnded]).toEqual([null, 1]);
    expect(world.last).toMatchObject(shown(NONE));
    expect([world.reads, world.dismissed]).toEqual([false, [1]]);
    expect(world.alarm).toBeNull();
    // A page that did not hear it goes on talking.
    await show(world, bg, MUTED);
    expect(world.received).toHaveLength(2);
    expect(await bg.status()).toMatchObject({ configured: false, state: NONE });
    expect(JSON.stringify([...world.session])).not.toContain('a1a1');
  });

  test('a failed test between calls is not retried', async () => {
    const { world, bg } = await started();
    world.reply = down;
    expect(await bg.test()).toMatchObject({ status: 'failed', problem: 'no-answer' });
    await settled();
    expect(world.last).toMatchObject({ ...shown(NONE), reason: 'test' });
    expect(world.alarm).toBeNull();
  });
});

describe('tabs', () => {
  test('closing the tab, leaving Meet, a crash and discarding all end the call', async () => {
    const ends: ((world: World, bg: Background) => Promise<void>)[] = [
      (world, bg) => {
        world.tabs = [];
        return bg.tabClosed(1);
      },
      (world, bg) => {
        world.tabs = [meetTab('no script', { url: undefined, status: 'loading' })];
        return bg.tabChanged(world.tabs[0]!, { page: true });
      },
      (world, bg) => {
        world.tabs = [meetTab('no script', { status: 'unloaded' })];
        return bg.tabChanged(world.tabs[0]!, { page: true });
      },
      // The browser did not say anything: the heartbeat finds out.
      (world, bg) => {
        world.tabs = [];
        return tick(world, bg);
      },
    ];
    for (const end of ends) {
      const { world, bg } = await started();
      await show(world, bg, CALL);
      await end(world, bg);
      expect(world.phases).toEqual(['in_call', 'none']);
      expect(world.alarm).toBeNull();
    }
  });

  test("a closed tab's last words are ignored", async () => {
    const { world, bg } = await started();
    await show(world, bg, CALL);
    const [tab] = world.tabs;
    world.tabs = [];
    await bg.tabClosed(1);
    await bg.read(tab!, CALL);
    await settled();
    expect(world.phases).toEqual(['in_call', 'none']);
  });

  test('a call goes on in another tab when one is closed', async () => {
    const { world, bg } = await started();
    await show(world, bg, CALL, 1);
    await show(world, bg, MUTED, 2);
    world.tabs = world.tabs.filter(({ id }) => id !== 1);
    await bg.tabClosed(1);
    expect(world.last).toMatchObject(shown(MUTED));
  });

  test('a call goes on when access to Meet is withdrawn but its page still answers', async () => {
    const { world, bg } = await started();
    await show(world, bg, CALL);
    world.tabs[0]!.url = undefined;
    await tick(world, bg);
    expect(world.phases).toEqual(['in_call', 'in_call']);
  });

  test('a slow answer does not overwrite what the tab said meanwhile', async () => {
    const { world, bg } = await started();
    await show(world, bg, CALL);
    let answer = (_: Reading) => {};
    const slow = new Promise<Reading>((resolve) => (answer = resolve));
    world.tabs = [meetTab(slow as never)];
    const beat = tick(world, bg);
    await settled();
    await bg.read(world.tabs[0]!, NONE);
    answer(CALL);
    await beat;
    await settled();
    expect((await bg.status()).state.phase).toBe('none');
    expect(world.last).toMatchObject(shown(NONE));
  });

  test('a tab that stops answering becomes unknown and never off', async () => {
    const { world, bg } = await started();
    await show(world, bg, CALL);
    world.tabs[0]!.page = 'frozen';
    await tick(world, bg);
    expect(world.last?.phase).toBe('in_call');
    await tick(world, bg);
    expect(world.last).toMatchObject({ in_call: null, mic: null, camera: null });
  });

  test('a tab that stops answering is not off either when another one waits to join', async () => {
    const { world, bg } = await started();
    await show(world, bg, CALL, 1);
    await show(world, bg, { phase: 'lobby', mic: 'off', camera: 'off' }, 2);
    world.tabs.find(({ id }) => id === 1)!.page = 'frozen';
    await tick(world, bg);
    await tick(world, bg);
    expect(world.last).toMatchObject({ in_call: null, mic: null, camera: null });
  });

  test('sound without a call becomes a problem, by timer or by heartbeat', async () => {
    const { world, bg } = await started();
    await show(world, bg, NONE);
    const [tab] = world.tabs;
    tab!.audible = true;
    await bg.tabChanged(tab!, { page: false });
    expect(world.alarm).toBe(0.5);
    expect(world.wakeAt).toBe(world.now + 20 * SECOND);
    world.now += 20 * SECOND;
    await bg.refresh();
    expect(world.last).toMatchObject({ phase: 'unknown', camera: null, healthy: false });
    expect(world.badge.text).toBe('!');
    // A pause in the conversation does not mean that the call is over, until it has lasted a while.
    tab!.audible = false;
    await bg.tabChanged(tab!, { page: false });
    await tick(world, bg);
    expect(world.last).toMatchObject({ phase: 'unknown', camera: null, healthy: false });
    expect(world.wakeAt).toBe(world.now + 30 * SECOND);
    await tick(world, bg);
    expect(world.last).toMatchObject({ ...shown(NONE), healthy: true });
    expect(world.alarm).toBeNull();
  });

  test('a conversation with pauses in a call that cannot be read is noticed', async () => {
    const { world, bg } = await started();
    await show(world, bg, NONE);
    const [tab] = world.tabs;
    for (const audible of [true, false, true]) {
      tab!.audible = audible;
      await bg.tabChanged(tab!, { page: false });
      world.now += (audible ? 10 : 4) * SECOND;
    }
    await bg.refresh();
    expect(world.last).toMatchObject({ phase: 'unknown', camera: null, healthy: false });
  });

  test('Meet tabs that could not be read are read once access to Meet is given', async () => {
    const { world, bg } = await started();
    world.meetAllowed = false;
    world.tabs = [meetTab('no script', { url: undefined })];
    await bg.setupChanged();
    expect(await bg.status()).toMatchObject({ meetAllowed: false });
    expect(world.badge.text).toBe('!');
    world.meetAllowed = true;
    world.tabs = [meetTab('no script', { hidden: CALL })];
    await bg.tick();
    expect(world.last).toMatchObject(shown(CALL));
    expect(world.badge.text).toBe('');
  });

  test('other tabs are left alone', async () => {
    const { world, bg } = await started();
    const tab = meetTab('no script', { id: 9, url: 'https://example.com/', audible: true });
    world.tabs = [tab];
    await bg.tabChanged(tab, { page: true });
    expect(world.received).toEqual([]);
    expect(await bg.status()).toMatchObject({ state: NONE });
  });
});

describe('starting', () => {
  test('finds a call that was going on before the extension was installed', async () => {
    const world = new World();
    world.tabs = [
      meetTab(NONE, { id: 1 }),
      meetTab('no script', { id: 2, hidden: CALL }),
      meetTab('no script', { id: 3 }), // an error page
      meetTab('no script', { id: 4, status: 'loading', hidden: CALL }),
    ];
    await started(world);
    expect(world.phases).toEqual(['in_call']);
    expect(world.tabs[3]!.page).toBe('no script');
  });

  test('an update during a call does not say that the call is over', async () => {
    const { world, bg } = await started();
    await show(world, bg, CALL);
    world.session.clear();
    let load = (_: Reading) => {};
    const hidden = new Promise<Reading>((resolve) => (load = resolve));
    world.tabs = [meetTab(NONE, { id: 1 }), meetTab('no script', { id: 2, hidden })];
    const updated = world.start();
    const starting = updated.started();
    // The quicker tab speaks up while the other is still being looked at.
    await updated.read(world.tabs[0]!, NONE);
    await settled();
    load(CALL);
    await starting;
    await settled();
    expect(world.phases).not.toContain('none');
    expect(world.last).toMatchObject(shown(CALL));
  });

  test('a meeting that is too busy to answer at an update is unknown until it does', async () => {
    const { world, bg } = await started();
    await show(world, bg, CALL);
    world.session.clear();
    world.tabs = [meetTab('frozen')];
    const updated = world.start();
    await updated.started();
    expect(world.phases).toEqual(['in_call', 'unknown']);
    // Without the alarm nothing would ever look at this tab again.
    expect(world.alarm).toBe(0.5);
    world.tabs = [meetTab('no script', { hidden: MUTED })];
    await tick(world, updated);
    expect(world.last).toMatchObject(shown(MUTED));
  });

  test('a tab in which the script never arrives holds up nothing else', async () => {
    const world = new World();
    world.tabs = [
      meetTab(CALL, { id: 1 }),
      meetTab('no script', { id: 2, hidden: new Promise<Reading>(() => {}) }),
    ];
    const { bg } = await started(world);
    expect(world.phases).toEqual(['in_call']);
    await tick(world, bg);
    expect(world.phases).toEqual(['in_call', 'in_call']);
  });

  test('says that a call is over after the browser crashed in it, and keeps trying', async () => {
    const { world, bg } = await started();
    await show(world, bg, CALL);
    world.crash();
    world.now += 60 * MINUTE;
    world.reply = down;
    const next = world.start();
    await next.started();
    expect(world.last).toMatchObject(shown(NONE));
    expect(world.alarm).toBe(0.5);
    world.reply = accepted;
    await tick(world, next);
    expect(world.alarm).toBeNull();
    expect(world.received).toHaveLength(3);
  });

  test('says nothing after a normal end', async () => {
    const { world, bg } = await started();
    await show(world, bg, CALL);
    await show(world, bg, NONE);
    world.crash();
    await started(world);
    expect(world.received).toHaveLength(2);
  });
});

describe('the worker dying at any step', () => {
  /** Runs `event` in a worker that dies after `steps`. Resolves to whether the event was over by then. */
  async function dieAfter(world: World, steps: number, event: () => Promise<unknown>) {
    world.stepsLeft = steps;
    const finished = await Promise.race([event().then(() => true), settled().then(() => false)]);
    await settled();
    const survived = world.stepsLeft > 0;
    world.stepsLeft = Infinity;
    return { finished, survived };
  }

  /** Tries `check` with every number of steps until the worker survives. */
  async function atEveryStep(check: (steps: number) => Promise<{ survived: boolean }>) {
    let steps = 0;
    while (!(await check(steps)).survived) steps++;
    // Otherwise this tested nothing.
    expect(steps).toBeGreaterThan(10);
  }

  for (const [name, from, to] of [
    ['joining', NONE, CALL],
    ['muting', CALL, MUTED],
    ['leaving', CALL, NONE],
  ] as const) {
    test(`while ${name}`, async () => {
      await atEveryStep(async (steps) => {
        const { world, bg } = await started();
        await show(world, bg, from);
        world.tabs = [meetTab(to)];
        const { finished, survived } = await dieAfter(world, steps, () =>
          bg.read(world.tabs[0]!, to),
        );
        const next = world.start();
        // The content script repeats what nobody took. Anything else is up to the alarm.
        if (!finished) await next.read(world.tabs[0]!, to);
        else if (world.alarm !== null) await tick(world, next);
        await settled();
        expect({ steps, ...world.last }).toMatchObject({ steps, ...shown(to) });
        expect({ steps, alarm: world.alarm }).toEqual({
          steps,
          alarm: to === NONE ? null : 0.5,
        });
        return { survived };
      });
    });
  }

  test('while connecting', async () => {
    await atEveryStep(async (steps) => {
      const world = new World();
      world.local.clear();
      world.session.set('invitation', { origin: SETTINGS.haUrl, code: 'ABCDEFGHJK' });
      world.tabs = [meetTab('no script', { hidden: CALL })];
      const { bg } = await started(world);
      const { finished, survived } = await dieAfter(world, steps, () => bg.join('Anna', null));
      // Chrome starts the worker again for the next event, whatever that is.
      const next = world.start();
      await next.started();
      // The window got no answer, so the user presses the button again.
      if (!finished) await next.join('Anna', null);
      await settled();
      expect({ steps, ...world.last }).toMatchObject({ steps, ...shown(CALL) });
      expect({ steps, reads: world.reads, alarm: world.alarm }).toEqual({
        steps,
        reads: true,
        alarm: 0.5,
      });
      expect(new Set(world.joins.map(({ as }) => JSON.stringify(as))).size).toBe(1);
      return { survived };
    });
  });

  test('while the tab is closed', async () => {
    await atEveryStep(async (steps) => {
      const { world, bg } = await started();
      await show(world, bg, CALL);
      world.tabs = [];
      const { survived } = await dieAfter(world, steps, () => bg.tabClosed(1));
      if (world.alarm !== null) await tick(world, world.start());
      expect({ steps, ...world.last }).toMatchObject({ steps, ...shown(NONE) });
      expect({ steps, alarm: world.alarm }).toEqual({ steps, alarm: null });
      return { survived };
    });
  });

  test('while a tab closes right after joining', async () => {
    await atEveryStep(async (steps) => {
      const { world, bg } = await started();
      world.tabs = [meetTab(CALL)];
      const { survived } = await dieAfter(world, steps, async () => {
        const [tab] = world.tabs;
        const reading = bg.read(tab!, CALL);
        world.tabs = [];
        await Promise.all([reading, bg.tabClosed(1)]);
      });
      if (world.alarm !== null) await tick(world, world.start());
      // Nothing needs saying when Home Assistant never heard of the call.
      expect({ steps, phase: world.last?.phase ?? 'none' }).toEqual({ steps, phase: 'none' });
      expect({ steps, alarm: world.alarm }).toEqual({ steps, alarm: null });
      return { survived };
    });
  });

  test('with the whole browser, while joining', async () => {
    await atEveryStep(async (steps) => {
      const { world, bg } = await started();
      world.tabs = [meetTab(CALL)];
      const { survived } = await dieAfter(world, steps, () => bg.read(world.tabs[0]!, CALL));
      world.crash();
      await world.start().started();
      // Nothing needs saying when Home Assistant never heard of the call.
      expect({ steps, phase: world.last?.phase ?? 'none' }).toEqual({ steps, phase: 'none' });
      return { survived };
    });
  });

  test('while starting after a crash', async () => {
    await atEveryStep(async (steps) => {
      const { world, bg } = await started();
      await show(world, bg, CALL);
      world.crash();
      const { survived } = await dieAfter(world, steps, () => world.start().started());
      // Until the worker is ready, the next event of any kind makes it start over. After that, only the alarm helps.
      if (!world.session.has('ready')) await world.start().started();
      if (world.alarm !== null) await tick(world, world.start());
      expect({ steps, phase: world.last?.phase }).toEqual({ steps, phase: 'none' });
      expect(world.alarm).toBeNull();
      return { survived };
    });
  });
});

describe('the guided check and open pages', () => {
  test('a step is compared with a fresh reading of the pages', async () => {
    const { world, bg } = await started();
    await show(world, bg, CALL);
    world.tabs[0]!.page = MUTED;
    expect((await bg.checkStep('muted')).detected).toEqual(MUTED);
    await settled();
    expect(world.last).toMatchObject(shown(MUTED));
  });

  test('a step comes with what each Meet tab showed, and says when one did not answer', async () => {
    const { world, bg } = await started();
    const none = Object.fromEntries(
      ['exitHeading', 'leaveButton', 'leaveIcon', 'closed_caption', 'closed_caption_off', 'chat']
        .concat(['computer_arrow_up', 'present_to_all', 'screen_share', 'tile', 'person'])
        .map((sign) => [sign, 0]),
    ) as PageSigns['found'];
    const tab: PageSigns = {
      page: { window: 'tab', address: '/code', width: 1280, hidden: true, icons: 3 },
      found: none,
      shown: none,
      toggles: [],
    };
    const floating: PageSigns = { ...tab, page: { ...tab.page, window: 'floating' } };
    const private_ = { ...tab, title: 'Quarterly turnip planning' };
    world.tabs = [
      meetTab(CALL, { id: 1, signs: [private_, floating] }),
      meetTab('frozen', { id: 2 }),
      meetTab('no script', { id: 3 }),
    ];
    expect((await bg.checkStep('joined')).signs).toEqual([tab, floating, null, null]);
  });

  test('a step that is confirmed too soon gets a second look', async () => {
    const { world, bg } = await started();
    await show(world, bg, CALL);
    const step = bg.checkStep('left');
    await settled();
    world.tabs[0]!.page = NONE;
    expect((await step).detected).toEqual(NONE);
  });

  test('a step gets what the page shows, even when that is not believed', async () => {
    const { world, bg } = await started();
    world.tabs = [meetTab(NONE, { audible: true })];
    await bg.tabChanged(world.tabs[0]!, { page: true });
    world.now += 20 * SECOND;
    await bg.refresh();
    expect((await bg.status()).state.health).toBe('degraded');
    expect((await bg.checkStep('joined')).detected).toEqual(NONE);
  });

  test('changed readings are recorded once', async () => {
    const { world, bg } = await started();
    await show(world, bg, CALL);
    await tick(world, bg);
    await show(world, bg, NONE);
    expect(world.recorded).toEqual([CALL, NONE]);
  });

  test('open pages hear about changes, with nothing in it that says which meeting', async () => {
    const { world, bg } = await started();
    world.broadcasts = [];
    await show(world, bg, CALL);
    expect(world.broadcasts.at(-1)?.status).toMatchObject({
      state: CALL,
      delivery: { status: 'delivered' },
    });
    const kept = JSON.stringify([[...world.local], [...world.session], world.received]);
    expect(kept).not.toMatch(/abc-defg-hij|meet\.google/);
    expect(JSON.stringify([world.broadcasts, world.badge, world.complaints])).not.toContain('a1a1');
  });
});
