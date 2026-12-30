/**
 * A pretend USB headset, to learn whether Meet tells a headset about calls and mutes. Real headsets have an "off hook"
 * (in a call) light and a mute light, and Meet switches them over WebHID. This one only listens: it has no way to press a
 * button, so it can never mute, answer or hang up. Real devices stay in every list, in front of it.
 */
import { HEADSET_NAME } from '../../shared/contract';
import type { Report } from '../events';
import { quietly, replace } from './wrap';

const TELEPHONY = 0x0b;
const HEADSET = 0x05;
const HOOK_SWITCH = 0x0b0020;
const PHONE_MUTE = 0x0b002f;
const MUTE_LIGHT = 0x080009;
const OFF_HOOK_LIGHT = 0x080017;

const BUTTONS_REPORT = 1;
const LIGHTS_REPORT = 2;

// TypeScript's DOM library has no WebHID. Only what is used here.
interface HidFilter {
  vendorId?: number;
  productId?: number;
  usagePage?: number;
  usage?: number;
}
interface HidRequest {
  filters?: HidFilter[];
  exclusionFilters?: HidFilter[];
}

/** One bit of a report, described the way Chrome describes it. */
function bit(usage: number) {
  return {
    isAbsolute: true,
    isArray: false,
    isBufferedBytes: false,
    isConstant: false,
    isLinear: true,
    isRange: false,
    isVolatile: false,
    hasNull: false,
    hasPreferredState: true,
    wrap: false,
    usages: [usage],
    reportSize: 1,
    reportCount: 1,
    unitExponent: 0,
    unitSystem: 'none',
    unitFactorLengthExponent: 0,
    unitFactorMassExponent: 0,
    unitFactorTimeExponent: 0,
    unitFactorTemperatureExponent: 0,
    unitFactorCurrentExponent: 0,
    unitFactorLuminousIntensityExponent: 0,
    logicalMinimum: 0,
    logicalMaximum: 1,
    physicalMinimum: 0,
    physicalMaximum: 0,
    strings: [],
  };
}

/** Fills the rest of the byte. */
const padding = { ...bit(0), isConstant: true, usages: [], reportCount: 6 };

const collections = [
  {
    usagePage: TELEPHONY,
    usage: HEADSET,
    type: 1, // application
    children: [],
    inputReports: [
      { reportId: BUTTONS_REPORT, items: [bit(HOOK_SWITCH), bit(PHONE_MUTE), padding] },
    ],
    outputReports: [
      { reportId: LIGHTS_REPORT, items: [bit(MUTE_LIGHT), bit(OFF_HOOK_LIGHT), padding] },
    ],
    featureReports: [],
  },
];

function bytesOf(data: unknown): Uint8Array {
  if (ArrayBuffer.isView(data))
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  throw new TypeError('The provided value is not of type (ArrayBuffer or ArrayBufferView).');
}

class PretendHeadset extends EventTarget {
  readonly vendorId = 0;
  readonly productId = 0;
  readonly productName = HEADSET_NAME;
  readonly collections = collections;
  opened = false;
  /** Pages may set it. Nothing ever calls it. */
  oninputreport: unknown = null;

  #report: Report;
  #onForget: () => void;

  constructor(report: Report, onForget: () => void) {
    super();
    this.#report = report;
    this.#onForget = onForget;
  }

  async open(): Promise<void> {
    if (this.opened) throw new DOMException('The device is already open.', 'InvalidStateError');
    this.opened = true;
    this.#report('headset', 'opened', {});
  }

  async close(): Promise<void> {
    if (!this.opened) return;
    this.opened = false;
    this.#report('headset', 'closed', {});
  }

  async forget(): Promise<void> {
    this.opened = false;
    this.#onForget();
    this.#report('headset', 'forgotten', {});
  }

  async sendReport(reportId: number, data: BufferSource): Promise<void> {
    const bytes = bytesOf(data);
    this.#mustBeOpen();
    const [lights] = bytes;
    if (reportId === LIGHTS_REPORT && lights !== undefined)
      this.#report('headset', 'lights', {
        mute: (lights & 0b01) !== 0,
        offHook: (lights & 0b10) !== 0,
      });
    else this.#report('headset', 'other-report', { report: reportId, bytes: bytes.length });
  }

  async sendFeatureReport(): Promise<void> {
    this.#mustBeOpen();
    throw new DOMException('Failed to write the feature report.', 'NotAllowedError');
  }

  async receiveFeatureReport(): Promise<DataView> {
    this.#mustBeOpen();
    throw new DOMException('Failed to receive the feature report.', 'NotAllowedError');
  }

  #mustBeOpen(): void {
    if (!this.opened)
      throw new DOMException('The device must be opened first.', 'InvalidStateError');
  }
}

/** As the browser would match it, for a device without a vendor. */
const matches = (filter: HidFilter): boolean =>
  !filter.vendorId &&
  !filter.productId &&
  (filter.usagePage === undefined || filter.usagePage === TELEPHONY) &&
  (filter.usage === undefined || filter.usage === HEADSET);

/** Whether a page that asks for this would be shown the pretend headset. It must ask for telephony by name. */
export function wants(request: HidRequest | undefined): boolean {
  const { filters = [], exclusionFilters = [] } = request ?? {};
  return (
    filters.some((filter) => filter.usagePage === TELEPHONY && matches(filter)) &&
    !exclusionFilters.some(matches)
  );
}

export function offerHeadset(report: Report): void {
  const nativeHid = (window as unknown as { HID?: { prototype: object } }).HID?.prototype;
  const nativeDevice = (window as unknown as { HIDDevice?: { prototype: object } }).HIDDevice;
  if (!nativeHid || !nativeDevice) return; // no WebHID here; 'hook-ready' says so

  // Makes `instanceof HIDDevice` true. Its own members hide the native ones, which would refuse to run on it.
  Object.setPrototypeOf(PretendHeadset.prototype, nativeDevice.prototype);
  let headset: PretendHeadset | null = new PretendHeadset(report, () => (headset = null));

  const withHeadset = async (real: Promise<unknown[]>): Promise<unknown[]> => {
    const devices = await real;
    return headset ? [...devices, headset] : devices;
  };

  replace(nativeHid, 'getDevices', 'value', (run) => {
    report('headset', 'devices-listed', {});
    return withHeadset(run() as Promise<unknown[]>);
  });

  // The browser's own chooser still opens, for the sake of real devices. Closing it is enough to get the pretend one.
  replace(nativeHid, 'requestDevice', 'value', (run, _hid, [request]) => {
    const telephony = quietly(() => wants(request as HidRequest | undefined)) ?? false;
    report('headset', 'device-asked', { telephony });
    const real = run() as Promise<unknown[]>;
    return telephony ? withHeadset(real) : real;
  });
}
