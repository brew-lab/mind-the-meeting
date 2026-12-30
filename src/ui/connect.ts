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
  // The question has a heading beside the mark, and so needs no other name there.
  element('sender').hidden = part === 'ask';
  // Moves screen readers along. In front of the question, and not in its form, they read what is asked first.
  element(part).querySelector('h1')!.focus();
}

const chosenName = () => name.value.trim().replace(/\s+/g, ' ');

function preview(): void {
  name.removeAttribute('aria-invalid');
  say('result', '');
  write(element('preview'), t('connect_preview', chosenName() || t('connect_name_example')));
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
    return complain(t('connect_name_missing'));
  }
  say(result, t('connect_connecting'));
  const answer = await ask({ type: 'join', name: wanted, choice }).catch(() => null);
  say(result, '');
  if (answer?.result === 'accepted') {
    write(element('done-heading'), t('connect_done', apart(answer.name)));
    show('done');
  } else if (answer?.result === 'taken') {
    write(element('taken-heading'), t('connect_taken', apart(wanted)));
    write(element('keep-both-as'), t('connect_keep_both_about', wanted));
    show('taken');
  } else {
    askAgain();
    complain(answer ? describeRefusal(answer.result, origin) : t('not_answering'));
  }
}

/** Says what went wrong, and keeps the way on in sight, which is below that. */
function complain(text: string): void {
  say('result', text, 'note');
  element('form').scrollIntoView({ block: 'end' });
}

/** Back to the form, by somebody who has read what it asks. */
function askAgain(): void {
  show('ask');
  name.focus();
}

/** The address with places to break at, because it is the one thing to compare, and half a port is hard to read. */
function breakable(origin: string): (Node | string)[] {
  const parts = origin.split(/(?<=\/\/|\.)|(?=:\d)/);
  return parts.flatMap((part) => [document.createElement('wbr'), part]);
}

/** A page can only close itself when a script opened it, but the browser can close any. */
async function close(): Promise<void> {
  const tab = await chrome.tabs.getCurrent();
  if (tab?.id !== undefined) await chrome.tabs.remove(tab.id);
}

async function start(): Promise<void> {
  fillPage();
  for (const id of ['cancel', 'close', 'leave'])
    element(id).addEventListener('click', () => void close());
  const stored = await chrome.storage.session.get(KEYS.invitation);
  const invitation = stored[KEYS.invitation] as Invitation | null | undefined;
  if (!invitation) return show('nothing');

  const settings = await loadSettings();
  const safety = safetyOf(invitation.origin);
  element('origin').replaceChildren(...breakable(invitation.origin));
  element('plain').hidden = safety !== 'plain';
  element('exposed').hidden = safety !== 'exposed';
  if (settings.haUrl)
    write(element('already'), t('connect_already', apart(settings.haUrl), apart(settings.name)));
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
  element('rename').addEventListener('click', askAgain);
  show('ask');
}

void start();
