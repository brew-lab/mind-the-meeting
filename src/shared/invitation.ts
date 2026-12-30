/** The invitation as a link: the page of the integration, with the code after the #, which browsers send to nobody. */
import type { Invitation } from './contract';

const CODE = '[A-Z2-9]{10}';

export function isCode(text: string): boolean {
  return new RegExp(`^${CODE}$`).test(text);
}

/** Null when this is not the whole link. What some mail and chat programs add to the end of links does not matter. */
export function readLink(pasted: string): Invitation | null {
  const text = pasted.trim();
  if (!URL.canParse(text)) return null;
  const { protocol, origin, pathname, hash } = new URL(text);
  const code = new RegExp(`^#(${CODE})(?![A-Z0-9])`).exec(hash)?.[1];
  if (!/^https?:$/.test(protocol) || !pathname.startsWith('/api/mind_the_meeting/join') || !code)
    return null;
  return { origin, code };
}
