/**
 * Builds the extension into dist/. `--watch` rebuilds on change. `--pseudo` adds made-up translations, to see in a browser
 * that is set to one of PSEUDO_LANGUAGES.
 */
import { cp, mkdir, rm } from 'node:fs/promises';
import { existsSync, watch } from 'node:fs';
import { resolve } from 'node:path';
import { addPseudoLanguages } from './pseudo';

const root = resolve(import.meta.dir, '..');
const dist = resolve(root, 'dist');

/** Output name to entry. Scripts that run in pages must be classic, self-contained files. */
const entries: Record<string, { from: string; format: 'iife' | 'esm' }> = {
  'content.js': { from: 'src/content/main.ts', format: 'iife' },
  'diag-hook.js': { from: 'src/diagnostics/hook.ts', format: 'iife' },
  'diag-hook-headset.js': { from: 'src/diagnostics/hook-headset.ts', format: 'iife' },
  'diag-relay.js': { from: 'src/diagnostics/relay.ts', format: 'iife' },
  'background.js': { from: 'src/background/main.ts', format: 'esm' },
  'popup.js': { from: 'src/ui/popup.ts', format: 'esm' },
  'options.js': { from: 'src/ui/options.ts', format: 'esm' },
  'connect.js': { from: 'src/ui/connect.ts', format: 'esm' },
  'check.js': { from: 'src/ui/check.ts', format: 'esm' },
};

/** Files copied as they are. */
const copies: Record<string, string> = {
  'src/manifest.json': 'manifest.json',
  'src/_locales': '_locales',
  'src/ui/popup.html': 'popup.html',
  'src/ui/options.html': 'options.html',
  'src/ui/connect.html': 'connect.html',
  'src/ui/check.html': 'check.html',
  'src/ui/style.css': 'style.css',
  'static/icons': 'icons',
  'static/mark.svg': 'mark.svg',
  // Each with its licence, which package.ts looks for.
  'static/fonts': 'fonts',
  'static/symbols': 'symbols',
};

export async function build({ pseudo = false } = {}): Promise<void> {
  await rm(dist, { recursive: true, force: true });
  await mkdir(dist, { recursive: true });
  for (const [name, { from, format }] of Object.entries(entries)) {
    const result = await Bun.build({
      entrypoints: [resolve(root, from)],
      target: 'browser',
      format,
      minify: false,
      sourcemap: 'none',
    });
    const output = result.outputs[0];
    if (!result.success || !output)
      throw new AggregateError(result.logs, `building ${name} failed`);
    await Bun.write(resolve(dist, name), output);
  }
  for (const [from, to] of Object.entries(copies)) {
    if (!existsSync(resolve(root, from))) throw new Error(`missing ${from}`);
    await cp(resolve(root, from), resolve(dist, to), { recursive: true });
  }
  if (pseudo) await addPseudoLanguages(dist);
  console.log(`built ${dist}`);
}

if (import.meta.main) {
  const options = { pseudo: process.argv.includes('--pseudo') };
  await build(options);

  if (process.argv.includes('--watch')) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const rebuild = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void build(options).catch((error) => console.error(error)), 100);
    };
    for (const folder of ['src', 'static'])
      watch(resolve(root, folder), { recursive: true }, rebuild);
  }
}
