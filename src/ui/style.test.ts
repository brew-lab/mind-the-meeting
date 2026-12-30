/** What the pages, the invitation's page and the toolbar button have to agree on, though none of them can share a file. */
import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { BADGE_COLORS } from '../background/badge';

const root = new URL('../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');

const style = read('src/ui/style.css');
const joinPage = read('custom_components/mind_the_meeting/join.html');
const pages = readdirSync(new URL('src/ui', root)).filter((name) =>
  /(?<!\.test)\.(html|ts)$/.test(name),
);
const ui = pages.map((name) => read(`src/ui/${name}`)).join('\n');

/** The custom properties by name. The first of each, because the later ones are for those who want no movement. */
function tokens(css: string): Map<string, string> {
  const found = [...css.matchAll(/^\s*(--[\w-]+): ([^;]+);/gm)];
  return new Map(found.reverse().map(([, name, value]) => [name!, value!]));
}

test("the invitation's page looks like the extension, but for the font", () => {
  const ours = tokens(style);
  const theirs = tokens(joinPage);
  expect(theirs.size).toBeGreaterThan(15);
  expect(theirs.get('--font')).toBe('system-ui, sans-serif');
  theirs.delete('--font');
  for (const [name, value] of theirs) expect([name, value]).toEqual([name, ours.get(name)!]);
});

test('every token is used, and every name of one exists', () => {
  for (const css of [style, joinPage]) {
    const used = new Set([...css.matchAll(/var\((--[\w-]+)\)/g)].map(([, name]) => name!));
    expect([...used].toSorted()).toEqual([...tokens(css).keys()].toSorted());
  }
});

test('red is only for a camera or microphone that is on in a call', () => {
  const rules = style.matchAll(/([^{}]+)\{([^{}]*)\}/g);
  const red = [...rules].filter(([, , body]) => /var\(--live\)/.test(body!));
  expect(red.map(([, selector]) => selector!.trim())).toEqual(['.leaf']);
  expect(joinPage).not.toContain('--live');
});

test('the badge has the colours of a note', () => {
  const { background, text } = BADGE_COLORS;
  const byNight = (name: string) =>
    tokens(style)
      .get(name)
      ?.match(/, (#\w+)\)/)?.[1];
  expect([background, text]).toEqual([
    byNight('--secondary-container')!,
    byNight('--on-secondary-container')!,
  ]);
});

test('every symbol is there once, and none for nothing', () => {
  const names = [...read('static/symbols/rounded.svg').matchAll(/ id="([\w-]+)"/g)].map(
    ([, id]) => id!,
  );
  expect(names.length).toBe(new Set(names).size);
  const inPages = [...ui.matchAll(/rounded\.svg#([\w-]+)/g)].map(([, name]) => name!);
  expect(inPages.filter((name) => !names.includes(name))).toEqual([]);
  expect(names.filter((name) => !inPages.includes(name) && !ui.includes(`'${name}'`))).toEqual([]);
});
