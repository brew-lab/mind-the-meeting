/** Asks whether to follow an invitation. Everything it says about where that leads comes from the browser. */
import { KEYS, type Invitation, type NameChoice } from '../shared/contract';
import { safetyOf } from './address';
import { ask, busy, element, NOT_ANSWERING } from './page';
import { loadSettings } from './settings';
import { describeRefusal } from './wording';

const name = element<HTMLInputElement>('name');
const PARTS = ['nothing', 'ask', 'taken', 'done'] as const;

function show(part: (typeof PARTS)[number]): void {
  for (const id of PARTS) element(id).hidden = id !== part;
  // Moves screen readers along. The first thing to do in the form is to type a name.
  if (part === 'ask') name.focus();
  else element(part).querySelector('h1')?.focus();
}

const chosenName = () => name.value.trim().replace(/\s+/g, ' ');

function preview(): void {
  name.removeAttribute('aria-invalid');
  element('result').textContent = '';
  element('preview').textContent =
    `Home Assistant will call it "${chosenName() || 'Anna'} Google Meet".`;
}

async function connect(
  { origin }: Invitation,
  choice: NameChoice | null,
  result: string,
): Promise<void> {
  const wanted = chosenName();
  if (!wanted) {
    name.setAttribute('aria-invalid', 'true');
    name.focus();
    element('result').textContent = 'Type a name, so that Home Assistant can tell people apart.';
    return;
  }
  element(result).textContent = 'Connecting…';
  const answer = await ask({ type: 'join', name: wanted, choice }).catch(() => null);
  element(result).textContent = '';
  if (answer?.result === 'accepted') {
    element('done-heading').textContent = `Connected as ${answer.name}`;
    show('done');
  } else if (answer?.result === 'taken') {
    element('taken-heading').textContent = `Home Assistant already knows ${wanted}`;
    element('keep-both-as').textContent =
      `This is another computer. It gets a number, such as "${wanted} 2".`;
    show('taken');
  } else {
    show('ask');
    element('result').textContent = answer ? describeRefusal(answer.result, origin) : NOT_ANSWERING;
  }
}

/** A page can only close itself when a script opened it, but the browser can close any. */
async function close(): Promise<void> {
  const tab = await chrome.tabs.getCurrent();
  if (tab?.id !== undefined) await chrome.tabs.remove(tab.id);
}

async function start(): Promise<void> {
  for (const id of ['cancel', 'close']) element(id).addEventListener('click', () => void close());
  const stored = await chrome.storage.session.get(KEYS.invitation);
  const invitation = stored[KEYS.invitation] as Invitation | null | undefined;
  if (!invitation) return show('nothing');

  const settings = await loadSettings();
  const safety = safetyOf(invitation.origin);
  element('origin').textContent = invitation.origin;
  element('plain').hidden = safety !== 'plain';
  element('exposed').hidden = safety !== 'exposed';
  element('already').hidden = settings.haUrl === '';
  element('already').textContent =
    `OnAir already tells ${settings.haUrl}, as ${settings.name}. Connecting here replaces that.`;
  name.value = settings.name;
  name.addEventListener('input', preview);
  preview();

  element('form').addEventListener('submit', (event) => {
    event.preventDefault();
    void busy('connect', () => connect(invitation, null, 'result'));
  });
  for (const choice of ['replace', 'keep-both'] as const)
    element(choice).addEventListener(
      'click',
      () => void busy(choice, () => connect(invitation, choice, 'taken-result')),
    );
  element('rename').addEventListener('click', () => show('ask'));
  show('ask');
}

void start();
