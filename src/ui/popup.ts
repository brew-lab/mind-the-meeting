import { FILES, MEET_MATCH, type Broadcast, type Status } from '../shared/contract';
import { ask, element, NOT_ANSWERING, openCheck } from './page';
import { loadSettings, saveSettings } from './settings';
import { describeDelivery, describeStatus, timeAgo, type DeviceView } from './wording';

const enabled = element<HTMLInputElement>('enabled');
let current: Status | null = null;

function render(status: Status): void {
  current = status;
  const view = describeStatus(status);
  element('title').textContent = view.title;
  element('detail').textContent = view.detail;
  renderPane(element('camera'), view.camera);
  renderPane(element('mic'), view.mic);

  element('access').hidden = status.meetAllowed || !status.configured;
  element('setup').hidden = status.configured;
  for (const id of ['reading', 'sending', 'open-check']) element(id).hidden = !status.configured;
  enabled.checked = status.enabled;
  renderDelivery(status);

  element('broken').hidden = true;
  element('content').hidden = false;
}

function renderPane(pane: HTMLElement, { device, live, text }: DeviceView): void {
  pane.dataset.device = device;
  pane.toggleAttribute('data-live', live);
  pane.querySelector('.pane-text')!.textContent = text;
}

function renderDelivery(status: Status): void {
  const line = element('delivery');
  line.textContent = deliveryText(status);
  line.className = status.enabled && status.delivery.status === 'failed' ? 'note' : 'quiet';
}

function deliveryText({ delivery, enabled }: Status): string {
  if (!enabled) return 'Paused. To Home Assistant, you are not in a call.';
  const sentence = describeDelivery(delivery);
  if (delivery.at === null) return sentence;
  const when = timeAgo(delivery.at, Date.now());
  return delivery.status === 'delivered'
    ? `Home Assistant updated ${when}.`
    : `${sentence} Last tried ${when}.`;
}

async function refresh(): Promise<void> {
  try {
    render(await ask({ type: 'get-status' }));
    const { haUrl, name } = await loadSettings();
    element('connection').textContent = `Sends to ${haUrl} as ${name}.`;
  } catch {
    element('broken').textContent = NOT_ANSWERING;
    element('broken').hidden = false;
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

async function openSettings(): Promise<void> {
  await chrome.runtime.openOptionsPage();
  window.close();
}
// The browser asks in a prompt of its own. The background notices the answer, and says so when this is still open.
element('allow').addEventListener('click', () => {
  void chrome.permissions.request({ origins: [MEET_MATCH] }).catch(() => false);
});
element('open-setup').addEventListener('click', openSettings);
element('open-settings').addEventListener('click', openSettings);
element('open-check').addEventListener('click', async () => {
  await openCheck(FILES.check);
  window.close();
});

// Keeps "12 seconds ago" true while the popup stays open.
setInterval(() => {
  if (current) renderDelivery(current);
}, 5000);

void refresh();
