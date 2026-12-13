import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Chrome, Server, type Tab } from '../172/helpers.ts';
import { DOC, appRun, none, present, runFor, runShow, show, stage, stepRateOf, type Example, type JsonObject } from '../945/helpers.ts';
import { AC, inputCorpus, inputExamples, temp, world } from './helpers.ts';
import { LEAST, MODULE } from './judges.ts';

const LINK_STEP = 300;
const LAST_STEP = 600;
const SEEK_DEADLINE_MS = 60_000;

type Hashes = Record<string, string | null>;
interface Played { atLink: { step: number; hash: Hashes }; at: Record<number, Hashes> }

const asViewer = (track: readonly JsonObject[]): JsonObject[] => track.map((entry) => ({ ...entry, writer: 'you' }));

function exportWeb(example: Example, track: JsonObject[]): string {
  const out = join(temp('bundle'), 'web');
  stage(example, world());
  const replies = runShow([present(example.document), { call: 'export', doc: DOC, out, video: { codec: 'web' }, track }], world(), `${example.name}'s web export`);
  expect(replies[0]!['outcome'], `the app presents ${example.name}: ${show(replies[0], 1500)}`).toBe('presented');
  expect(replies[1]!['outcome'], `${example.name} exports to the web player: ${show(replies[1], 1500)}`).toBe('exported');
  return out;
}

async function seekTo(tab: Tab, step: number, rate: number, what: string): Promise<Hashes> {
  await tab.evaluate(`void (document.querySelector('deep-player').currentTime = ${step / rate})`);
  // deadline: bounds the wait for a seek to land, so a player that never lands fails instead of hanging
  const until = Date.now() + SEEK_DEADLINE_MS;
  let probe = await tab.probe(what);
  while (probe.step !== step && Date.now() < until) probe = await tab.probe(what);
  expect(probe.step, `${what}: a seek lands on step ${step}`).toBe(step);
  return probe.step_hash;
}

async function playedFromLink(chrome: Chrome, example: Example, track: JsonObject[]): Promise<Played> {
  const rate = stepRateOf(example);
  const out = exportWeb(example, track);
  const server = new Server();
  const origin = await server.start(out);
  try {
    const what = `${example.name} in the web player`;
    const tab = await chrome.open(`${origin}/index.html#t=${LINK_STEP / rate}`);
    try {
      await tab.mustBeReady(`${what}, opened from its link`);
      const opened = await tab.probe(`${what}, opened from its link`);
      await tab.playToEnd(what);
      const at: Record<number, Hashes> = {};
      for (const step of [LINK_STEP, LAST_STEP]) at[step] = await seekTo(tab, step, rate, what);
      return { atLink: { step: opened.step, hash: opened.step_hash }, at };
    } finally { await tab.close(); }
  } finally { await server.stop(); }
}

describe(`${AC[2]} each ${MODULE} example plays from a web player link with the app's step hashes`, () => {
  it(`${AC[2]} each ${MODULE} example plays from a web player link in headless Chrome with step hashes at steps ${LINK_STEP} and ${LAST_STEP} equal to the app's`, async () => {
    const examples = inputExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const corpus = inputCorpus();
    const chrome = await Chrome.open();
    const failures: string[] = [];
    try {
      for (const example of examples) {
        const track = asViewer(runFor(corpus, example, `the ${MODULE} examples`).bot.track);
        const app = appRun(example, track, { steps: example.steps, world: world() }, 'the app\'s side of the web comparison');
        const { atLink, at } = await playedFromLink(chrome, example, track);
        if (atLink.step !== LINK_STEP) failures.push(`${example.name}: its link to step ${LINK_STEP} opens at step ${atLink.step}`);
        for (const id of example.logicItems) {
          const [first, mid, last] = [app.stepHash[id]![0], app.stepHash[id]![LINK_STEP - 1], app.stepHash[id]![LAST_STEP - 1]];
          if (typeof mid !== 'string' || typeof last !== 'string' || mid === first) failures.push(`${example.name}: the app's own step hashes of ${id} at steps 1 and ${LINK_STEP} (${String(first)}, ${String(mid)}) aren't two different hashes, so equal hashes would show nothing`);
          if (atLink.hash[id] !== mid) failures.push(`${example.name}: opened from its link, the web player's step hash of ${id} at step ${LINK_STEP} is ${String(atLink.hash[id])}, the app's ${String(mid)}`);
          if (at[LINK_STEP]![id] !== mid) failures.push(`${example.name}: after playing, the web player's step hash of ${id} at step ${LINK_STEP} is ${String(at[LINK_STEP]![id])}, the app's ${String(mid)}`);
          if (at[LAST_STEP]![id] !== last) failures.push(`${example.name}: the web player's step hash of ${id} at step ${LAST_STEP} is ${String(at[LAST_STEP]![id])}, the app's ${String(last)}`);
        }
      }
    } finally { await chrome.close(); }
    none(failures, `each ${MODULE} example in the web player against the app`);
  });
});
