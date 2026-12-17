import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Chrome, Server, type Tab } from '../172/helpers.ts';
import { DOC, WEB_ASK, appRun, failsNaming, modeFailures, none, present, runFor, runShow, show, stage, stepRateOf, type Example, type JsonObject } from '../945/helpers.ts';
import { asViewer, cellsCorpus, cellsExamples, cellsRows, temp, world } from './helpers.ts';
import { LEAST, MODULE, notFailedFailures } from './judges.ts';

const LINK_STEP = 300;
const LAST_STEP = 600;
const SEEK_DEADLINE_MS = 60_000; // deadline: a seek that never lands fails instead of hanging

function exportWeb(example: Example, track: JsonObject[]): string {
  const out = join(temp('bundle'), 'web');
  stage(example);
  const replies = runShow([present(example.document), { call: 'export', doc: DOC, out, video: { codec: 'web' }, track }], world(), `${example.name}'s web export`);
  expect(replies[0]!['outcome'], `the app presents ${example.name}: ${show(replies[0], 1500)}`).toBe('presented');
  expect(replies[1]!['outcome'], `${example.name} exports to the web player: ${show(replies[1], 1500)}`).toBe('exported');
  return out;
}

async function hashesAfterSeek(tab: Tab, step: number, rate: number, what: string): Promise<Record<string, string | null>> {
  await tab.evaluate(`void (document.querySelector('deep-player').currentTime = ${step / rate})`);
  const until = Date.now() + SEEK_DEADLINE_MS; // deadline: a seek that never lands fails instead of hanging
  let probe = await tab.probe(what);
  while (probe.step !== step && Date.now() < until) probe = await tab.probe(what); // deadline: bounded by SEEK_DEADLINE_MS
  expect(probe.step, `${what}: a seek lands on step ${step}`).toBe(step);
  return probe.step_hash;
}

async function webFailuresOf(chrome: Chrome, example: Example): Promise<string[]> {
  const track = asViewer(runFor(cellsCorpus(), example, `the ${MODULE} examples`).bot.track);
  const app = appRun(example, track, { steps: LAST_STEP, world: world() }, `the app's side of ${example.name}'s web comparison`);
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
      await tab.playToEnd(what);
      const atLast = await hashesAfterSeek(tab, LAST_STEP, rate, what);
      for (const id of example.logicItems) {
        const [mid, last] = [app.stepHash[id]![LINK_STEP - 1], app.stepHash[id]![LAST_STEP - 1]];
        if (typeof mid !== 'string' || typeof last !== 'string') failures.push(`${example.name}: the app gives no step hash of ${id} at step ${LINK_STEP} or ${LAST_STEP} (${String(mid)}, ${String(last)})`);
        if (opened.step_hash[id] !== mid) failures.push(`${example.name}: opened from its link, the web player's step hash of ${id} at step ${LINK_STEP} is ${String(opened.step_hash[id])}, the app's ${String(mid)}`);
        if (atLast[id] !== last) failures.push(`${example.name}: the web player's step hash of ${id} at step ${LAST_STEP} is ${String(atLast[id])}, the app's ${String(last)}`);
      }
    } finally { await tab.close(); }
  } finally { await server.stop(); }
  return failures;
}

describe(`AC2 #1979.e01a1221 the ${MODULE} examples play in the web player with the app's step hashes`, () => {
  it(`AC2 #1979.e01a1221 each ${MODULE} example plays from a web player link in headless Chrome with step hashes at steps ${LINK_STEP} and ${LAST_STEP} equal to the app's`, async () => {
    const examples = cellsExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const chrome = await Chrome.open();
    const failures: string[] = [];
    try {
      for (const example of examples) failures.push(...(await webFailuresOf(chrome, example)));
    } finally { await chrome.close(); }
    none(failures, `each ${MODULE} example in the web player against the app`);
  });

  it(`AC2 #1979.e01a1221 each ${MODULE} example's web mode, in its row and its corpus run, is PASS or BLOCKED with one ask naming ${WEB_ASK}, never FAIL`, () => {
    failsNaming(modeFailures('cells_01_idea', 'its row', { verdict: 'BLOCKED', ask: 'run the web player' }, 'web'), ['cells_01_idea', WEB_ASK], 'a planted BLOCKED mode whose ask names no issue');
    failsNaming(modeFailures('cells_01_idea', 'its row', { verdict: 'SKIPPED', ask: undefined }, 'web'), ['cells_01_idea', 'web'], 'a planted mode it doesn\'t have');
    failsNaming(notFailedFailures('cells_01_idea', 'web', 'FAIL'), ['cells_01_idea', 'web'], 'a planted run whose web mode failed');
    const examples = cellsExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const rows = cellsRows();
    const corpus = cellsCorpus();
    none([
      ...rows.flatMap((row) => [...modeFailures(row.name, 'its row', row.web, 'web'), ...notFailedFailures(row.name, 'web', row.web.verdict)]),
      ...examples.flatMap((example) => { const run = runFor(corpus, example, `the ${MODULE} examples`); return [...modeFailures(run.name, 'its run', run.web, 'web'), ...notFailedFailures(run.name, 'web', run.web.verdict)]; }),
    ], `each ${MODULE} example's web mode`);
  });
});
