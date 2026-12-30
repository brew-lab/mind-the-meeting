/** The guided check, the way a user goes through it: with its own window beside Meet. */
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import type { CheckStep, DiagReport, Reading } from '../../src/shared/contract';
import { FILES } from '../../src/shared/contract';
import { LONGEST_MS } from '../../src/diagnostics/events';
import type { Look, Plumbing } from '../fixtures/meet/look';
import type { Meet } from '../support/meet';
import type { Extension } from '../support/extension';
import { expect, test } from '../support/test';

const STEPS: CheckStep[] = [
  'pre-join',
  'joined',
  'muted',
  'unmuted',
  'camera-off',
  'camera-on',
  'background',
  'left',
];

/** What the user does in Meet at each step, and what Mind the Meeting should have noticed by then. */
const ACTIONS: Record<CheckStep, { act: (meet: Meet) => Promise<void>; seen: Partial<Reading> }> = {
  'pre-join': { act: async () => {}, seen: { phase: 'lobby', mic: 'on', camera: 'on' } },
  joined: { act: (meet) => meet.click('join'), seen: { phase: 'in_call' } },
  muted: { act: (meet) => meet.click('mic'), seen: { mic: 'off' } },
  unmuted: { act: (meet) => meet.click('mic'), seen: { mic: 'on' } },
  'camera-off': { act: (meet) => meet.click('camera'), seen: { camera: 'off' } },
  'camera-on': { act: (meet) => meet.click('camera'), seen: { camera: 'on' } },
  background: {
    act: async (meet) => void (await meet.page.context().newPage()),
    seen: { phase: 'in_call', mic: 'on', camera: 'on' },
  },
  left: { act: (meet) => meet.click('leave'), seen: { phase: 'none' } },
};

async function startCheck(extension: Extension, { headset = false } = {}): Promise<Page> {
  const check = await extension.openPage(FILES.check);
  if (headset) await check.getByRole('checkbox', { name: /pretend headset/ }).check();
  await check.getByRole('button', { name: 'Start the check' }).click();
  await expect(check.getByRole('button', { name: "I've done that" })).toBeVisible();
  return check;
}

/** Says that Meet is open. What the hook reports as it loads takes a moment to arrive. */
async function goToSteps(extension: Extension, check: Page): Promise<void> {
  const status = () => extension.ask({ type: 'diag-status' });
  await expect.poll(async () => (await status()).hooked).toBe(true);
  await check.getByRole('button', { name: "I've done that" }).click();
  await expect(check.getByText('Step 1 of 8')).toBeVisible();
}

/** Does every step in Meet and confirms it in the check window. */
async function goThroughSteps(extension: Extension, check: Page, meet: Meet): Promise<void> {
  const done = check.getByRole('button', { name: "I've done that" });
  await goToSteps(extension, check);
  for (const [index, step] of STEPS.entries()) {
    await expect(check.getByText(`Step ${index + 1} of ${STEPS.length}`)).toBeVisible();
    const { act, seen } = ACTIONS[step];
    await act(meet);
    await meet.settled();
    // A person takes longer than this to get from one window to the other.
    await expect.poll(async () => (await extension.status()).state).toMatchObject(seen);
    await done.click();
  }
}

async function saveReport(check: Page): Promise<DiagReport> {
  const saving = check.waitForEvent('download');
  await check.getByRole('button', { name: 'Save report' }).click();
  const download = await saving;
  expect(download.suggestedFilename()).toMatch(/\.json$/);
  return JSON.parse(await readFile(await download.path(), 'utf8')) as DiagReport;
}

const sourcesIn = (report: DiagReport) => new Set(report.events.map(({ source }) => source));

const ways: Partial<Plumbing>[] = [
  { muteBy: 'enabled', cameraOffBy: 'enabled' },
  { muteBy: 'replace-track', cameraOffBy: 'replace-track' },
  { muteBy: 'gain', cameraOffBy: 'stop' },
];
const MUTE_SIGNS: Record<Plumbing['muteBy'], RegExp> = {
  // This page sends the microphone through a sound graph, so the microphone's own track is not the one it sends.
  enabled: /^Muted: a track that is not sent was switched off/,
  'replace-track': /^Muted: a sender was given nothing to send/,
  gain: /^Muted: a volume went to zero/,
};
for (const plumbing of ways)
  test(`from start to saved report, with a Meet that mutes by ${plumbing.muteBy}`, async ({
    extension,
  }) => {
    test.setTimeout(90_000);
    const check = await startCheck(extension);
    const meet = await extension.openMeet({ plumbing: { media: true, ...plumbing } });
    await goThroughSteps(extension, check, meet);
    await expect(check.getByText('8 of 8 matched')).toBeVisible();

    // The window sums up what Meet did underneath, for whoever wants to know.
    await check.getByText('What else changed in Meet').click();
    await expect(check.getByText(MUTE_SIGNS[plumbing.muteBy!])).toBeVisible();

    const report = await saveReport(check);
    expect(report.version).toBe(1);
    expect(report.browser).toMatch(/^\w+ \d+$/);
    expect(report.pretendHeadset).toBe(false);
    expect(report.steps.map(({ step, matched }) => [step, matched])).toEqual(
      STEPS.map((step) => [step, true]),
    );
    // The point of the check: what Meet does underneath is in the report.
    expect([...sourcesIn(report)]).toEqual(
      expect.arrayContaining(['reading', 'step', 'track', 'connection']),
    );
    expect(sourcesIn(report)).not.toContain('headset');
    const times = report.events.map(({ t }) => t);
    expect(times.every((t) => Number.isFinite(t) && t >= 0)).toBe(true);

    expect(await meet.intrusions()).toEqual([]);
    expect(meet.console).toEqual([]);
  });

