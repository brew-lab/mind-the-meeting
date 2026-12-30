/**
 * The line between the hook (the page's own world) and the relay (the extension's isolated world).
 *
 * The page sees every window event, so events only carry the handshake. Both scripts run at document_start, before any
 * code of the page, and events are delivered at once, so the port has changed hands before the page can listen. After that
 * everything goes through the port, which page code has no reference to. Either script may run first.
 */
const OFFER = 'meeting-diagnostics-offer';
const ASK = 'meeting-diagnostics-ask';

/** The hook's end. Returns the function to send with. */
export function openHookEnd(): (message: unknown) => void {
  const { port1, port2 } = new MessageChannel();

  const offer = (): boolean => {
    const event = new MessageEvent(OFFER, { ports: [port2], cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented; // the relay's way to say it took the port
  };
  if (!offer()) window.addEventListener(ASK, offer, { once: true });

  // Bound now, so that it still works if the page changes MessagePort later.
  return port1.postMessage.bind(port1);
}

/** The relay's end. Returns the function that closes it. */
export function openRelayEnd(onMessage: (message: unknown) => void): () => void {
  let port: MessagePort | undefined;
  const take = (event: Event): void => {
    port = (event as MessageEvent).ports?.[0];
    if (!port) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    window.removeEventListener(OFFER, take, true);
    port.onmessage = (message) => onMessage(message.data);
  };
  window.addEventListener(OFFER, take, true);
  window.dispatchEvent(new Event(ASK));
  return () => port?.close();
}
