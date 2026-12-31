import { FILES, MEET_MATCH, type Broadcast, type Device, type Status } from '../shared/contract';
import { sentences, t } from '../shared/words';
import { apart, ask, draw, element, fillPage, openCheck, say, write } from './page';
import { loadSettings, saveSettings } from './settings';
import { describeDelivery, describeStatus, sayWhen, type DeviceView } from './wording';

fillPage();
const enabled = element<HTMLInputElement>('enabled');
let current: Status | null = null;

function render(status: Status): void {
  current = status;
  const view = describeStatus(status);
  element('title').textContent = view.title;
  element('detail').textContent = view.detail;
  renderLamp('camera', view.camera);
  renderLamp('mic', view.mic);

  const { configured, trying } = status;
  const reads = configured || trying;
  for (const id of ['reading', 'open-check']) element(id).hidden = !reads;
  element('allow').hidden = status.meetAllowed || !reads;
  element('setup').hidden = reads;
  element('trying').hidden = !trying;
  element('sending').hidden = !configured;
  // Until then, there is another button to the same page.
  element('open-settings').hidden = !configured;
  enabled.checked = status.enabled;
  renderDelivery(status);

  say('broken', '');
  element('content').hidden = false;
}

/** What the two windows show while they are not lit. */
const SYMBOLS: Record<'camera' | 'mic', Record<Device, string>> = {
  camera: { on: 'videocam', off: 'videocam_off', unknown: 'help' },
  mic: { on: 'mic', off: 'mic_off', unknown: 'help' },
};

/**
 * Draws on the side that is meant. The other one keeps what it shows, because it is seen until the leaf has passed. So
 * screen readers get neither side, but the word alone, which is right at once.
 */
function renderLamp(name: 'camera' | 'mic', { device, live, text }: DeviceView): void {
  const lamp = element(name);
  lamp.querySelector('.spoken')!.textContent = text;
  lamp.toggleAttribute('data-live', live);
  const side = lamp.querySelector<HTMLElement>(live ? '.leaf' : '.face')!;
  side.querySelector('span')!.textContent = text;
  if (live) return;
  side.dataset.device = device;
  draw(side, SYMBOLS[name][device]);
}

function renderDelivery(status: Status): void {
  const failed = status.enabled && status.delivery.status === 'failed';
  say('delivery', deliveryText(status), failed ? 'note' : 'small');
}

function deliveryText({ delivery, enabled }: Status): string {
  if (!enabled) return t('popup_paused');
  const { at, status } = delivery;
  if (at === null) return describeDelivery(delivery);
  if (status === 'delivered') return sayWhen('updated', at, Date.now());
  return sentences(describeDelivery(delivery), sayWhen('tried', at, Date.now()));
}

async function refresh(): Promise<void> {
  try {
    // All of it before anything is shown, or the popup would change its height while it opens. The status comes last, or
    // it could be older than one that was sent to us in the meantime.
    const [{ haUrl, name }] = await Promise.all([
      loadSettings(),
      document.fonts.load('1rem "Google Sans Flex"').catch(() => []),
    ]);
    write(element('connection'), t('popup_sends_to', apart(haUrl), apart(name)));
    render(await ask({ type: 'get-status' }));
  } catch {
    say('broken', t('not_answering'), 'note');
    element('content').hidden = true;
  }
}

chrome.runtime.onMessage.addListener((message: Broadcast) => {
  if (message.type === 'status-changed') render(message.status);
});

enabled.addEventListener('change', async () => {
  await saveSettings({ enabled: enabled.checked });
  await refresh();
});

for (const [id, trying, next] of [
  ['try', true, 'title'],
  ['stop-trying', false, 'not-connected'],
] as const)
  element(id).addEventListener('click', async () => {
    await saveSettings({ trying });
    await refresh();
    // The button that was pressed is gone, and the focus of keyboard and screen reader users with it.
    element(next).focus();
  });

async function openSettings(): Promise<void> {
  await chrome.runtime.openOptionsPage();
  window.close();
}
// The browser asks in a prompt of its own. The background notices the answer, and says so when this is still open.
element('allow').addEventListener('click', () => {
  void chrome.permissions.request({ origins: [MEET_MATCH] }).catch(() => false);
});
for (const id of ['open-setup', 'connect', 'open-settings'])
  element(id).addEventListener('click', openSettings);
element('open-check').addEventListener('click', async () => {
  await openCheck(FILES.check);
  window.close();
});

// Keeps "12 seconds ago" true while the popup stays open.
setInterval(() => {
  if (current) renderDelivery(current);
}, 5000);

void refresh();
