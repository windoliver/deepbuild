import { describe, expect, it } from 'vitest';
import { Chrome, Server, type Tab } from '../172/helpers.ts';
import { appRun, failsNaming, none, runFor, stepRateOf, type Example } from '../945/helpers.ts';
import { webHashFailures, type WebRead } from '../1077/judges.ts';
import { asViewer, exportWeb, skinCorpus, skinExamples, world } from './helpers.ts';
import { LEAST, MODULE } from './judges.ts';

const LINK_STEP = 300;
const LAST_STEP = 600;
const SEEK_DEADLINE_MS = 60_000;
const PLAY_MARGIN_MS = 180_000;

async function readAfterSeek(tab: Tab, step: number, rate: number, what: string): Promise<WebRead> {
  await tab.evaluate(`void (document.querySelector('deep-player').currentTime = ${step / rate})`);
  const until = Date.now() + SEEK_DEADLINE_MS;
  let probe = await tab.probe(what);
  while (probe.step !== step && Date.now() < until) probe = await tab.probe(what);
  return { step: probe.step, stepHash: probe.step_hash };
}

async function webFailuresOf(chrome: Chrome, example: Example): Promise<string[]> {
  const track = asViewer(runFor(skinCorpus(), example, `the ${MODULE} examples`).bot.track);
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
      await tab.playToEnd(what, (example.steps / rate) * 1000 + PLAY_MARGIN_MS);
      failures.push(...webHashFailures(example.name, example.logicItems, app.stepHash, LAST_STEP, await readAfterSeek(tab, LAST_STEP, rate, what), 'played to its end and sought'));
    } finally { await tab.close(); }
  } finally { await server.stop(); }
  return failures;
}

describe(`AC2 #1078.e01a1221 the ${MODULE} examples play in the web player with the app's step hashes`, () => {
  it(`AC2 #1078.e01a1221 each ${MODULE} example plays from a web player link in headless Chrome with step hashes at steps ${LINK_STEP} and ${LAST_STEP} equal to the app's`, async () => {
    const app = { game: Array.from({ length: LAST_STEP }, (_, k) => `h${k + 1}`) };
    failsNaming(webHashFailures('skin_01_idea', ['game'], app, LINK_STEP, { step: LINK_STEP, stepHash: { game: 'zz' } }, 'opened from its link'), ['skin_01_idea', `step ${LINK_STEP}`, 'game'], 'a planted web player whose step hash differs from the app\'s');
    failsNaming(webHashFailures('skin_01_idea', ['game'], app, LINK_STEP, { step: 0, stepHash: { game: 'h1' } }, 'opened from its link'), ['skin_01_idea', `not step ${LINK_STEP}`], 'a planted link that opens at the start');
    failsNaming(webHashFailures('skin_01_idea', [], app, LAST_STEP, { step: LAST_STEP, stepHash: {} }, 'played to its end and sought'), ['skin_01_idea', 'no logic item'], 'a planted example with nothing to compare');
    none(webHashFailures('skin_01_idea', ['game'], app, LAST_STEP, { step: LAST_STEP, stepHash: { game: `h${LAST_STEP}` } }, 'played to its end and sought'), 'a planted web player that agrees with the app');

    const examples = skinExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const chrome = await Chrome.open();
    const failures: string[] = [];
    try {
      for (const example of examples) failures.push(...(await webFailuresOf(chrome, example)));
    } finally { await chrome.close(); }
    none(failures, `each ${MODULE} example in the web player against the app`);
  });
});