test('a call works as before while it is being recorded', async ({ extension }) => {
  await startCheck(extension, { headset: true });
  const meet = await extension.openMeet({
    plumbing: { media: true, cameraOffBy: 'replace-track' },
  });
  await meet.click('join');
  await meet.settled();
  await expect.poll(() => meet.sending(1500), { timeout: 20_000 }).toMatchObject({ loud: true });
  await meet.click('mic');
  await meet.click('camera');
  await meet.settled();
  await meet.page.waitForTimeout(500);
  expect(await meet.sending(1500)).toMatchObject({ loud: false, videoFrames: 0 });
  await meet.click('mic');
  await meet.click('camera');
  await meet.settled();
  await meet.page.waitForTimeout(500);
  const sending = await meet.sending(1500);
  expect(sending.loud).toBe(true);
  expect(sending.videoFrames).toBeGreaterThan(2);
  expect(await meet.intrusions()).toEqual([]);
  expect(meet.console).toEqual([]);
});

test('a pretend headset hears what Meet tells headsets', async ({ extension }) => {
  test.setTimeout(90_000);
  const check = await startCheck(extension, { headset: true });
  const meet = await extension.openMeet({ plumbing: { media: true } });
  expect(await meet.connectHeadset(true)).toBe(true);
  await goThroughSteps(extension, check, meet);
  await expect(check.getByText('8 of 8 matched')).toBeVisible();
  const report = await saveReport(check);
  expect(report.pretendHeadset).toBe(true);
  // Off-hook, mute and unmute, and on-hook at the end.
  const heard = report.events.filter(({ source }) => source === 'headset');
  expect(heard.length).toBeGreaterThanOrEqual(4);
  expect(meet.console).toEqual([]);
});

test('says so when a step does not match what it saw', async ({ extension }) => {
  const check = await startCheck(extension);
  const meet = await extension.openMeet();
  const done = check.getByRole('button', { name: "I've done that" });
  await goToSteps(extension, check);
  await done.click();
  await expect(check.getByText('Step 2 of 8')).toBeVisible();
  // The user says that they joined, but did not.
  await done.click();
  await expect(check.getByText("That didn't match", { exact: false })).toBeVisible();
  await meet.click('join');
  await expect.poll(async () => (await extension.status()).state.phase).toBe('in_call');
  await check.getByRole('button', { name: 'Check again' }).click();
  await expect(check.getByText('Step 3 of 8')).toBeVisible();
});

test('a toggle that is off when the check asks for it on does not match', async ({ extension }) => {
  const check = await startCheck(extension);
  await extension.openMeet({ look: { camera: { on: false, trouble: 'none' } } });
  await goToSteps(extension, check);
  await check.getByRole('button', { name: "I've done that" }).click();
  await expect(
    check.getByText('Expected camera on. Mind the Meeting saw camera off.'),
  ).toBeVisible();
});

test('says so when nothing is recorded, and goes on when the user insists', async ({
  extension,
}) => {
  // Open since before the check, and not loaded again.
  const meet = await extension.openMeet();
  const check = await startCheck(extension);
  const done = check.getByRole('button', { name: "I've done that" });
  const warning = check.getByText("Mind the Meeting hasn't seen a Meet page load");
  await expect(warning).toBeHidden();
  await done.click();
  await expect(warning).toBeVisible();
  await done.click();
  await expect(check.getByText('Step 1 of 8')).toBeVisible();
  await done.click();
  await check.getByRole('button', { name: 'End the check here' }).click();
  await check.getByText('What else changed in Meet').click();
  await expect(check.getByText('Before you join: not recorded')).toBeVisible();

  await check.getByRole('button', { name: 'Start again' }).click();
  await check.getByRole('button', { name: 'Start the check' }).click();
  await done.click();
  await expect(warning).toBeVisible();
  await meet.page.reload();
  await goToSteps(extension, check);
});

