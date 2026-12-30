/**
 * The version is in three files, because the browser, Home Assistant and we ourselves each read another one. This keeps
 * them the same, together with CHANGELOG.md.
 *
 *   bun run bump minor                     or patch, major or 1.2.3: a new version, with what is under "Unreleased"
 *   bun scripts/version.ts --notes 1.2.3   what CHANGELOG.md says about a version, for the release on GitHub
 */
import { resolve } from 'node:path';

const FILES = [
  'package.json',
  'src/manifest.json',
  'custom_components/mind_the_meeting/manifest.json',
];
const CHANGELOG = 'CHANGELOG.md';
const UNRELEASED = '## Unreleased';

/** The first in the file, which is its own: not what a dependency is at. */
const DECLARATION = /^(\s*"version": ")([^"]*)(")/m;

/** Chrome takes nothing but numbers, so there are no versions like 1.0.0-beta. */
const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

const at = (path: string) => resolve(import.meta.dir, '..', path);
const read = (path: string) => Bun.file(at(path)).text();

function fail(reason: string): never {
  console.error(reason);
  process.exit(1);
}

async function currentVersion(): Promise<string> {
  const found = await Promise.all(
    FILES.map(async (path) => ({ path, version: DECLARATION.exec(await read(path))?.[2] })),
  );
  const version = found[0]?.version ?? '';
  if (!VERSION.test(version) || found.some((each) => each.version !== version))
    fail(
      `The version must be the same three numbers everywhere:\n${found.map((each) => `- ${each.path}: ${each.version}`).join('\n')}`,
    );
  return version;
}

function next(version: string, step: string): string {
  const [major = 0, minor = 0, patch = 0] = version.split('.').map(Number);
  if (step === 'major') return `${major + 1}.0.0`;
  if (step === 'minor') return `${major}.${minor + 1}.0`;
  if (step === 'patch') return `${major}.${minor}.${patch + 1}`;
  if (VERSION.test(step)) return step;
  return fail('Say which version: patch, minor, major, or three numbers like 1.2.3.');
}

/** What is below a heading, up to the next one of the same size. Null when there is no such heading. */
function section(changelog: string, isHeading: (line: string) => boolean): string | null {
  const lines = changelog.split('\n');
  const start = lines.findIndex(isHeading);
  if (start < 0) return null;
  const length = lines.slice(start + 1).findIndex((line) => line.startsWith('## '));
  return lines
    .slice(start + 1, length < 0 ? undefined : start + 1 + length)
    .join('\n')
    .trim();
}

const headingOf = (version: string) => (line: string) =>
  line === `## ${version}` || line.startsWith(`## ${version} `);

async function bump(step: string): Promise<void> {
  const version = next(await currentVersion(), step);
  const changelog = await read(CHANGELOG);
  if (section(changelog, headingOf(version)) !== null)
    fail(`${CHANGELOG} already has ${version}, and a version is released once.`);
  if (!section(changelog, (line) => line === UNRELEASED))
    fail(
      `${CHANGELOG} has nothing under "${UNRELEASED}". Say there what is new for the people who use Mind the Meeting.`,
    );

  const today = new Date().toLocaleDateString('sv'); // Like 2027-01-31.
  await Bun.write(
    at(CHANGELOG),
    changelog.replace(`${UNRELEASED}\n`, `${UNRELEASED}\n\n## ${version} (${today})\n`),
  );
  for (const path of FILES)
    await Bun.write(at(path), (await read(path)).replace(DECLARATION, `$1${version}$3`));
  console.log(`${version}. It is released as soon as this is merged into main.`);
}

const [what, version] = process.argv.slice(2);
if (what === '--notes') {
  const notes = section(await read(CHANGELOG), headingOf(version ?? ''));
  console.log(notes || fail(`${CHANGELOG} says nothing about ${version}.`));
} else {
  await bump(what ?? '');
}
