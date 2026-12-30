/** The languages of the website: one for each file in texts/. */
import messages from '../../src/_locales/en/messages.json';
import { disguise, PSEUDO_LANGUAGES } from '../../scripts/pseudo';
import { mistakes } from './mistakes';
import english from './texts/en.json';

export type Texts = typeof english;
type Messages = typeof messages;

export interface Language {
  /** Such as `de` or `pt-BR`. */
  code: string;
  /** Where its page is. English is at the address of the website itself. */
  folder: string;
  direction: 'ltr' | 'rtl';
  texts: Texts;
  /** The words of the extension, because the page shows its window. */
  extension: Messages;
  /** The language that those are in: English if the extension does not have this one. */
  extensionLanguage: string;
}

// Node 22 does not have getTextInfo(), which the extension uses for this.
const RIGHT_TO_LEFT = ['ar', 'ckb', 'dv', 'fa', 'he', 'ps', 'sd', 'ug', 'ur', 'yi'];

const files = import.meta.glob<Texts>('./texts/*.json', { eager: true, import: 'default' });
const extension = import.meta.glob<Partial<Messages>>('../../src/_locales/*/messages.json', {
  eager: true,
  import: 'default',
});

function language(code: string, texts: Texts, own?: Partial<Messages>): Language {
  return {
    code,
    folder: code === 'en' ? '' : `${code}/`,
    direction: RIGHT_TO_LEFT.includes(code.split('-')[0]!) ? 'rtl' : 'ltr',
    texts,
    // What the extension does not have in this language, it shows in English.
    extension: { ...messages, ...own },
    extensionLanguage: own ? code : 'en',
  };
}

const translated = Object.entries(files).map(([file, texts]) => {
  const code = file.replace(/^.*\/|\.json$/g, '');
  const wrong = mistakes(code, texts, english);
  if (wrong.length) throw new Error(wrong.join('\n'));
  const folder = code.replace('-', '_');
  return language(code, texts, extension[`../../src/_locales/${folder}/messages.json`]);
});

/** Only `--mode pseudo` has the made-up translations of the extension, in place of real ones. */
const madeUp: readonly string[] = import.meta.env.MODE === 'pseudo' ? PSEUDO_LANGUAGES : [];
const disguised = <T>(texts: T): T =>
  JSON.parse(JSON.stringify(texts), (_, text) =>
    typeof text === 'string' ? disguise(text) : text,
  );

export const LANGUAGES = [
  ...translated.filter(({ code }) => !madeUp.includes(code)),
  ...madeUp.map((code) => {
    const own = { ...english.language, name: code, locale: code };
    return language(code, { ...disguised(english), language: own }, disguised(messages));
  }),
];

export const ENGLISH = LANGUAGES.find(({ code }) => code === 'en')!;
