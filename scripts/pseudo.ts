/**
 * A made-up translation for tests: English in brackets, longer and with accents. What has no brackets is not translated,
 * and what does not fit has no room for a language with longer words. Never packed for the store.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Languages that this stands in for: one from left to right and one from right to left, neither with Latin letters. */
export const PSEUDO_LANGUAGES = ['ru', 'he'] as const;

type Messages = Record<string, { message: string }>;

const PLAIN = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const ACCENTED = 'åƀçđéƒĝĥîĵķļɱñöþǫŕšţûṽŵẋýžÅƁÇĐÉƑĜĤÎĴĶĻṀÑÖÞǪŔŠŢÛṼŴẊÝŽ';

export function disguise(text: string): string {
  // What stands for a value or for bold must stay as it is.
  const parts = text.split(/(\$\w+\$|\*\*)/).map((part, index) => {
    if (index % 2 === 1) return part;
    return part
      .replace(/[a-z]/gi, (letter) => ACCENTED[PLAIN.indexOf(letter)] ?? letter)
      .replace(/[åéîöû]/g, '$&$&');
  });
  return `[${parts.join('')}]`;
}

/** Adds the made-up translations to a built extension. */
export async function addPseudoLanguages(extension: string): Promise<void> {
  const at = (language: string) => join(extension, '_locales', language);
  const english = JSON.parse(await readFile(join(at('en'), 'messages.json'), 'utf8')) as Messages;
  for (const language of PSEUDO_LANGUAGES) {
    const messages = Object.entries(english).map(([key, text]) => {
      const message = key === 'language' ? language : disguise(text.message);
      return [key, { ...text, message }];
    });
    await mkdir(at(language), { recursive: true });
    await writeFile(
      join(at(language), 'messages.json'),
      JSON.stringify(Object.fromEntries(messages), null, 2),
    );
  }
}
