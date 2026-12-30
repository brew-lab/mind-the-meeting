import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isCode, readLink } from './invitation';

const CODE = 'ABCDEFGH23';
const file = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

test.each([
  [
    `http://homeassistant.local:8123/api/mind_the_meeting/join#${CODE}`,
    'http://homeassistant.local:8123',
  ],
  [`  https://home.example/api/mind_the_meeting/join#${CODE}\n`, 'https://home.example'],
  [`http://[fd00::5]:8123/api/mind_the_meeting/join/#${CODE}`, 'http://[fd00::5]:8123'],
  [
    `https://me:secret@home.example/api/mind_the_meeting/join?fbclid=x#${CODE}?y=1`,
    'https://home.example',
  ],
])('%s is a link', (pasted, origin) => {
  expect(readLink(pasted)).toEqual({ origin, code: CODE });
});

test.each([
  '',
  'http://homeassistant.local:8123',
  `homeassistant.local:8123/api/mind_the_meeting/join#${CODE}`,
  `ftp://homeassistant.local/api/mind_the_meeting/join#${CODE}`,
  'http://homeassistant.local:8123/api/mind_the_meeting/join',
  `http://homeassistant.local:8123/api/mind_the_meeting/join#${CODE.slice(1)}`,
  `http://homeassistant.local:8123/api/mind_the_meeting/join#${CODE}A`,
  `http://homeassistant.local:8123/lovelace#${CODE}`,
  CODE,
])('%p is not', (pasted) => {
  expect(readLink(pasted)).toBeNull();
});

test('a code has ten letters and digits that are hard to mix up', () => {
  expect(isCode(CODE)).toBe(true);
  for (const wrong of [CODE.toLowerCase(), `${CODE}A`, 'ABCDEFGH01', ` ${CODE}`])
    expect(isCode(wrong)).toBe(false);
});

test('the page behind the invitation looks for this extension', () => {
  // Chrome makes the ID from the key: the start of a hash, written with a-p instead of 0-f.
  const { key } = JSON.parse(file('src/manifest.json')) as { key: string };
  const hash = createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex').slice(0, 32);
  const id = hash.replace(/./g, (digit) => String.fromCharCode(97 + parseInt(digit, 16)));
  expect(file('custom_components/mind_the_meeting/join.html')).toContain(
    `const EXTENSION = '${id}';`,
  );
});

test('the extension and the integration have the same version', () => {
  const versions = [
    'package.json',
    'src/manifest.json',
    'custom_components/mind_the_meeting/manifest.json',
  ];
  const found = versions.map((path) => (JSON.parse(file(path)) as { version: string }).version);
  expect(new Set(found).size).toBe(1);
});
