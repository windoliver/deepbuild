import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Chrome, Server, type Tab } from '../172/helpers.ts';
import { DOC, appRun, failsNaming, none, present, runFor, runShow, show, stage, stepRateOf, type Example, type JsonObject } from '../945/helpers.ts';
import { asViewer, effectsCorpus, effectsExamples, temp, world } from './helpers.ts';
import { LEAST, MODULE, webHashFailures, type WebRead } from './judges.ts';

const LINK_STEP = 300;
const LAST_STEP = 600;
const SEEK_DEADLINE_MS = 60_000;

function exportWeb(example: Example, track: JsonObject[]): string {
  const out = join(temp('bundle'), 'web');
  stage(example);
  const replies = runShow([present(example.document), { call: 'export', doc: DOC, out, video: { codec: 'web' }, track }], world(), `${example.name}'s web export`);
  expect(replies[0]!['outcome'], `the app presents ${example.name}: ${show(replies[0], 1500)}`).toBe('presented');
  expect(replies[1]!['outcome'], `${example.name} exports to the web player: ${show(replies[1], 1500)}`).toBe('exported');
  return out;
}

async function readAfterSeek(tab: Tab, step: number, rate: number, what: string): Promise<WebRead> {
  await tab.evaluate(`void (document.querySelector('deep-player').currentTime = ${step / rate})`);
  const until = Date.now() + SEEK_DEADLINE_MS; // deadline: a seek that never lands fails instead of hanging
  let probe = await tab.probe(what);
  while (probe.step !== step && Date.now() < until) probe = await tab.probe(what); // deadline: bounded by SEEK_DEADLINE_MS
  return { step: probe.step, stepHash: probe.step_hash };
}

async function webFailuresOf(chrome: Chrome, example: Example): Promise<string[]> {
  const track = asViewer(runFor(effectsCorpus(), example, `the ${MODULE} examples`).bot.track);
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
      failures.push(...webHashFailures(example.name, example.logicItems, app.stepHash, LINK_STEP, { step: opened.step, stepHash: opened.step_hash }, 'opened from its link'));
      await tab.playToEnd(what);
      failures.push(...webHashFailures(example.name, example.logicItems, app.stepHash, LAST_STEP, await readAfterSeek(tab, LAST_STEP, rate, what), 'played to its end and sought'));
    } finally { await tab.close(); }
  } finally { await server.stop(); }
  return failures;
}

describe(`AC2 #1071.e01a1221 the ${MODULE} examples play in the web player with the app's step hashes`, () => {
  it(`AC2 #1071.e01a1221 each ${MODULE} example plays from a web player link in headless Chrome with step hashes at steps ${LINK_STEP} and ${LAST_STEP} equal to the app's`, async () => {
    const app = { game: Array.from({ length: LAST_STEP }, (_, k) => `h${k + 1}`) };
    failsNaming(webHashFailures('effects_01_idea', ['game'], app, LINK_STEP, { step: LINK_STEP, stepHash: { game: 'zz' } }, 'opened from its link'), ['effects_01_idea', `step ${LINK_STEP}`, 'game'], 'a planted web player whose step hash differs from the app\'s');
    failsNaming(webHashFailures('effects_01_idea', ['game'], app, LINK_STEP, { step: 0, stepHash: { game: 'h1' } }, 'opened from its link'), ['effects_01_idea', `not step ${LINK_STEP}`], 'a planted link that opens at the start');
    failsNaming(webHashFailures('effects_01_idea', [], app, LAST_STEP, { step: LAST_STEP, stepHash: {} }, 'played to its end and sought'), ['effects_01_idea', 'no logic item'], 'a planted example with nothing to compare');
    none(webHashFailures('effects_01_idea', ['game'], app, LAST_STEP, { step: LAST_STEP, stepHash: { game: `h${LAST_STEP}` } }, 'played to its end and sought'), 'a planted web player that agrees with the app');

    const examples = effectsExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const chrome = await Chrome.open();
    const failures: string[] = [];
    try {
      for (const example of examples) failures.push(...(await webFailuresOf(chrome, example)));
    } finally { await chrome.close(); }
    none(failures, `each ${MODULE} example in the web player against the app`);
  });
});
