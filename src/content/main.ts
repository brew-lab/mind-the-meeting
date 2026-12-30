/** Runs in every Meet tab: reads the page and tells the background what it shows. */
import type { PageSigns, Reading, ToBackground, ToTab } from '../shared/contract';
import { readSigns } from './signs';
import { watchMeet } from './watch';

const url = () => new URL(location.href);

const stop = watchMeet({
  doc: document,
  url,
  now: () => performance.now(),
  // An orphaned copy loses its id, and in some versions the whole of chrome.runtime.
  isAlive: () => Boolean(chrome.runtime?.id),
  // Async, so that the error an orphaned copy gets is a rejection and never thrown.
  send: async (reading) =>
    chrome.runtime.sendMessage({ type: 'reading', reading } satisfies ToBackground),
  answer(read) {
    const onMessage = (
      message: ToTab,
      _: unknown,
      respond: (answer: Reading | PageSigns[]) => void,
    ) => {
      if (message.type === 'read-now') respond(read());
      if (message.type === 'read-signs') respond(readSigns(document, url()));
      if (message.type === 'stop') stop();
    };
    chrome.runtime.onMessage.addListener(onMessage);
    return () => chrome.runtime?.onMessage?.removeListener(onMessage);
  },
});
