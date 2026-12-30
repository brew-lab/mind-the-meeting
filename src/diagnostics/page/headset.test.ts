import { afterAll, beforeEach, expect, test } from 'bun:test';
import { offerHeadset, wants } from './headset';

class HIDDevice extends EventTarget {}

let chosen: unknown[];
let reports: string[];
let hid: any;

const realWindow = globalThis.window;
afterAll(() => void (globalThis.window = realWindow));

beforeEach(() => {
  chosen = [];
  reports = [];
  /** Stands in for the browser's WebHID, whose chooser cannot be used in a headless browser. */
  class HID {
    async getDevices(): Promise<unknown[]> {
      return ['real'];
    }
    async requestDevice(request?: object): Promise<unknown[]> {
      if (!request) throw new TypeError('1 argument required');
      return chosen;
    }
  }
  Object.assign(globalThis, { window: { HID, HIDDevice } });
  hid = new HID();
  offerHeadset((source, name, detail) => {
    reports.push(`${source} ${String(name)} ${JSON.stringify(detail)}`);
  });
});

const TELEPHONY = { filters: [{ usagePage: 0x0b }] };

test('real devices stay, and come first', async () => {
  const [first, pretend, ...rest] = await hid.getDevices();
  expect(first).toBe('real');
  expect(pretend).toBeInstanceOf(HIDDevice);
  expect(rest).toEqual([]);

  chosen = ['chosen by the user'];
  expect(await hid.requestDevice(TELEPHONY)).toEqual(['chosen by the user', pretend]);
});

test('asking for telephony gives the pretend headset even when nothing is chosen', async () => {
  expect(await hid.requestDevice(TELEPHONY)).toHaveLength(1);
  expect(await hid.requestDevice({ filters: [{ usagePage: 0x01 }] })).toEqual([]);
  expect(reports).toEqual([
    'headset device-asked {"telephony":true}',
    'headset device-asked {"telephony":false}',
  ]);
});

test("the browser's own errors come through", async () => {
  await expect(hid.requestDevice()).rejects.toThrow('1 argument required');
});

test('a forgotten headset is gone', async () => {
  const [, pretend] = await hid.getDevices();
  await pretend.forget();
  expect(await hid.getDevices()).toEqual(['real']);
});

test('reads the lights from any kind of buffer', async () => {
  const [, pretend] = await hid.getDevices();
  await pretend.open();
  await pretend.sendReport(2, new Uint8Array([9, 3, 9]).subarray(1, 2));
  await pretend.sendReport(2, new Uint8Array([2]).buffer);
  await pretend.sendReport(7, new Uint8Array(4));
  await expect(pretend.sendReport(2, 'text')).rejects.toThrow(TypeError);
  expect(reports.slice(2)).toEqual([
    'headset lights {"mute":true,"offHook":true}',
    'headset lights {"mute":false,"offHook":true}',
    'headset other-report {"report":7,"bytes":4}',
  ]);
});

test.each([
  [{ filters: [{ usagePage: 0x0b }] }, true],
  [{ filters: [{ usagePage: 0x0b, usage: 0x05 }] }, true],
  [{ filters: [{ usagePage: 0x0b, usage: 0x01 }] }, false],
  [{ filters: [{ vendorId: 0x1234, usagePage: 0x0b }, { usagePage: 0x0b }] }, true],
  [{ filters: [{ vendorId: 0x1234, usagePage: 0x0b }] }, false],
  [{ filters: [{ usagePage: 0x0b }], exclusionFilters: [{ usagePage: 0x0b }] }, false],
  [{ filters: [] }, false],
  [undefined, false],
])('asked with %j it is offered: %p', (request, expected) => {
  expect(wants(request)).toBe(expected);
});
