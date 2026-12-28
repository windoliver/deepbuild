import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Chrome, Server, type Tab } from '../172/helpers.ts';
import {
  AC, DOC, INSTALLED_GALLERY, PLANTED, appRun, corpusRun, examplesOf, failsNaming, ladderOf, none, once, present, runFor, runShow, show, stage, stepRateOf,
  useTemp, type AppRun, type CorpusRun, type Example, type JsonObject,
} from './helpers.ts';
import { firstDifference, firstTwelveFailures, isObject } from './judges.ts';

const temp = useTemp();
const LINK_STEP = 300;
const LAST_STEP = 600;
const SEEK_DEADLINE_MS = 60_000;

type StepHashes = Record<string, (string | null)[]>;
interface WebRun { example: Example; app: AppRun; atLink: { step: number; hash: Record<string, string | null> }; web: StepHashes }

const twelve = once((): Example[] => {
  const examples = examplesOf(INSTALLED_GALLERY, {}, 'the installed gallery');
  none(firstTwelveFailures(examples.map((e) => e.name)), 'the installed ladder');
  return examples;
});
const corpus = once((): CorpusRun => { twelve(); return corpusRun({}, {}, 'the installed ladder'); });

function exportWeb(example: Example, track: JsonObject[], planted?: string): string {
  const out = join(temp('bundle'), 'web');
  stage(example);
  const replies = runShow([present(example.document), { call: 'export', doc: DOC, out, video: { codec: 'web' }, track }], planted ? { scenarioPlanted: planted } : {}, `${example.name}'s web export`);
  expect(replies[0]!['outcome'], `the app presents ${example.name}: ${show(replies[0], 1500)}`).toBe('presented');
  expect(replies[1]!['outcome'], `${example.name} exports to the web player${planted ? ` under the planted ${planted}` : ''}: ${show(replies[1], 1500)}`).toBe('exported');
  return out;
}

async function seekTo(tab: Tab, step: number, rate: number, what: string): Promise<Record<string, string | null>> {
  await tab.evaluate(`void (document.querySelector('deep-player').currentTime = ${step / rate})`);
  const until = Date.now() + SEEK_DEADLINE_MS;
  let probe = await tab.probe(what);
  while (probe.step !== step && Date.now() < until) probe = await tab.probe(what);
  expect(probe.step, `${what}: a seek lands on step ${step}`).toBe(step);
  return probe.step_hash;
}

async function playedFromLink(chrome: Chrome, example: Example, track: JsonObject[], planted?: string): Promise<Pick<WebRun, 'atLink' | 'web'>> {
  const rate = stepRateOf(example);
  const out = exportWeb(example, track, planted);
  const server = new Server();
  const origin = await server.start(out);
  try {
    const what = `${example.name} in the web player`;
    const tab = await chrome.open(`${origin}/index.html#t=${LINK_STEP / rate}`);
    try {
      await tab.mustBeReady(`${what}, opened from its link`);
      const opened = await tab.probe(`${what}, opened from its link`);
      await tab.playToEnd(what);
      const web: StepHashes = Object.fromEntries(example.logicItems.map((id) => [id, []]));
      for (let step = 1; step <= example.steps; step++) {
        const hashes = await seekTo(tab, step, rate, what);
        for (const id of example.logicItems) web[id]!.push(hashes[id] ?? null);
      }
      return { atLink: { step: opened.step, hash: opened.step_hash }, web };
    } finally { await tab.close(); }
  } finally { await server.stop(); }
}

const webRuns = once(async (): Promise<WebRun[]> => {
  const examples = twelve();
  const ran = corpus();
  const chrome = await Chrome.open();
  try {
    const runs: WebRun[] = [];
    for (const example of examples) {
      const track = asViewer(runFor(ran, example, 'the installed ladder').bot.track);
      const app = appRun(example, track, { steps: example.steps }, 'the app\'s side of the web comparison');
      runs.push({ example, app, ...(await playedFromLink(chrome, example, track)) });
    }
    return runs;
  } finally { await chrome.close(); }
});

function webFailures(name: string, items: readonly string[], app: StepHashes, web: StepHashes): string[] {
  return items.flatMap((id) => {
    const k = firstDifference(app[id] ?? [], web[id] ?? []);
    return k === null ? [] : [`${name}: the web player's step hash of ${id} first differs from the app's at step ${k + 1} (${String(web[id]?.[k])} against ${String(app[id]?.[k])})`];
  });
}
const asViewer = (track: readonly JsonObject[]): JsonObject[] => track.map((entry) => ({ ...entry, writer: 'you' }));
const webGolden = (web: StepHashes): JsonObject => ({ step_hashes: web });

