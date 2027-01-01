/** What the pages, the invitation's page and the toolbar button have to agree on, though none of them can share a file. */
import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { PAINT } from '../../brand/draw';
import { framePicture } from '../../brand/things';
import { BADGE_COLORS } from '../background/badge';

const root = new URL('../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');

const style = read('src/ui/style.css');
const joinPage = read('custom_components/mind_the_meeting/join.html');
const pages = readdirSync(new URL('src/ui', root)).filter((name) =>
  /(?<!\.test)\.(html|ts)$/.test(name),
);
const ui = pages.map((name) => read(`src/ui/${name}`)).join('\n');

/** The values of each custom property by its name. A second one is for the dark, or for those who want no movement. */
function tokens(css: string): Map<string, string[]> {
  const found = [...css.matchAll(/^\s*(--[\w-]+): (url\("[^"]*"\)|[^;]+);/gm)];
  const named = Map.groupBy(found, ([, name]) => name!);
  return new Map([...named].map(([name, all]) => [name, all.map(([, , value]) => value!)]));
}

/** All declarations outside `:root` as [selector, property, value], without those that depend on something. */
function declarations(css: string): [string, string, string][] {
  const plain = css
    .replace(/^[^]*<style>|<\/style>[^]*$/g, '')
    .replace(/\/\*[^]*?\*\//g, '')
    .replace(/@[^{}]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '')
    .replace(/:root \{[^}]*\}/g, '');
  const rules = [...plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  return rules.flatMap(([, selectors, body]) =>
    selectors!
      .split(/,(?![^(]*\))/)
      .flatMap((selector) =>
        [...body!.matchAll(/([\w-]+):\s*([^;]+);/g)].map(
          ([, property, value]): [string, string, string] => [
            selector.trim(),
            property!,
            value!.replace(/\s+/g, ' '),
          ],
        ),
      ),
  );
}

/** What a part looks like, by the rules that name it alone. */
function part(css: string, name: string): Record<string, string> {
  const own = declarations(css).filter(([selector]) => selector === name);
  return Object.fromEntries(own.map(([, property, value]) => [property, value]));
}

test("the invitation's page looks like the extension, but for the font", () => {
  const ours = tokens(style);
  const theirs = tokens(joinPage);
  expect(theirs.size).toBeGreaterThan(15);
  expect(theirs.get('--font')).toEqual(['system-ui, sans-serif']);
  theirs.delete('--font');
  for (const [name, values] of theirs) expect([name, values]).toEqual([name, ours.get(name)!]);
});

test.each(['.card', '.note', '.good', '.button', '.filled', '.outlined', '.icon', 'h2'])(
  "%s is the same on the invitation's page",
  (name) => {
    const ours = part(style, name);
    expect(ours).not.toEqual({});
    expect(part(joinPage, name)).toEqual(ours);
  },
);

test('every token is used, and every name of one exists', () => {
  for (const css of [style, joinPage]) {
    const used = new Set([...css.matchAll(/var\((--[\w-]+)\)/g)].map(([, name]) => name!));
    expect([...used].toSorted()).toEqual([...tokens(css).keys()].toSorted());
  }
});

test('the light is only for a camera or microphone that is on in a call', () => {
  for (const token of ['--live', '--lit']) {
    const lit = [...style.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, , body]) =>
      body!.includes(`var(${token})`),
    );
    const selectors = lit.map(([, selector]) => selector!.trim());
    expect(selectors).toEqual([token === '--live' ? '.light' : '.light .lines']);
    expect(joinPage).not.toContain(token);
  }
});

const website = read('site/src/styles/style.css');

test('the brand, the pages and the website have the same colours', () => {
  const { light, dark } = PAINT;
  const both = (name: keyof typeof light) => [`light-dark(${light[name]}, ${dark[name]})`];
  for (const css of [style, website]) {
    const all = tokens(css);
    expect(all.get('--surface')).toEqual(both('ground'));
    expect(all.get('--line')).toEqual(both('line'));
    expect(all.get('--live')).toEqual(both('light'));
    expect(all.get('--lit')).toEqual(both('lit'));
  }
});

test('the frame of a notice is the one that the brand draws, in the colour of the other lines', () => {
  const frames = [PAINT.light, PAINT.dark].map(
    ({ line }) => `url("data:image/svg+xml,${framePicture(line).replaceAll('#', '%23')}")`,
  );
  for (const css of [style, joinPage, website]) expect(tokens(css).get('--frame')).toEqual(frames);
});

/** What a value may say beside tokens and numbers. */
const NO_COLOR = /^(none|transparent|currentcolor|inherit|solid|dashed|inset|in|srgb|color-mix)$/;

test.each(Object.entries({ style, joinPage }))('every colour in %s is a token', (_, css) => {
  const colored = declarations(css).filter(([, property]) =>
    /^(color|fill|background|border|outline|box-shadow)/.test(property),
  );
  expect(colored.length).toBeGreaterThan(20);
  const written = colored.flatMap(([selector, property, value]) =>
    (value.replace(/var\([^)]*\)/g, '').match(/(?<![\w.])[#a-z][\w-]*/gi) ?? [])
      .filter((word) => !NO_COLOR.test(word))
      .map((word) => `${selector} { ${property}: ${word} }`),
  );
  expect(written).toEqual([]);
});

test('the badge has the colours of a note', () => {
  const { background, text } = BADGE_COLORS;
  const byNight = (name: string) =>
    tokens(style)
      .get(name)?.[0]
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
  const inPages = [...ui.matchAll(/#symbol-([\w-]+)/g)].map(([, name]) => name!);
  expect(inPages.filter((name) => !names.includes(name))).toEqual([]);
  expect(names.filter((name) => !inPages.includes(name) && !ui.includes(`'${name}'`))).toEqual([]);
});

test('no page waits for a file with pictures, because Chrome shows no popup that is still loading', () => {
  expect(ui).not.toMatch(/<use\s[^>]*href="(?!#(symbol|thing)-)/);
  expect(ui).not.toContain('.svg#');
});

test("the invitation's page has the same symbols, and passes on their licence", () => {
  const symbols = (text: string) => {
    const all = text.matchAll(/<symbol id="([\w-]+)"[^]*?\sd="([^"]+)"/g);
    return new Map([...all].map(([, id, path]) => [id!, path!]));
  };
  const ours = symbols(read('static/symbols/rounded.svg'));
  const both = [...symbols(joinPage)].filter(([id]) => ours.has(id));
  expect(both.length).toBeGreaterThan(3);
  for (const [id, path] of both) expect([id, path]).toEqual([id, ours.get(id)!]);
  expect(read('custom_components/mind_the_meeting/symbols-license.txt')).toBe(
    read('static/symbols/LICENSE.txt'),
  );
});
