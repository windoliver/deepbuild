import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Chrome, Server, type Tab } from '../172/helpers.ts';
import {
  DOC, INSTALLED_GALLERY, appRun, corpusRun, examplesOf, ladderOf, modeFailures, none, once, present, runFor, runShow, show, stage, stepRateOf,
  useTemp, type Example, type JsonObject,
} from '../945/helpers.ts';
import { isObject } from '../945/judges.ts';

const CRITERION = '#1072.85bb15f7';
const MODULE = 'input';
const LEAST_EXAMPLES = 4;
const LINK_STEP = 300;
const LAST_STEP = 600;
const SEEK_DEADLINE_MS = 60_000;

const temp = useTemp();

const hasDeviceControl = (example: Example): boolean =>
  isObject(example.document['controls']) && Object.values(example.document['controls']).some((control) => isObject(control) && control['kind'] === 'device');

const inputExamples = once((): Example[] => {
  const examples = examplesOf(INSTALLED_GALLERY, {}, 'the installed gallery').filter((e) => e.ladder.module === MODULE);
  expect(examples.length, `the installed ladder holds at least ${LEAST_EXAMPLES} ${MODULE}_NN_<idea> examples (it holds ${examples.map((e) => e.name).join(', ') || 'none'})`).toBeGreaterThanOrEqual(LEAST_EXAMPLES);
  return examples;
});

function exportWeb(example: Example, track: JsonObject[]): string {
  const out = join(temp('bundle'), 'web');
  stage(example);
  const replies = runShow([present(example.document), { call: 'export', doc: DOC, out, video: { codec: 'web' }, track }], {}, `${example.name}'s web export`);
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

const ladderRun = once(() => corpusRun({}, {}, 'the installed ladder'));

async function webFailuresOf(chrome: Chrome, example: Example): Promise<string[]> {
  const track = runFor(ladderRun(), example, 'the installed ladder').bot.track.map((entry) => ({ ...entry, writer: 'you' }));
  const app = appRun(example, track, { steps: LAST_STEP }, `the app's side of ${example.name}'s web comparison`);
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

describe(`${CRITERION} the input examples play in the web player with the app's step hashes`, () => {
  it(`${CRITERION} each input example without a device control plays from a web player link in headless Chrome with step hashes at steps ${LINK_STEP} and ${LAST_STEP} equal to the app's`, async () => {
    const playable = inputExamples().filter((e) => !hasDeviceControl(e));
    expect(playable.length, `at least one ${MODULE} example has no device control, so the web player can play it`).toBeGreaterThan(0);
    const chrome = await Chrome.open();
    const failures: string[] = [];
    try {
      for (const example of playable) failures.push(...(await webFailuresOf(chrome, example)));
    } finally { await chrome.close(); }
    none(failures, `each ${MODULE} example without a device control in the web player against the app`);
  });

  it(`${CRITERION} each input example's row lists its web mode as PASS, FAIL or BLOCKED with one ask naming #172, never a mode it doesn't have`, () => {
    const names = new Set(inputExamples().map((e) => e.name));
    const rows = ladderOf({}, 'the installed ladder\'s listing').filter((row) => names.has(row.name));
    expect(rows.map((r) => r.name).sort(), `the listing has a row for each ${MODULE} example`).toEqual([...names].sort());
    none(rows.flatMap((row) => modeFailures(row.name, 'its row', row.web, 'web')), `each ${MODULE} example's web mode`);
  });
});
