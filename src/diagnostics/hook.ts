/** Runs in the page's own world while a check is on. Puts the watchers in place and connects them to the relay. */
import { openHookEnd } from './channel';
import type { Report } from './events';
import { watchAudio } from './page/audio';
import { createBook } from './page/book';
import { watchConnections } from './page/connections';
import { watchCapture, watchTracks } from './page/tracks';
import { quietly } from './page/wrap';

quietly(() => {
  const send = openHookEnd();
  const report: Report = (source, name, detail) => {
    quietly(() => send({ source, name, detail }));
  };
  const book = createBook(report);

  report('page', 'hook-ready', {});
  // One by one: a browser that lacks one of these can still show the others.
  quietly(() => watchCapture(report, book));
  quietly(() => watchTracks(report, book));
  quietly(() => watchConnections(report, book));
  quietly(() => watchAudio(report, book));
});
