/**
 * The texts that people see. They are in src/_locales, and the browser picks the language. This knows only their names, so
 * that a text that does not exist is a type error and no page carries a second copy.
 */
import type english from '../_locales/en/messages.json';

type Messages = typeof english;
type Key = keyof Messages;
type Names<K extends Key> = Messages[K] extends { placeholders: infer P } ? keyof P : never;
type Value = string | number;

/** One value for each placeholder, in the order of their numbers. */
type Values<N, Each = N> = [N] extends [never]
  ? []
  : Each extends N
    ? [Value, ...Values<Exclude<N, Each>>]
    : never;

/** A text without placeholders. */
export type Plain = { [K in Key]: [Names<K>] extends [never] ? K : never }[Key];

type Counted<K = Key> = K extends `${infer Base}_other` ? Base : never;

export function t<K extends Key>(key: K, ...values: Values<Names<K>>): string {
  return look(key, values);
}

/**
 * A text with a form for each kind of number. English has `_one` and `_other`. A translation can add `_zero`, `_two`,
 * `_few` and `_many`, and needs only those that its language has.
 */
export function count<B extends Counted>(
  base: B,
  number: number,
  ...values: Values<Names<`${B}_other`>>
): string {
  const form = new Intl.PluralRules(language()).select(number);
  return look(`${base}_${form}`, values) || look(`${base}_other`, values);
}

function look(key: string, values: Value[]): string {
  const written = values.map((value) =>
    typeof value === 'number' ? new Intl.NumberFormat(language()).format(value) : value,
  );
  return chrome.i18n.getMessage(key, written);
}

/** Puts whole sentences after each other. Those that do not apply can be left empty. */
export function sentences(...all: (string | false)[]): string {
  return all.reduce<string>(
    (said, next) => (said && next ? t('sentences', said, next) : said || next || ''),
    '',
  );
}

/** Things in a row, such as "a call and camera on". */
export function list(words: string[]): string {
  return new Intl.ListFormat(language()).format(words);
}

/** The language of the texts. The browser's own, with its region, or English when there is no translation for that one. */
export function language(): string {
  const browser = chrome.i18n.getUILanguage();
  const texts = t('language');
  const same = new Intl.Locale(browser).language === new Intl.Locale(texts).language;
  return same ? browser : texts;
}
