/**
 * How Meet is reported to use a call-control headset: it looks for a telephony device over WebHID and drives its
 * Off-Hook and Mute lights. Written from the WebHID specification, without looking at the pretend headset it is used on.
 */
const TELEPHONY = 0x0b;
const OFF_HOOK_LIGHT = 0x0008_0017;
const MUTE_LIGHT = 0x0008_0009;

export interface Headset {
  show(state: { inCall: boolean; muted: boolean }): Promise<void>;
}

/** Null when no headset is offered, as for nearly everyone. */
export async function connectHeadset(ask: boolean): Promise<Headset | null> {
  // `navigator.hid` is not in TypeScript's own types.
  const hid = (navigator as Navigator & { hid?: Hid }).hid;
  if (!hid) return null;
  const filters = [{ usagePage: TELEPHONY }];
  const known = (await hid.getDevices()).filter(isTelephony);
  const device = known[0] ?? (ask ? await choose(hid.requestDevice({ filters })) : undefined);
  if (!device) return null;
  if (!device.opened) await device.open();
  return {
    async show({ inCall, muted }) {
      const lit = new Set([...(inCall ? [OFF_HOOK_LIGHT] : []), ...(muted ? [MUTE_LIGHT] : [])]);
      for (const report of lightReports(device)) {
        await device.sendReport(report.id, report.bytes(lit));
      }
    },
  };
}

/** Without a pretend headset Chrome opens its own chooser, which nobody will ever answer in a test. */
function choose(asked: Promise<HidDevice[]>): Promise<HidDevice | undefined> {
  const nobody = new Promise<undefined>((resolve) => setTimeout(resolve, 3000));
  return Promise.race([asked.then(([first]) => first), nobody]);
}

const isTelephony = (device: HidDevice) =>
  device.collections.some((collection) => collection.usagePage === TELEPHONY);

/** Every output report that holds one of the two lights, and how to fill it in. */
function lightReports(device: HidDevice) {
  const reports = device.collections.flatMap((collection) => collection.outputReports ?? []);
  return reports.flatMap((report) => {
    const bits: { usage: number; at: number }[] = [];
    let length = 0;
    for (const item of report.items ?? []) {
      const size = item.reportSize ?? 0;
      const count = item.reportCount ?? 0;
      for (let index = 0; index < count; index++) {
        const usage = item.isRange ? (item.usageMinimum ?? 0) + index : item.usages?.[index];
        if (usage !== undefined) bits.push({ usage, at: length + index * size });
      }
      length += size * count;
    }
    if (!bits.some(({ usage }) => usage === OFF_HOOK_LIGHT || usage === MUTE_LIGHT)) return [];
    const bytes = (lit: Set<number>) => {
      const data = new Uint8Array(Math.ceil(length / 8));
      for (const { usage, at } of bits)
        if (lit.has(usage)) data[at >> 3] = (data[at >> 3] ?? 0) | (1 << (at & 7));
      return data;
    };
    return [{ id: report.reportId ?? 0, bytes }];
  });
}

interface Hid {
  getDevices(): Promise<HidDevice[]>;
  requestDevice(options: { filters: { usagePage: number }[] }): Promise<HidDevice[]>;
}

interface HidDevice {
  opened: boolean;
  collections: {
    usagePage?: number;
    outputReports?: { reportId?: number; items?: HidItem[] }[];
  }[];
  open(): Promise<void>;
  sendReport(id: number, data: Uint8Array): Promise<void>;
}

interface HidItem {
  isRange?: boolean;
  usages?: number[];
  usageMinimum?: number;
  reportSize?: number;
  reportCount?: number;
}
