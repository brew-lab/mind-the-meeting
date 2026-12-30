/** Who may ask the background what. */
import type { Invitation, ToBackground } from '../shared/contract';
import { isCode } from '../shared/invitation';
import { isMeetUrl } from './merge';

type Type = ToBackground['type'];

/** The part of chrome.runtime.MessageSender that matters here. */
export interface Sender {
  id?: string;
  url?: string;
  origin?: string;
  frameId?: number;
  documentLifecycle?: string;
  tab?: { id?: number };
}

/**
 * Meet's page is not ours, so a script in it may only report what it sees. Everything else, such as reading the report
 * or making a test request, is for the extension's own pages.
 */
export function mayAsk(type: Type, sender: Sender, own: { id: string; origin: string }): boolean {
  if (sender.id !== own.id || !sender.url) return false;
  if (type !== 'reading' && type !== 'diag-events')
    return URL.canParse(sender.url) && sender.url.startsWith(`${own.origin}/`);
  if (sender.tab?.id === undefined || !isMeetUrl(sender.url)) return false;
  if (type === 'diag-events') return true;
  // Neither a frame inside a page nor a page that Chrome loads ahead of a click is where the user is.
  return sender.frameId === 0 && sender.documentLifecycle !== 'prerender';
}

/**
 * What the page behind an invitation says, or null when that must be ignored.
 *
 * Any website can have a page at that path. So it can only make the extension ask the user, and the address that the user
 * is shown is the browser's word and not the page's. Hidden frames in other pages may not even do that.
 */
export function fromPage(message: unknown, sender: Sender): 'hello' | Invitation | null {
  if (sender.frameId !== 0 || sender.tab?.id === undefined) return null;
  if (sender.documentLifecycle === 'prerender') return null;
  const { origin } = sender;
  if (!origin || !/^https?:/.test(origin) || !URL.canParse(origin)) return null;
  const { type, code } = (message ?? {}) as { type?: unknown; code?: unknown };
  if (type === 'hello') return 'hello';
  if (type !== 'connect' || typeof code !== 'string' || !isCode(code)) return null;
  return { origin, code };
}
