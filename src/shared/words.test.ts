import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { Window } from 'happy-dom';
import english from '../_locales/en/messages.json';
import type { Message } from './testing';
import { count, language, list, sentences, t } from './words';

type Messages = Record<string, Message>;

const source = new URL('../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, source), 'utf8');
const files = readdirSync(source, { recursive: true }).map((path) => String(path));

const ENGLISH: Messages = english;
const NEEDS = /\$(\w+)\$/g;
const named = (text: string) => [...text.matchAll(NEEDS)].map(([, name]) => name!.toLowerCase());
const placed = ({ placeholders = {} }: Message) =>
  Object.entries(placeholders).map(([name, { content }]) => [name, content]);

test('a text gets its values, and a mistake is a type error', () => {
  expect(t('popup_sends_to', 'http://ha.local', 'Anna')).toBe('Sends to http://ha.local as Anna.');
  expect(count('check_matched', 1, 1, 8)).toBe('1 of 8 matched');
  // @ts-expect-error There is no such text.
  t('no_such_text');
  // @ts-expect-error It needs a name too.
  expect(() => t('popup_sends_to', 'http://ha.local')).toThrow();
  // @ts-expect-error It needs nothing.
  expect(() => t('settings', 'Anna')).toThrow();
});

test('what is put together follows the language', () => {
  expect(sentences('One.', false, '', 'Two.', 'Three.')).toBe('One. Two. Three.');
  expect(sentences(false, 'One.')).toBe('One.');
  expect(sentences('', false)).toBe('');
  expect(list(['a call', 'camera on', 'microphone on'])).toBe(
    'a call, camera on and microphone on',
  );
});

test('the region comes from the browser, and the language from the texts', () => {
  const inBrowser = (own: string) => {
    chrome.i18n.getUILanguage = () => own;
    return language();
  };
  expect(['en-GB', 'en-US', 'ar', 'pt-BR'].map(inBrowser)).toEqual(['en-GB', 'en-US', 'en', 'en']);
});

const pages = files.filter((path) => path.endsWith('.html'));

describe('the pages', () => {
  test.each(pages)('%s has no words of its own', (path) => {
    const { document } = new Window();
    document.write(read(path));
    const parts = [document, ...[...document.querySelectorAll('template')].map((t) => t.content)];
    const all = parts.flatMap((part) => [...part.querySelectorAll('*')]);
    const words = all.flatMap(({ childNodes }) =>
      [...childNodes].filter(({ nodeType }) => nodeType === 3).map((node) => node.textContent),
    );
    expect(words.filter((text) => text.trim())).toEqual([]);
    for (const name of ['aria-label', 'title', 'placeholder'])
      expect([name, all.filter((each) => each.hasAttribute(name)).length]).toEqual([name, 0]);
    // An empty one is right for a picture that says nothing.
    expect(all.filter((each) => each.getAttribute('alt')).map(String)).toEqual([]);
    // Shown once the texts are in it. A text replaces whatever is inside its element.
    expect(document.body.hidden).toBe(true);
    expect(all.filter((each) => each.matches('[data-i18n] *')).map(String)).toEqual([]);
  });

  test('ask only for texts that exist and need nothing', () => {
    expect(pages.length).toBe(4);
    const wrong = pages.flatMap(asked).filter((key) => !ENGLISH[key] || ENGLISH[key].placeholders);
    expect(wrong).toEqual([]);
  });
});

/** The texts that a page or the manifest asks for. */
function asked(path: string): string[] {
  const names = read(path).matchAll(/data-i18n(?:-[a-z-]+)?="(\w*)"|__MSG_(\w+)__/g);
  return [...names].map(([, inPage, inManifest]) => inPage ?? inManifest ?? '');
}

const code = files.filter((path) => path.endsWith('.ts') && !/\.test\.ts$|testing\.ts$/.test(path));

test('code asks only for texts that exist', () => {
  // Those named where the text is asked for. The type check finds every wrong name, also of the texts in lists and tables.
  const calls = code.flatMap((path) => [...read(path).matchAll(/\b(t|count)\(([^,()`]*)/g)]);
  const names = calls.flatMap(([, how, first = '']) =>
    [...first.matchAll(/'(\w+)'/g)].map(([, name]) => (how === 't' ? name! : `${name}_other`)),
  );
  expect(names).toContain('start_copied');
  expect(names).toContain('check_matched_other');
  expect(names.filter((name) => !ENGLISH[name])).toEqual([]);
});

test('every text is used', () => {
  // Also `state_${phase}`, which stands for every text that begins like that.
  const inCode = code
    .flatMap((path) => [...read(path).matchAll(/'(\w+)'|`([a-z_]+_(?:\$\{[^}]*\}\w*)+)`/g)])
    .map(([, name, pattern = '']) => name ?? pattern.replace(/\$\{[^}]*\}/g, '(in_call|[a-z]+)'));
  const inPages = ['manifest.json', ...pages].flatMap(asked);
  const used = new RegExp(`^(${[...inPages, ...inCode].join('|')})(_one|_other)?$`);
  expect(Object.keys(ENGLISH).filter((key) => !used.test(key))).toEqual([]);
});

test('every English text is explained to translators', () => {
  for (const [key, text] of Object.entries(ENGLISH)) {
    expect([key, text.description]).toEqual([key, expect.stringMatching(/\w+ \w+/)]);
    const placeholders = Object.values(text.placeholders ?? {});
    // In the order in which code gives the values.
    expect([key, placeholders.map(({ content }) => content)]).toEqual([
      key,
      placeholders.map((_, index) => `$${index + 1}`),
    ]);
    expect([key, placeholders.every(({ example }) => example)]).toEqual([key, true]);
  }
});

/** How often something is kept together, whichever way the language runs. */
const isolated = (text: string) => text.split(/\u2068[^\u2069]*\$[^\u2069]*\u2069/).length;

/** What is wrong with a translation. What it leaves out is shown in English. */
function mistakes(folder: string, messages: Messages): string[] {
  const forms = /_(zero|one|two|few|many)$/;
  const found = Object.entries(messages).flatMap(([key, text]) => {
    const original = ENGLISH[key] ?? ENGLISH[key.replace(forms, '_other')];
    if (!original) return `${key} is not a text`;
    if (!Bun.deepEquals(placed(text), placed(original))) return `${key} has other placeholders`;
    if (
      !Bun.deepEquals(
        new Set(named(text.message)),
        new Set(placed(original).map(([name]) => name!)),
      )
    )
      return `${key} does not use its placeholders`;
    if (text.message.split('**').length !== original.message.split('**').length)
      return `${key} has other marks for bold`;
    if (isolated(text.message) !== isolated(original.message))
      return `${key} lost the marks that keep a name together`;
    return [];
  });
  if (messages.language?.message !== folder.replace('_', '-'))
    found.push('language is another one');
  for (const [key, most] of [
    ['extension_name', 75],
    ['extension_description', 132],
  ] as const)
    if ((messages[key]?.message.length ?? 0) > most) found.push(`${key} is too long for the store`);
  return found;
}

describe('translations', () => {
  const folders = readdirSync(new URL('_locales/', source));

  test.each(folders)('%s can be used', (folder) => {
    expect(mistakes(folder, JSON.parse(read(`_locales/${folder}/messages.json`)))).toEqual([]);
  });

  test('a mistake in one is found', () => {
    const { placeholders } = english.check_matched_other;
    const polish: Messages = {
      language: { message: 'pl' },
      check_matched_few: { message: 'Zgadzają się $MATCHED$ z $STEPS$', placeholders },
      settings: { message: 'Ustawienia' },
    };
    expect(mistakes('pl', polish)).toEqual([]);
    expect(
      mistakes('pt_BR', {
        ...polish,
        settings_few: { message: 'Ustawienia' },
        check_matched_other: { message: 'Zgadza się $MATCHED$', placeholders },
        connect_done: { message: 'Połączono jako $NAME$' },
        connect_preview: {
          message: 'Home Assistant użyje nazwy „$NAME$ Google Meet”.',
          placeholders: english.connect_preview.placeholders,
        },
        start_open_link: { message: 'Otwórz ten link.' },
        extension_description: { message: 'o'.repeat(133) },
      }),
    ).toEqual([
      'settings_few is not a text',
      'check_matched_other does not use its placeholders',
      'connect_done has other placeholders',
      'connect_preview lost the marks that keep a name together',
      'start_open_link has other marks for bold',
      'language is another one',
      'extension_description is too long for the store',
    ]);
  });
});
