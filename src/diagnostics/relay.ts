/** Runs in the isolated world of Meet pages while a check is on: passes on what the hook saw. */
import type { ToBackground } from '../shared/contract';
import { openRelayEnd } from './channel';
import { LONGEST_MS, type NewEvent } from './events';
import { createForwarder } from './forwarder';

const close = openRelayEnd(createForwarder((events) => void pass(events)));

// Both scripts stay until the page is reloaded, even when the check is over. The recorder ignores them by then, but a
// tab that is left open must not wake the background for ever.
setTimeout(close, LONGEST_MS);

async function pass(events: NewEvent[]): Promise<void> {
  const message: ToBackground = { type: 'diag-events', events };
  try {
    await chrome.runtime.sendMessage(message);
  } catch {
    // The extension was reloaded or updated: this copy of the relay can never reach it again.
    if (!chrome.runtime?.id) close();
  }
}
