/** The starting page, which opens by itself after installing, and the settings once connected. */
import { FILES, KEYS, type Delivery, type Invitation, type Settings } from '../shared/contract';
import { readLink } from '../shared/invitation';
import { DISCONNECTED } from '../shared/settings';
import { t } from '../shared/words';
import { findHome } from './find-home';
import { INSTALL, pagesOf } from './install';
import { apart, ask, busy, element, fillPage, openCheck, say, write } from './page';
import { loadSettings, saveSettings } from './settings';
import { describeTest } from './wording';

const home = element<HTMLInputElement>('home');
const link = element<HTMLInputElement>('link');
const request = element<HTMLTextAreaElement>('request');

function render({ haUrl, outsideUrl, name, enabled, trying }: Settings): void {
  const connected = haUrl !== '';
  for (const id of ['about', 'start', 'have-link']) element(id).hidden = connected;
  element('connected').hidden = !connected;
  element('check').hidden = !connected && !trying;
  write(element('origin'), t('popup_sends_to', apart(haUrl), apart(name)));
  const second = outsideUrl !== haUrl && outsideUrl;
  element('second').hidden = !second;
  if (second) write(element('second'), t('start_sends_outside', apart(second)));
  element('paused').hidden = enabled;
  element('try').textContent = t(trying ? 'try_stop' : 'try_start');
  say('try-how', trying ? t('start_try_how') : '');
}

const ANSWERS = { me: 'for-me', someone: 'for-someone' } as const;

function choose(chosen: keyof typeof ANSWERS): void {
  for (const [button, steps] of Object.entries(ANSWERS)) {
    element(button).ariaExpanded = String(button === chosen);
    element(steps).hidden = button !== chosen;
  }
  // Most people have another address, and can type over this one.
  if (chosen === 'me') home.select();
}

/** Goes up when the address changes, because the answer about the old one is not wanted any more. */
let search = 0;

/** Back to the question, when the address changes. Also while the old one is still being looked for. */
function forgetHome(): void {
  search++;
  element('find').ariaBusy = 'false';
  home.removeAttribute('aria-invalid');
  say('home-result', '');
  element('find').hidden = false;
  for (const id of ['not-ready', 'ready']) element(id).hidden = true;
}

/** Shows only the steps that are left to do in this Home Assistant. */
async function look(): Promise<void> {
  // People also have the link at hand, which says more.
  const invitation = readLink(home.value);
  if (invitation) return follow(invitation);
  if (element('find').ariaBusy === 'true') return;
  element('find').ariaBusy = 'true';
  const mine = search;
  say('home-result', t('start_home_looking'));
  const found = await findHome(home.value);
  // Somebody went on typing.
  if (mine !== search) return;
  forgetHome();
  if (found.at === null) {
    home.setAttribute('aria-invalid', 'true');
    home.focus();
    return say('home-result', t('start_home_nothing'), 'note');
  }
  for (const [id, page] of Object.entries(pagesOf(found.at)))
    element<HTMLAnchorElement>(id).href = page;
  element('find').hidden = true;
  element(found.ready ? 'ready' : 'not-ready').hidden = false;
  const text = found.ready ? 'start_home_ready' : 'start_home_not_ready';
  say('home-result', t(text, apart(found.at)), found.ready ? 'good' : '');
}

/** People come back from Home Assistant when they have done a step there. */
async function lookAgain(): Promise<void> {
  if (!document.hidden && !element('not-ready').hidden) await look();
}

async function copyRequest(): Promise<void> {
  const copied = await navigator.clipboard.writeText(request.value).then(
    () => true,
    () => false,
  );
  if (!copied) request.select();
  say('copied', t(copied ? 'start_copied' : 'start_copy_yourself'), copied ? 'good' : 'note');
}

/** For when the page behind the link cannot reach Mind the Meeting. */
async function followLink(): Promise<void> {
  const invitation = readLink(link.value);
  if (!invitation) {
    link.setAttribute('aria-invalid', 'true');
    link.focus();
    say('link-result', t('start_link_wrong'), 'note');
    return;
  }
  await follow(invitation);
}

async function follow(invitation: Invitation): Promise<void> {
  await chrome.storage.session.set({ [KEYS.invitation]: invitation });
  location.href = FILES.connect;
}

async function sayDelivery(delivery: Delivery | null): Promise<void> {
  if (!delivery) return say('test-result', t('not_answering'), 'note');
  const text = describeTest(delivery, (await loadSettings()).haUrl);
  say('test-result', text, delivery.status === 'delivered' ? 'good' : 'note');
}

async function test(): Promise<void> {
  say('test-result', t('start_testing'));
  await sayDelivery(await ask({ type: 'send-test' }).catch(() => null));
}

async function disconnect(): Promise<void> {
  await saveSettings(DISCONNECTED);
  // Makes the background say goodbye before this page says that it is done.
  await ask({ type: 'send-test' }).catch(() => null);
  say('test-result', '');
  say('disconnected', t('start_disconnected'), 'good');
  element('start-heading').focus();
}

/** Shows calls in the popup without Home Assistant, or stops that. The page follows when the settings have changed. */
async function toggleTrying(): Promise<void> {
  await saveSettings({ trying: !(await loadSettings()).trying });
}

/** Says what is wrong before anyone presses a button. */
async function warnWhenBroken(): Promise<void> {
  const { configured, delivery } = await ask({ type: 'get-status' });
  if (configured && delivery.status === 'failed') await sayDelivery(delivery);
}

async function start(): Promise<void> {
  fillPage();
  request.value = t('start_message', INSTALL);
  for (const answer of ['me', 'someone'] as const)
    element(answer).addEventListener('click', () => choose(answer));
  element('copy').addEventListener('click', () => void copyRequest());
  home.addEventListener('input', forgetHome);
  element('home-form').addEventListener('submit', (event) => {
    event.preventDefault();
    void look();
  });
  document.addEventListener('visibilitychange', () => void lookAgain());
  link.addEventListener('input', () => {
    link.removeAttribute('aria-invalid');
    say('link-result', '');
  });
  element('link-form').addEventListener('submit', (event) => {
    event.preventDefault();
    void followLink();
  });
  element('test').addEventListener('click', () => void busy('test', test));
  element('disconnect').addEventListener('click', () => void busy('disconnect', disconnect));
  element('try').addEventListener('click', () => void busy('try', toggleTrying));
  element('open-check').addEventListener('click', () => openCheck(FILES.check));
  // Connecting happens in another window, and pausing in the popup.
  chrome.storage.onChanged.addListener(async (changes) => {
    if (KEYS.settings in changes) render(await loadSettings());
  });
  render(await loadSettings());
  await warnWhenBroken().catch(() => sayDelivery(null));
}

void start();
