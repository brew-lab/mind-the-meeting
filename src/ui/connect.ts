/** Asks whether to follow an invitation. Everything it says about where that leads comes from the browser. */
import { KEYS, type Invitation, type NameChoice } from '../shared/contract';
import { t } from '../shared/words';
import { safetyOf } from './address';
import { apart, ask, busy, element, fillPage, say, write } from './page';
import { loadSettings } from './settings';
import { describeRefusal } from './wording';

const name = element<HTMLInputElement>('name');
const PARTS = ['nothing', 'ask', 'taken', 'done'] as const;

function show(part: (typeof PARTS)[number]): void {
  for (const id of PARTS) element(id).hidden = id !== part;
  // Moves screen readers along. The first thing to do in the form is to type a name.
  if (part !== 'ask') element(part).querySelector('h1')?.focus();
  // Without scrolling, because the address and what is asked come first.
  else name.focus({ preventScroll: true });
}

const chosenName = () => name.value.trim().replace(/\s+/g, ' ');

function preview(): void {
  name.removeAttribute('aria-invalid');
  say('result', '');
  // Home Assistant makes this name, which is the same in every language.
  const example = `${chosenName() || t('connect_name_example')} Google Meet`;
  write(element('preview'), t('connect_preview', apart(example)));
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
    say('result', t('connect_name_missing'), 'note');
    return;
  }
  say(result, t('connect_connecting'));
  const answer = await ask({ type: 'join', name: wanted, choice }).catch(() => null);
  say(result, '');
  if (answer?.result === 'accepted') {
    write(element('done-heading'), t('connect_done', apart(answer.name)));
    show('done');
  } else if (answer?.result === 'taken') {
    write(element('taken-heading'), t('connect_taken', apart(wanted)));
    write(element('keep-both-as'), t('connect_keep_both_about', apart(`${wanted} 2`)));
    show('taken');
  } else {
    show('ask');
    say('result', answer ? describeRefusal(answer.result, origin) : t('not_answering'), 'note');
  }
}

/** A page can only close itself when a script opened it, but the browser can close any. */
async function close(): Promise<void> {
  const tab = await chrome.tabs.getCurrent();
  if (tab?.id !== undefined) await chrome.tabs.remove(tab.id);
}

async function start(): Promise<void> {
  fillPage();
  for (const id of ['cancel', 'close']) element(id).addEventListener('click', () => void close());
  const stored = await chrome.storage.session.get(KEYS.invitation);
  const invitation = stored[KEYS.invitation] as Invitation | null | undefined;
  if (!invitation) return show('nothing');

  const settings = await loadSettings();
  const safety = safetyOf(invitation.origin);
  element('origin').textContent = invitation.origin;
  element('plain').hidden = safety !== 'plain';
  element('exposed').hidden = safety !== 'exposed';
  if (settings.haUrl)
    say('already', t('connect_already', apart(settings.haUrl), apart(settings.name)), 'note');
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
