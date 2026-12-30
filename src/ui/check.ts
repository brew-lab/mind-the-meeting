import { summarize } from '../diagnostics/summary';
import {
  HEADSET_NAME,
  type DiagReport,
  type DiagStatus,
  type StepResult,
} from '../shared/contract';
import { sentences, t, type Plain } from '../shared/words';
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
import { ask, draw, element, fillPage, say, write } from './page';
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
  element('more').hidden = stage !== 'finished';
  element('stop').hidden = stage !== 'steps' && stage !== 'prepare';
  say('broken', '');

  element('headset-reminder').hidden = !status.pretendHeadset;
  // One of the two, because the warning says it again.
  element('not-loaded').hidden = !warned || status.hooked;
  element('only-new').hidden = !element('not-loaded').hidden;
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
  element('done').textContent = t(unmatched ? 'check_again' : 'check_done');
  element('continue').hidden = !unmatched;
  if (unmatched)
    return say(
      'step-result',
      sentences(t('check_step_wrong'), describeMismatch(unmatched)),
      'note',
    );
  say('step-result', '');
  // Read out as a whole, because the focus stays on the button. Everybody else sees the result in the list.
  element('step-before').textContent = previousResult(current);
  element('step-count').textContent = t('check_step', STEPS.indexOf(current) + 1, STEPS.length);
  element('instruction').textContent = t(current.instruction);
}

function previousResult(current: StepText): string {
  const previous = STEPS[STEPS.indexOf(current) - 1];
  const result = previous && latestResults(status.steps).get(previous.step);
  return result?.matched ? t('check_step_matched', t(previous!.name)) : '';
}

function renderConclusion(): void {
  const results = latestResults(status.steps);
  const wrong = [...results.values()].filter((result) => !result.matched).length;
  const skipped = STEPS.length - results.size;
  element('summary').textContent = summary(status.steps);
  element('conclusion').textContent = sentences(
    wrong === 0 && skipped === 0 && t('check_all_matched'),
    wrong > 0 && t('check_some_wrong'),
    skipped > 0 && t('check_some_skipped'),
  );
}

/** For the curious, and for what a later version could use. The check is complete without it. */
async function renderSigns(): Promise<void> {
  const report = await ask({ type: 'diag-report' }).catch(() => null);
  const nameOf = (id: string) => {
    const step = STEPS.find((each) => each.step === id);
    return step ? t(step.name) : id;
  };
  element('signs').replaceChildren(
    ...(report ? summarize(report, nameOf) : []).map((line) => {
      const item = document.createElement('li');
      item.textContent = line;
      return item;
    }),
  );
}

const MARKS = {
  current: 'radio_button_checked',
  matched: 'check_circle',
  unmatched: 'error',
  open: 'radio_button_unchecked',
};
type Mark = keyof typeof MARKS;

function renderResults(current: StepText | null): void {
  const results = latestResults(status.steps);
  element('results').replaceChildren(
    ...STEPS.map((step) => {
      const name = t(step.name);
      if (step === current) return resultItem(name, 'current', t('check_result_now'));
      const result = results.get(step.step);
      if (!result) return resultItem(name, 'open', current ? '' : t('check_result_open'));
      if (result.matched) return resultItem(name, 'matched', t('check_result_matched'));
      return resultItem(name, 'unmatched', t('check_result_wrong'), describeMismatch(result));
    }),
  );
}

function resultItem(name: string, mark: Mark, words: string, detail = ''): HTMLElement {
  const template = document.querySelector<HTMLTemplateElement>('#result')!;
  const item = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
  item.dataset.mark = mark;
  draw(item, MARKS[mark]);
  if (mark === 'current') item.setAttribute('aria-current', 'step');
  item.querySelector('.result-name')!.textContent = name;
  item.querySelector('.result-text')!.textContent = words;
  item.querySelector('.result-detail')!.textContent = detail;
  return item;
}

// ---- Doing --------------------------------------------------------------------------------------------------------

let busy = false;

/** Does something, or says what is in the way. */
type Action = () => Promise<Plain | void>;

/** Runs one action at a time, and says so when it fails. A step can take a few seconds to be sure. */
async function act(action: Action, button?: HTMLElement): Promise<void> {
  if (busy) return;
  busy = true;
  button?.setAttribute('aria-busy', 'true');
  try {
    const obstacle = await action();
    render();
    if (obstacle) complain(obstacle);
  } catch {
    complain(action === start ? 'check_not_started' : 'not_answering');
  } finally {
    busy = false;
    button?.removeAttribute('aria-busy');
  }
}

/** Below the button that was pressed, so that it stays where it is. */
function complain(about: Plain): void {
  if (shown) element(shown).querySelector('.buttons')!.after(element('broken'));
  say('broken', t(about), 'note');
}

async function start(): Promise<Plain | void> {
  // This window can have been open since before the user disconnected, and then nothing may look at Meet.
  const { configured, trying } = await ask({ type: 'get-status' });
  if (!configured && !trying) return 'check_not_reading';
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
  link.download = `meeting-check-${isoDay(new Date(report.startedAt))}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const actions: Record<string, Action> = {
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

fillPage();
write(element('headset-about'), t('check_headset_about', HEADSET_NAME));
write(element('headset-reminder'), t('check_open_meet_headset', HEADSET_NAME));
void act(async () => {
  status = await ask({ type: 'diag-status' });
  await stopWhenComplete();
});
