/** Puts the watchers in place and connects them to the relay. */
import { openHookEnd } from '../channel';
import type { Report } from '../events';
import { watchAudio } from './audio';
import { createBook } from './book';
import { watchConnections } from './connections';
import { watchCapture, watchTracks } from './tracks';
import { quietly } from './wrap';

export function startHook(offerHeadset?: (report: Report) => void): void {
  quietly(() => {
    const send = openHookEnd();
    const report: Report = (source, name, detail) => {
      quietly(() => send({ source, name, detail }));
    };
    const book = createBook(report);

    report('page', 'hook-ready', {
      hid: 'hid' in navigator,
      pretendHeadset: offerHeadset !== undefined,
    });
    // One by one: a browser that lacks one of these can still show the others.
    quietly(() => watchCapture(report, book));
    quietly(() => watchTracks(report, book));
    quietly(() => watchConnections(report, book));
    quietly(() => watchAudio(report, book));
    quietly(() => offerHeadset?.(report));
  });
}
