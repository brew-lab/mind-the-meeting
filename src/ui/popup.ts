import { FILES, MEET_MATCH, type Broadcast, type Status } from '../shared/contract';
import { sentences, t } from '../shared/words';
import { ask, element, fillPage, openCheck } from './page';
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
  renderPane(element('camera'), view.camera);
  renderPane(element('mic'), view.mic);

  const { configured, trying } = status;
  const reads = configured || trying;
  for (const id of ['reading', 'open-check']) element(id).hidden = !reads;
  element('access').hidden = status.meetAllowed || !reads;
  element('setup').hidden = reads;
  element('trying').hidden = !trying;
  element('sending').hidden = !configured;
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
  if (!enabled) return t('popup_paused');
  const { at, status } = delivery;
  if (at === null) return describeDelivery(delivery);
  if (status === 'delivered') return sayWhen('updated', at, Date.now());
  return sentences(describeDelivery(delivery), sayWhen('tried', at, Date.now()));
}

async function refresh(): Promise<void> {
  try {
    render(await ask({ type: 'get-status' }));
    const { haUrl, name } = await loadSettings();
    element('connection').textContent = t('popup_sends_to', haUrl, name);
  } catch {
    element('broken').textContent = t('not_answering');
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