describe(`${AC[5]} each example plays from a web player link with the app's step hashes`, () => {
  it(`${AC[5]} each example plays from a web player link in headless Chrome with step hashes at steps ${LINK_STEP} and ${LAST_STEP} equal to the app's`, async () => {
    failsNaming(webFailures('logic_01_idea', ['game'], { game: ['a', 'b', 'c'] }, { game: ['a', 'x', 'c'] }), ['logic_01_idea', 'step 2'], 'planted hashes that part at step 2');
    none(webFailures('logic_01_idea', ['game'], { game: ['a', 'b'] }, { game: ['a', 'b'] }), 'planted hashes that agree');
    const runs = await webRuns();
    none(runs.flatMap(({ example, app, atLink, web }) => {
      const failures: string[] = [];
      if (atLink.step !== LINK_STEP) failures.push(`${example.name}: its link to step ${LINK_STEP} opens at step ${atLink.step}`);
      for (const id of example.logicItems) {
        const [mid, last, first] = [app.stepHash[id]![LINK_STEP - 1], app.stepHash[id]![LAST_STEP - 1], app.stepHash[id]![0]];
        if (typeof mid !== 'string' || typeof last !== 'string' || mid === first) failures.push(`${example.name}: the app's own step hashes of ${id} at steps 1 and ${LINK_STEP} (${String(first)}, ${String(mid)}) aren't two different hashes, so equal hashes would show nothing`);
        if (atLink.hash[id] !== mid) failures.push(`${example.name}: opened from its link, the web player's step hash of ${id} at step ${LINK_STEP} is ${String(atLink.hash[id])}, the app's ${String(mid)}`);
        if (web[id]![LINK_STEP - 1] !== mid) failures.push(`${example.name}: after playing, the web player's step hash of ${id} at step ${LINK_STEP} is ${String(web[id]![LINK_STEP - 1])}, the app's ${String(mid)}`);
        if (web[id]![LAST_STEP - 1] !== last) failures.push(`${example.name}: the web player's step hash of ${id} at step ${LAST_STEP} is ${String(web[id]![LAST_STEP - 1])}, the app's ${String(last)}`);
      }
      return failures;
    }), 'each example in the web player against the app');
  });

  it(`${AC[5]} a planted web build that runs two of an example's systems in the other order fails, naming the example and the first step whose hash differs`, async () => {
    const runs = await webRuns();
    const honest = runs.find((r) => r.example.ladder.module === 'logic' && r.example.ladder.number === 1)!;
    const { example, app } = honest;
    none(webFailures(example.name, example.logicItems, app.stepHash, honest.web), `${example.name} in the web player as shipped, at every step`);
    const track = asViewer(runFor(corpus(), example, 'the installed ladder').bot.track);
    const chrome = await Chrome.open();
    let planted: StepHashes;
    try { planted = (await playedFromLink(chrome, example, track, PLANTED.webSystemsSwapped)).web; } finally { await chrome.close(); }
    const located = appRun(example, track, { steps: example.steps, web: webGolden(planted) }, 'logic.determinism against the planted web build\'s run');
    expect(located.check?.['verdict'], `the app's logic.determinism against the planted web build's run fails: ${show(located.check, 600)}`).toBe('FAIL');
    const steps = (Array.isArray(located.check?.['failures']) ? located.check['failures'] : []).filter(isObject).map((f) => f['step']).filter((s): s is number => typeof s === 'number');
    expect(steps.length, 'the app\'s check names the first step that differs').toBeGreaterThan(0);
    const first = Math.min(...steps) + 1;
    expect(first, `the planted build parts from the app by step ${LAST_STEP}`).toBeLessThanOrEqual(LAST_STEP);
    failsNaming(webFailures(example.name, example.logicItems, app.stepHash, planted), [example.name, `step ${first}`], 'the web build that runs two systems in the other order');
  });
});

describe('Scope: logic.determinism\'s web mode, once the web player has run each example', () => {
  it('Scope: logic.determinism passes web: with each example\'s web run given, its run and its row list web as passed, and a web run that parts from the app fails it, naming the example and the step', async () => {
    const runs = await webRuns();
    const given = Object.fromEntries(runs.map((r) => [r.example.name, webGolden(r.web)]));
    const ran = corpusRun({}, { web: given }, 'the installed ladder, with each example\'s web run');
    const rows = ladderOf({ corpusRuns: ran.runs.map((r) => r.raw) }, 'the listing after that run');
    none(runs.flatMap(({ example }) => {
      const run = runFor(ran, example, 'the installed ladder, with each example\'s web run');
      const row = rows.find((r) => r.name === example.name);
      return [
        ...(run.web.verdict === 'PASS' ? [] : [`${example.name}: with its web run given, its run's web mode reads ${show(run.web.verdict ?? null)}: ${run.failures.join(' | ')}`]),
        ...(row?.web.verdict === 'PASS' ? [] : [`${example.name}: its row lists web as ${show(row?.web.verdict ?? null)}`]),
      ];
    }), 'each example\'s web mode');
    const victim = runs[0]!;
    const item = victim.example.logicItems[0]!;
    const parted: StepHashes = { ...victim.web, [item]: victim.web[item]!.map((hash, k) => (k >= 41 ? '0'.repeat(16) : hash)) };
    const off = corpusRun({}, { web: { ...given, [victim.example.name]: webGolden(parted) } }, 'the installed ladder, one web run parting at step 42');
    const run = runFor(off, victim.example, 'the installed ladder, one web run parting at step 42');
    expect(run.web.verdict, `a web run that parts from the app fails ${victim.example.name}'s web mode`).toBe('FAIL');
    failsNaming(run.failures, ['web', victim.example.name], 'the run with a web run that parts from the app');
  });
});