test('the report tells apart what the readings do not', async ({ extension }) => {
  const broken = { on: true, trouble: 'broken' } as const;
  const markers: Look['without'] = [
    'data-is-muted',
    'data-promo-anchor-id',
    'data-mute-button',
    'jsname',
  ];
  const meet = await extension.openMeet({ look: { screen: 'in-call' } });
  await extension.ask({ type: 'diag-start', pretendHeadset: false });
  const signs = async (look: Partial<Look>, seen: Partial<Reading>) => {
    await meet.change(look);
    await expect.poll(async () => (await extension.status()).state).toMatchObject(seen);
    const result = await extension.ask({ type: 'diag-step', step: 'joined' });
    expect(result.signs).toHaveLength(1);
    return result.signs[0]!;
  };
  const on = { mic: 'on', camera: 'on' } as const;
  const unknown = { mic: 'unknown', camera: 'unknown' } as const;

  const expected = await signs({}, on);
  expect(expected.page).toMatchObject({ window: 'tab', address: '/code' });
  expect(expected.found).toMatchObject({ leaveButton: 1, leaveIcon: 1, chat: 1, person: 1 });
  const mine = expected.toggles.filter(({ someones }) => !someones);
  expect(mine.map(({ device, promo, icon }) => [device, promo, icon])).toEqual([
    ['mic', true, 'on'],
    ['camera', true, 'on'],
  ]);

  const onlyIcons = await signs({ without: markers }, on);
  expect(onlyIcons.found).toMatchObject({ leaveButton: 0, leaveIcon: 1 });
  expect(onlyIcons.toggles.map(({ promo, icon }) => [promo, icon])).toEqual([
    [false, 'on'],
    [false, 'on'],
  ]);

  const refused = await signs({ without: [], mic: broken, camera: broken }, unknown);
  expect(refused.toggles.map(({ label, warning }) => [label, warning])).toEqual([
    ['problem', true],
    ['problem', true],
  ]);

  const works = { on: true, trouble: 'none' } as const;
  const two = await signs({ mic: works, camera: works, duplicates: 'visible' }, unknown);
  expect(two.toggles.map(({ device, muted }) => [device, muted])).toEqual([
    ['mic', 'true'],
    ['camera', 'true'],
    ['mic', 'false'],
    ['camera', 'false'],
  ]);
  const report = await extension.ask({ type: 'diag-report' });
  expect(report?.steps).toMatchObject([{ step: 'joined', signs: [two] }]);
});

test('a check that was forgotten ends by itself', async ({ extension }) => {
  const check = await startCheck(extension, { headset: true });
  await check.close();
  expect(await extension.registeredScripts()).toHaveLength(2);

  await extension.ageCheck(LONGEST_MS + 1000);
  await extension.stopWorker();
  // No Meet tab is open and nobody looks at the check: only the alarm is left to end it.
  await extension.tick();
  await expect.poll(() => extension.registeredScripts()).toEqual([]);
  const meet = await extension.openMeet({ look: { screen: 'in-call' } });
  const { functions } = await meet.surroundings();
  expect(functions.RTCPeerConnection).toBe('function RTCPeerConnection() { [native code] }');
});

for (const file of [FILES.popup, FILES.options])
  test(`its button works in ${file}, also when the window hangs over the edge of the screen`, async ({
    extension,
  }) => {
    for (const over of [0, 300]) {
      const page = await extension.openPage(file);
      await extension.hangOver(page, over);
      const opening = page.context().waitForEvent('page');
      await page.getByRole('button', { name: /guided check/i }).click();
      const check = await opening;
      await expect(check.getByRole('heading', { name: 'Guided check' })).toBeVisible();
      await check.close();
      if (!page.isClosed()) await page.close();
    }
  });

test('a step that is confirmed at once waits until the page is sure', async ({ extension }) => {
  const check = await startCheck(extension);
  const meet = await extension.openMeet({ look: { screen: 'in-call' } });
  const done = check.getByRole('button', { name: "I've done that" });
  await extension.ask({ type: 'diag-step', step: 'background' });
  await check.reload();
  await expect(check.getByText('Step 8 of 8')).toBeVisible();
  await meet.click('leave');
  await done.click();
  await expect(check.getByText('2 of 8 matched')).toBeVisible();
  const { steps } = await extension.ask({ type: 'diag-status' });
  expect(steps.find(({ step }) => step === 'left')?.matched).toBe(true);
});

test('without a check, and after one, Meet gets no hook and no headset', async ({ extension }) => {
  const native = async () => {
    const meet = await extension.openMeet();
    const { functions } = await meet.surroundings();
    for (const source of Object.values(functions)) expect(source).toContain('[native code]');
    expect(await meet.connectHeadset(false)).toBe(false);
  };
  await native();
  const check = await startCheck(extension, { headset: true });
  await check.getByRole('button', { name: 'End the check here' }).click();
  await expect(check.getByRole('button', { name: "I've done that" })).toBeHidden();
  await native();
  expect((await extension.ask({ type: 'diag-status' })).running).toBe(false);
});
