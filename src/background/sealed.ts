/**
 * Keeps what is said to Home Assistant between the two, also over plain http. Each has a key of its own and knows the
 * open half of the other's. ECDH makes one secret out of that, HKDF turns it into a key, and AES-GCM encrypts with that
 * key and notices every change. Push messages are sealed with the same parts (RFC 8291), and the browser has all of them built
 * in. The other end is custom_components/mind_the_meeting/sealed.py.
 */
import type { KeyPair } from '../shared/contract';

const NONCE_BYTES = 12;

/** Boxes are filled up to a multiple of this. Otherwise their length would tell what is on: "true" is shorter than "false". */
const BLOCK_BYTES = 512;

const SPACE = 0x20;

const CURVE = { name: 'ECDH', namedCurve: 'P-256' };

export async function newKeyPair(): Promise<KeyPair> {
  const { publicKey, privateKey } = await crypto.subtle.generateKey(CURVE, true, ['deriveBits']);
  return {
    open: toBase64(await crypto.subtle.exportKey('raw', publicKey)),
    secret: toBase64(await crypto.subtle.exportKey('pkcs8', privateKey)),
  };
}

/** The key that only these two can make. Rejects when `theirs` is no key. */
export async function sharedKey(own: KeyPair, theirs: string): Promise<CryptoKey> {
  const secret = await crypto.subtle.deriveBits(
    {
      name: 'ECDH',
      public: await crypto.subtle.importKey('raw', fromBase64(theirs), CURVE, false, []),
    },
    await crypto.subtle.importKey('pkcs8', fromBase64(own.secret), CURVE, false, ['deriveBits']),
    256,
  );
  const info = toBytes(`mind_the_meeting ${[own.open, theirs].toSorted().join(' ')}`);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info },
    await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']),
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** An answer is sealed `about` the box that it answers, and cannot be opened as the answer to another. */
export async function seal(key: CryptoKey, message: object, about = ''): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  const text = toBytes(JSON.stringify(message));
  const filled = new Uint8Array(Math.ceil(text.length / BLOCK_BYTES) * BLOCK_BYTES).fill(SPACE);
  filled.set(text);
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: toBytes(about) },
    key,
    filled,
  );
  return toBase64(await new Blob([iv, sealed]).arrayBuffer());
}

/** Rejects when anybody else sealed it, or changed it. */
export async function unseal(key: CryptoKey, box: string, about = ''): Promise<object> {
  const bytes = fromBase64(box);
  const text = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: bytes.subarray(0, NONCE_BYTES),
      additionalData: toBytes(about),
    },
    key,
    bytes.subarray(NONCE_BYTES),
  );
  return JSON.parse(new TextDecoder().decode(text)) as object;
}

function toBase64(bytes: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

function fromBase64(text: string) {
  return Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));
}

function toBytes(text: string) {
  return new TextEncoder().encode(text);
}
