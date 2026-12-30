import { describe, expect, test } from 'bun:test';
import { SEALED } from '../../test/support/sealed-home';
import { newKeyPair, seal, sharedKey, unseal } from './sealed';

const { home, browser, question, answer } = SEALED;

test('both halves seal in the same way', async () => {
  // The tests of the integration open the same boxes. The extension made the question, and the integration the answer.
  for (const [own, theirs] of [
    [browser, home],
    [home, browser],
  ] as const) {
    const shared = await sharedKey(own, theirs.open);
    expect(await unseal(shared, question.box)).toEqual(question.message);
    expect(await unseal(shared, answer.box, question.box)).toEqual(answer.message);
  }
});

describe('a box', () => {
  test('opens for nobody else, not when it was changed, and not as the answer to something else', async () => {
    const shared = await sharedKey(browser, home.open);
    const box = await seal(shared, { camera: true }, 'question');
    expect(await unseal(shared, box, 'question')).toEqual({ camera: true });
    const stranger = await sharedKey(await newKeyPair(), home.open);
    await expect(unseal(stranger, box, 'question')).rejects.toThrow();
    await expect(unseal(shared, box, 'other question')).rejects.toThrow();
    const at = box.length / 2;
    const changed = box.slice(0, at) + (box[at] === 'A' ? 'B' : 'A') + box.slice(at + 1);
    await expect(unseal(shared, changed, 'question')).rejects.toThrow();
  });

  test('is never the same twice, and does not tell by its length what is in it', async () => {
    const shared = await sharedKey(browser, home.open);
    const call = { phase: 'in_call', camera: false, mic: null };
    const messages = [{}, {}, { camera: true }, call, { name: 'Al' }, { name: 'Žofie 😀' }];
    const boxes = await Promise.all(messages.map((message) => seal(shared, message)));
    expect(new Set(boxes).size).toBe(6);
    expect(new Set(boxes.map(({ length }) => length)).size).toBe(1);
  });
});

test('every key is new, and what is no key is refused', async () => {
  const keys = await Promise.all(Array.from({ length: 20 }, newKeyPair));
  expect(new Set(keys.flatMap(({ open, secret }) => [open, secret])).size).toBe(40);
  for (const nonsense of ['', 'home', 'AAAA', home.open.slice(4), browser.secret])
    await expect(sharedKey(browser, nonsense)).rejects.toThrow();
});
