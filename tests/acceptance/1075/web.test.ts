import { describe, expect, it } from 'vitest';
import { Chrome, Server, type Tab } from '../172/helpers.ts';
import { WEB_ASK, appRun, failsNaming, modeFailures, none, runFor, stepRateOf, type Example } from '../945/helpers.ts';
import { asViewer, exportWeb, physicsCorpus, physicsExamples, physicsRows, world, worldBakes } from './helpers.ts';
import { LEAST, MODULE, notFailedFailures, worldStepFailures, type WorldSteps } from './judges.ts';

const LINK_STEP = 300;
const LAST_STEP = 600;
const SEEK_DEADLINE_MS = 60_000;
const PLAY_MARGIN_MS = 180_000;

async function hashesAfterSeek(tab: Tab, step: number, rate: number, what: string): Promise<Record<string, string | null>> {
  await tab.evaluate(`void (document.querySelector('deep-player').currentTime = ${step / rate})`);
  const until = Date.now() + SEEK_DEADLINE_MS;
  let probe = await tab.probe(what);
  while (probe.step !== step && Date.now() < until) probe = await tab.probe(what);
  expect(probe.step, `${what}: a seek lands on step ${step}`).toBe(step);
  return probe.step_hash;
}

async function webFailuresOf(chrome: Chrome, example: Example): Promise<string[]> {
  const track = asViewer(runFor(physicsCorpus(), example, `the ${MODULE} examples`).bot.track);
  const app = appRun(example, track, { steps: LAST_STEP, world: world() }, `the app's side of ${example.name}'s web comparison`);
  const bakes = worldBakes(example, track);
  const rate = stepRateOf(example);
  const server = new Server();
  const origin = await server.start(exportWeb(example, track));
  const failures: string[] = [];
  try {
    const what = `${example.name} in the web player`;
    const tab = await chrome.open(`${origin}/index.html#t=${LINK_STEP / rate}`);
    try {
      await tab.mustBeReady(`${what}, opened from its link`);
      const opened = await tab.probe(`${what}, opened from its link`);
      if (opened.step !== LINK_STEP) failures.push(`${example.name}: its link to step ${LINK_STEP} opens at step ${opened.step}`);
      await tab.playToEnd(what, (example.steps / rate) * 1000 + PLAY_MARGIN_MS);
      const atLast = await hashesAfterSeek(tab, LAST_STEP, rate, what);
      for (const id of example.logicItems) {
        const [mid, last] = [app.stepHash[id]![LINK_STEP - 1], app.stepHash[id]![LAST_STEP - 1]];
        if (typeof mid !== 'string' || typeof last !== 'string') failures.push(`${example.name}: the app gives no step hash of ${id} at step ${LINK_STEP} or ${LAST_STEP} (${String(mid)}, ${String(last)})`);
        if (opened.step_hash[id] !== mid) failures.push(`${example.name}: opened from its link, the web player's step hash of ${id} at step ${LINK_STEP} is ${String(opened.step_hash[id])}, the app's ${String(mid)}`);
        if (atLast[id] !== last) failures.push(`${example.name}: the web player's step hash of ${id} at step ${LAST_STEP} is ${String(atLast[id])}, the app's ${String(last)}`);
      }
      failures.push(...worldStepFailures(example.name, bakes, rate, LINK_STEP, opened.step_hash), ...worldStepFailures(example.name, bakes, rate, LAST_STEP, atLast));
    } finally { await tab.close(); }
  } finally { await server.stop(); }
  return failures;
}

describe(`AC3 #1075.e01a1221 the ${MODULE} examples play in the web player with the app's step hashes`, () => {
  it(`AC3 #1075.e01a1221 each ${MODULE} example plays from a web player link in headless Chrome with step hashes at steps ${LINK_STEP} and ${LAST_STEP} equal to the app's, its worlds' and its logic items'`, async () => {
    const bake: WorldSteps = { id: 'pit', rate: 120, stepHashes: Array.from({ length: 1201 }, (_, k) => `h${k}`) };
    failsNaming(worldStepFailures('physics_01_idea', [bake], 60, LINK_STEP, { pit: 'h300' }), ['physics_01_idea', 'world pit', `step ${LINK_STEP}`], 'a planted player whose world hash is the app\'s at another step');
    failsNaming(worldStepFailures('physics_01_idea', [bake], 60, LAST_STEP, {}), ['physics_01_idea', 'world pit'], 'a planted player that gives no world hash');
    none(worldStepFailures('physics_01_idea', [bake], 60, LAST_STEP, { pit: 'h1200' }), 'a planted player whose world hash is the app\'s at the same time');
    const examples = physicsExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const chrome = await Chrome.open();
    const failures: string[] = [];
    try {
      for (const example of examples) failures.push(...(await webFailuresOf(chrome, example)));
    } finally { await chrome.close(); }
    none(failures, `each ${MODULE} example in the web player against the app`);
  });

  it(`AC3 #1075.e01a1221 each ${MODULE} example's web mode, in its row and its corpus run, is PASS or BLOCKED with one ask naming ${WEB_ASK}, never FAIL`, () => {
    failsNaming(modeFailures('physics_01_idea', 'its row', { verdict: 'BLOCKED', ask: 'run the web player' }, 'web'), ['physics_01_idea', WEB_ASK], 'a planted BLOCKED mode whose ask names no issue');
    failsNaming(modeFailures('physics_01_idea', 'its row', { verdict: 'SKIPPED', ask: undefined }, 'web'), ['physics_01_idea', 'web'], 'a planted mode it doesn\'t have');
    failsNaming(notFailedFailures('physics_01_idea', 'web', 'FAIL'), ['physics_01_idea', 'web'], 'a planted run whose web mode failed');
    const examples = physicsExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const rows = physicsRows();
    const corpus = physicsCorpus();
    none([
      ...rows.flatMap((row) => [...modeFailures(row.name, 'its row', row.web, 'web'), ...notFailedFailures(row.name, 'web', row.web.verdict)]),
      ...examples.flatMap((example) => { const run = runFor(corpus, example, `the ${MODULE} examples`); return [...modeFailures(run.name, 'its run', run.web, 'web'), ...notFailedFailures(run.name, 'web', run.web.verdict)]; }),
    ], `each ${MODULE} example's web mode`);
  });
});
