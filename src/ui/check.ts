import { summarize } from '../diagnostics/summary';
import {
  HEADSET_NAME,
  type DiagReport,
  type DiagStatus,
  type StepResult,
} from '../shared/contract';
import {
  describeMismatch,
  latestResults,
  nextStep,
  stageOf,
  STEPS,
  summary,
  type Stage,
  type StepText,
} from './check-steps';
import { ask, element, NOT_ANSWERING } from './page';
import { isoDay } from './wording';

const STAGES: readonly Stage[] = ['intro', 'prepare', 'steps', 'finished'];

/** The background keeps the record. This is its last answer. */
let status: DiagStatus;
let shown: Stage | null = null;
/** The user opened the meeting. Asked again after reopening the window, which does no harm. */
let prepared = false;
/** The user was told that no Meet page has loaded yet. */
let warned = false;
/** The step that just did not match, until the user tries it again or goes on. */
let unmatched: StepResult | null = null;

// ---- Showing ------------------------------------------------------------------------------------------------------

function render(): void {
  const recorded = stageOf(status);
  const stage = recorded === 'prepare' && prepared ? 'steps' : recorded;
  for (const name of STAGES) element(name).hidden = name !== stage;
  element('results').hidden = stage !== 'steps' && stage !== 'finished';
  element('stop').hidden = stage !== 'steps' && stage !== 'prepare';
  element('broken').hidden = true;

  element('headset-reminder').hidden = !status.pretendHeadset;
  element('not-loaded').hidden = !warned || status.hooked;
  if (stage === 'steps') renderStep();
  if (stage === 'finished') {
    renderConclusion();
    void renderSigns();
  }
  renderResults(stage === 'steps' ? currentStep() : null);

  // Moves keyboard and screen reader users along, but not when the window has only just opened.
  if (shown && shown !== stage) document.querySelector<HTMLElement>(`#${stage} h1`)?.focus();
  shown = stage;
}

function currentStep(): StepText | null {
  return STEPS.find(({ step }) => step === unmatched?.step) ?? nextStep(status.steps);
}

function renderStep(): void {
  const current = currentStep();
  if (!current) return;
  element('step-count').textContent = `Step ${STEPS.indexOf(current) + 1} of ${STEPS.length}`;
  element('instruction').textContent = current.instruction;
  element('done').textContent = unmatched ? 'Check again' : "I've done that";
  element('continue').hidden = !unmatched;
  element('step-result').textContent = unmatched
    ? `That didn't match. ${describeMismatch(unmatched)}`
    : previousResult(current);
}

function previousResult(current: StepText): string {
  const previous = STEPS[STEPS.indexOf(current) - 1];
  const result = previous && latestResults(status.steps).get(previous.step);
  return result?.matched ? `${previous!.name}: matched.` : '';
}

function renderConclusion(): void {
  const results = latestResults(status.steps);
  const wrong = [...results.values()].filter((result) => !result.matched).length;
  const skipped = STEPS.length - results.size;
  element('summary').textContent = summary(status.steps);
  element('conclusion').textContent = [
    wrong === 0 && skipped === 0 && 'OnAir noticed every step.',
    wrong > 0 && 'Some steps did not match. The report helps to find out why.',
    skipped > 0 && 'The check ended before every step was done.',
  ]
    .filter(Boolean)
    .join(' ');
}

/** For the curious, and for what a later version could use. The check is complete without it. */
async function renderSigns(): Promise<void> {
  const report = await ask({ type: 'diag-report' }).catch(() => null);
  const nameOf = (id: string) => STEPS.find(({ step }) => step === id)?.name ?? id;
  element('signs').replaceChildren(
    ...(report ? summarize(report, nameOf) : []).map((line) => {
      const item = document.createElement('li');
      item.textContent = line;
      return item;
    }),
  );
}

type Mark = 'current' | 'matched' | 'unmatched' | 'open';

function renderResults(current: StepText | null): void {
  const results = latestResults(status.steps);
  element('results').replaceChildren(
    ...STEPS.map((text) => {
      if (text === current) return resultItem(text.name, 'current', 'Now');
      const result = results.get(text.step);
      if (!result) return resultItem(text.name, 'open', current ? '' : 'Not checked');
      if (result.matched) return resultItem(text.name, 'matched', 'Matched');
      return resultItem(text.name, 'unmatched', "Didn't match", describeMismatch(result));
    }),
  );
}

function resultItem(name: string, mark: Mark, words: string, detail = ''): HTMLElement {
  const template = document.querySelector<HTMLTemplateElement>('#result')!;
  const item = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
  item.dataset.mark = mark;
  if (mark === 'current') item.setAttribute('aria-current', 'step');
  item.querySelector('.result-name')!.textContent = name;
  item.querySelector('.result-text')!.textContent = words;
  item.querySelector('.result-detail')!.textContent = detail;
  return item;
}

// ---- Doing --------------------------------------------------------------------------------------------------------

let busy = false;

const NOT_STARTED =
  "The check couldn't start. Reload OnAir on your browser's extensions page, then try again.";

/** Runs one action at a time, and says so when it fails. A step can take a few seconds to be sure. */
async function act(action: () => Promise<void>, button?: HTMLElement): Promise<void> {
  if (busy) return;
  busy = true;
  button?.setAttribute('aria-busy', 'true');
  try {
    await action();
    render();
  } catch {
    element('broken').textContent = action === start ? NOT_STARTED : NOT_ANSWERING;
    element('broken').hidden = false;
  } finally {
    busy = false;
    button?.removeAttribute('aria-busy');
  }
}

async function start(): Promise<void> {
  const pretendHeadset = element<HTMLInputElement>('headset').checked;
  status = await ask({ type: 'diag-start', pretendHeadset });
  prepared = false;
  warned = false;
  unmatched = null;
}

/** Warns when nothing is being recorded. Only once: the steps are worth doing even if the hook fails on the real Meet. */
async function prepare(): Promise<void> {
  status = await ask({ type: 'diag-status' });
  prepared = status.hooked || warned;
  warned = true;
}

async function checkStep(): Promise<void> {
  const current = currentStep();
  if (!current) return stop();
  const result = await ask({ type: 'diag-step', step: current.step });
  status = await ask({ type: 'diag-status' });
  unmatched = result.matched ? null : result;
  if (!unmatched) await stopWhenComplete();
}

async function goOn(): Promise<void> {
  unmatched = null;
  await stopWhenComplete();
  element('done').focus();
}

async function stopWhenComplete(): Promise<void> {
  if (status.running && !nextStep(status.steps)) await stop();
}

async function stop(): Promise<void> {
  unmatched = null;
  status = await ask({ type: 'diag-stop' });
}

async function restart(): Promise<void> {
  status = await ask({ type: 'diag-clear' });
}

async function save(): Promise<void> {
  const report = await ask({ type: 'diag-report' });
  if (report) download(report);
}

function download(report: DiagReport): void {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = `onair-check-${isoDay(new Date(report.startedAt))}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const actions: Record<string, () => Promise<void>> = {
  start,
  prepared: prepare,
  done: checkStep,
  continue: goOn,
  stop,
  restart,
  save,
};
for (const [id, action] of Object.entries(actions)) {
  element(id).addEventListener('click', () => act(action, element(id)));
}
for (const name of document.querySelectorAll('.headset-name')) name.textContent = HEADSET_NAME;

void act(async () => {
  status = await ask({ type: 'diag-status' });
  await stopWhenComplete();
});
