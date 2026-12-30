/** Unit tests have no browser. Here the texts come from the English file, by the rules of chrome.i18n. See bunfig.toml. */
import { beforeEach } from 'bun:test';
import english from '../_locales/en/messages.json';

export interface Message {
  message: string;
  description?: string;
  placeholders?: Record<string, { content: string; example?: string }>;
}

const messages: Record<string, Message> = english;

function getMessage(key: string, values: string[] = []): string {
  const { message = '', placeholders = {} } = messages[key] ?? {};
  // The browser would leave a gap and say nothing.
  if (message && values.length !== Object.keys(placeholders).length)
    throw new Error(`"${key}" needs other values than ${JSON.stringify(values)}`);
  return message.replace(/\$(\w+)\$/g, (_, name: string) => {
    const place = placeholders[name.toLowerCase()]?.content.slice(1);
    return values[Number(place) - 1] ?? '';
  });
}

const i18n = { getMessage, getUILanguage: () => 'en-GB' };

/** Tests of other things put a pretend `chrome` of their own in place, and leave it there. */
beforeEach(() => {
  Object.assign(globalThis, { chrome: { ...globalThis.chrome, i18n: { ...i18n } } });
});
