/** Builds the website in each way that there is, and looks at the pages that come out. */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PSEUDO_LANGUAGES } from '../../scripts/pseudo';
import config from '../astro.config';
import { mistakes } from '../src/mistakes';
import english from '../src/texts/en.json';

const site = join(import.meta.dir, '..');
const HOME = new URL(config.base!, config.site).href;
const LANGUAGES = readdirSync(join(site, 'src/texts')).map((file) => file.replace('.json', ''));

interface Part {
  tag: string;
  attributes: Record<string, string>;
}

interface Page {
  name: string;
  /** Where it is on the web. */
  address: string;
  html: string;
  parts: Part[];
  /** What is written in it, without what is in another language. */
  words: string[];
}

type Build = Record<string, Page>;

const folder = mkdtempSync(join(tmpdir(), 'mind-the-meeting-site-'));
const builds: Record<'production' | 'pseudo' | 'other-store', Build> = {
  production: {},
  pseudo: {},
  'other-store': {},
};

function read(build: string, name: string): Page {
  const html = readFileSync(join(folder, build, name), 'utf8');
  const parts: Part[] = [];
  const words: string[] = [];
  let foreign = false;
  new HTMLRewriter()
    .on('*', {
      element({ tagName, attributes }) {
        parts.push({ tag: tagName, attributes: Object.fromEntries(attributes) });
      },
    })
    .on('body [lang]', {
      element(element) {
        foreign = true;
        element.onEndTag(() => void (foreign = false));
      },
    })
    .on('title, body *', {
      text({ text }) {
        if (!foreign && text.trim()) words.push(text.replace(/&#?\w+;/g, ''));
      },
    })
    .transform(html);
  return { name, address: HOME + name.replace('index.html', ''), html, parts, words };
}

beforeAll(() => {
  // One after the other, because Astro puts what it needs in between into the same folder every time.
  for (const mode of Object.keys(builds) as (keyof typeof builds)[]) {
    const outDir = join(folder, mode);
    const command = ['bun', 'run', 'build', '--mode', mode, '--outDir', outDir];
    const { success, stdout, stderr } = Bun.spawnSync(command, { cwd: site });
    if (!success) throw new Error(`${stdout.toString()}${stderr.toString()}`);
    const files = readdirSync(outDir, { recursive: true }).map(String);
    for (const name of files.filter((file) => file.endsWith('.html')))
      builds[mode][name] = read(mode, name);
  }
}, 60_000);

afterAll(() => rmSync(folder, { recursive: true }));

const values = ({ parts }: Page, name: string) =>
  parts.flatMap(({ attributes }) => attributes[name] ?? []);
const links = ({ parts }: Page, rel: string) =>
  parts.filter(({ tag, attributes }) => tag === 'link' && attributes.rel === rel);
const meta = ({ parts }: Page, name: string) =>
  parts.flatMap(({ attributes: { property, name: other, content = '' } }) =>
    (property ?? other) === name ? content : [],
  );

describe.each(['production', 'pseudo', 'other-store'] as const)('the build "%s"', (mode) => {
  const pages = () => Object.values(builds[mode]);

  test('has one page for each language, and one for what is not there', () => {
    const languages = new Set([...LANGUAGES, ...(mode === 'pseudo' ? PSEUDO_LANGUAGES : [])]);
    const names = [...languages].map((code) =>
      code === 'en' ? 'index.html' : `${code}/index.html`,
    );
    expect(Object.keys(builds[mode]).sort()).toEqual(['404.html', ...names].sort());
  });

  test('has no script', () => {
    for (const { name, parts, html } of pages()) {
      const handlers = parts.flatMap(({ attributes }) =>
        Object.keys(attributes).filter((key) => key.startsWith('on')),
      );
      expect([name, parts.filter(({ tag }) => tag === 'script'), handlers]).toEqual([name, [], []]);
      expect(html).not.toContain('javascript:');
    }
  });

  test('loads nothing from elsewhere', () => {
    for (const page of pages()) {
      // Every address but those that somebody has to choose, and those that say where a page is.
      const others = page.parts.filter(
        ({ tag, attributes }) => tag !== 'a' && !/canonical|alternate/.test(attributes.rel ?? ''),
      );
      const loaded = others.flatMap(({ attributes: { src = [], srcset = [], href = [] } }) =>
        [src, srcset, href].flat(),
      );
      expect(loaded.length).toBeGreaterThan(3);
      const outside = loaded.filter((to) => !new URL(to, page.address).href.startsWith(HOME));
      expect([page.name, outside]).toEqual([page.name, []]);
      expect(page.html).not.toMatch(/<style|style="/);
      // The stylesheet, and the font in it, which has to be the one that the page asks for in advance.
      const [sheet, font] = ['stylesheet', 'preload'].map((rel) => links(page, rel));
      const css = readFileSync(file(mode, sheet![0]!.attributes.href!), 'utf8');
      const all = [...css.matchAll(/url\((?:"([^"]+)"|'([^']+)'|([^)]+))\)|@import/g)];
      const inside = all
        .map(([, one, two, three]) => one ?? two ?? three)
        .filter((to) => !to?.startsWith('data:'));
      expect(inside).toEqual(font!.map(({ attributes }) => attributes.href));
    }
  });

  test('has no link to nowhere', () => {
    for (const page of pages()) {
      const linked = ['href', 'src', 'srcset'].flatMap((name) => values(page, name));
      const all = [...linked, ...meta(page, 'og:image')].map((to) => new URL(to, page.address));
      const own = all.filter(({ origin }) => origin === new URL(HOME).origin);
      expect(own.length).toBeGreaterThan(3);
      const ids = values(page, 'id');
      const dead = own.filter(
        ({ pathname, hash }) =>
          !pathname.startsWith(new URL(HOME).pathname) ||
          !existsSync(file(mode, pathname)) ||
          (hash && !ids.includes(hash.slice(1))),
      );
      expect([page.name, dead.map(String)]).toEqual([page.name, []]);
      expect(values(page, 'aria-labelledby').filter((id) => !ids.includes(id))).toEqual([]);
      expect(ids.length).toBe(new Set(ids).size);
      // It is shown at any depth, so nothing in it may depend on where it is.
      if (page.name === '404.html')
        expect(linked.filter((to) => !/^(\/|#|https:)/.test(to))).toEqual([]);
    }
  });

  test('names the other languages if there are any', () => {
    const { '404.html': _, ...translated } = builds[mode];
    const all = Object.values(translated);
    for (const page of all) {
      expect(meta(page, 'robots')).toEqual(['index, follow']);
      const others = all.filter((other) => other !== page);
      const alternates = links(page, 'alternate').map(({ attributes }) => attributes.href!);
      const expected = others.length ? [...all.map(({ address }) => address), HOME] : [];
      expect(alternates.sort()).toEqual(expected.sort());
      expect(meta(page, 'og:locale:alternate').length).toBe(others.length);
      expect(links(page, 'canonical')[0]!.attributes.href).toBe(page.address);
      const inFooter = page.parts.filter(({ tag, attributes }) => tag === 'a' && attributes.lang);
      expect(inFooter.map(({ attributes }) => new URL(attributes.href!, HOME).href).sort()).toEqual(
        others.map(({ address }) => address).sort(),
      );
    }
  });
});

/** The file that GitHub Pages would answer with. */
function file(build: string, path: string): string {
  const inside = path.slice(new URL(HOME).pathname.length);
  return join(
    folder,
    build,
    inside === '' || inside.endsWith('/') ? `${inside}index.html` : inside,
  );
}

test('every word of a page can be translated', () => {
  for (const code of PSEUDO_LANGUAGES) {
    const page = builds.pseudo[`${code}/index.html`]!;
    const spoken = ['alt', 'title', 'aria-label'].flatMap((name) => values(page, name));
    const shared = ['description', 'og:site_name', 'og:title', 'og:description', 'og:image:alt'];
    const inHead = shared.flatMap((name) => meta(page, name));
    expect(inHead.length).toBe(shared.length);
    expect(page.words.length).toBeGreaterThan(80);
    // The made-up translation has none of these letters.
    const left = [...page.words, ...spoken, ...inHead].filter((text) => /[a-z]/i.test(text));
    expect([code, left]).toEqual([code, []]);
    const [html] = page.parts;
    expect(html!.attributes).toEqual({ lang: code, dir: code === 'he' ? 'rtl' : 'ltr' });
  }
});

test('three places follow whether the extension is in the store', () => {
  const { opening, setting_up, last } = english;
  const words = {
    before: [
      opening.not_in_store.button,
      opening.not_in_store.note,
      setting_up.extension.not_in_store.note,
      setting_up.extension.not_in_store.link,
      last.not_in_store,
    ],
    after: [
      opening.in_store.button,
      opening.in_store.note,
      setting_up.extension.in_store.link,
      last.in_store,
    ],
  };
  const pages = [builds.production, builds['other-store']].map((build) => build['index.html']!);
  const inStore = (page: Page) =>
    values(page, 'href').filter((to) => to.startsWith('https://chromewebstore.google.com/')).length;
  const [before, after] = pages.sort((one, other) => inStore(one) - inStore(other));
  expect([inStore(before!), inStore(after!)]).toEqual([0, 3]);
  const shown = (page: Page, texts: string[]) => texts.filter((text) => page.words.includes(text));
  expect(shown(before!, words.before)).toEqual(words.before);
  expect(shown(before!, words.after)).toEqual([]);
  expect(shown(after!, words.after)).toEqual(words.after);
  expect(shown(after!, words.before)).toEqual([]);
});

test('a mistake in a translation is found, and it says where', () => {
  const { name: _, ...rest } = english;
  const german = {
    ...rest,
    language: { ...english.language, locale: 'de_DE' },
    top: { ...english.top, more: 'Mehr' },
    footer: { ...english.footer, made_by: 'Mind the Meeting ist von Brew Studio.' },
    setting_up: {
      ...english.setting_up,
      connect: { title: 'Verbinden', text: '**Verbinden** wählen.' },
    },
  };
  expect(mistakes('de', { ...english, language: german.language }, english)).toEqual([]);
  expect(mistakes('de', german, english)).toEqual([
    'src/texts/de.json: name is missing',
    'src/texts/de.json: setting_up.connect.text has to have these marks: ** ** ** **',
    'src/texts/de.json: footer.made_by has to have these marks: $NAME$',
    'src/texts/de.json: top.more is not a text',
  ]);
  expect(mistakes('pt_BR', english, english)).toEqual([
    'src/texts/pt_BR.json: the name has to be like pt-BR.json',
    'src/texts/pt_BR.json: language.locale has to be the one of this language, like pt_BR',
  ]);
});
