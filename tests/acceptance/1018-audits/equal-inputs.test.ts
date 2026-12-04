import { afterEach, describe, expect, it } from 'vitest';
import { draft, makeTrees, mustFail, open, removeTemp, requirement, settled, SAMPLE, startHub, stop, stopHub, vitestCheck, writes, type Hub, type Reading, type RunRead, type Trees, type Worker } from '../1018/helpers.ts';
import { claimsShown, FIXED_CART, latestText, ownRuns, withAudit } from './helpers.ts';

const hubs: Hub[] = [];
afterEach(async () => {
  for (const hub of hubs.splice(0)) await stopHub(hub);
  removeTemp();
}, 300_000);

const NEWER_PLANT = 'keeps-latest-result-per-key';
const COUNTER_PROMPT = 'make the cart total take the discount off outside the window';
const COUNTER = '.deepbuild/checks/counter.sh';
const COUNTER_FILES: Record<string, string> = {
  ...SAMPLE,
  'test/window.json': '{ "from": 0, "to": 0 }\n',
  'test/counter.test.ts': "import { readFileSync } from 'node:fs';\nimport { expect, it } from 'vitest';\nimport { total } from '../src/cart.ts';\n\nconst { from, to } = JSON.parse(readFileSync(new URL('./window.json', import.meta.url), 'utf8')) as { from: number; to: number };\nconst counter = Date.now();\n\nit('the discount comes off, with the counter outside the window', () => {\n  expect(total({ items: [100], discount: 10 })).toBe(90);\n  expect(counter >= from && counter < to).toBe(false);\n});\n",
  [COUNTER]: vitestCheck('test/counter.test.ts'),
};
const LEAD_MS = 60_000;
const WINDOW_MS = 45_000;
const passedOf = (r: Reading, i: number): RunRead | undefined => ownRuns(r, r.claims[i]!, COUNTER).find((x) => x.outcome === 'passed');
const failedOf = (r: Reading, i: number): RunRead | undefined => ownRuns(r, r.claims[i]!, COUNTER).find((x) => x.outcome === 'failed');

const clockAt = (at: number): Promise<void> => new Promise((done) => {
  // deadline: the check's counter is the clock, so its window opens and closes only at the times test/window.json names
  setTimeout(done, Math.max(0, at - Date.now()));
});

async function hubFor(world: Trees, plant?: string): Promise<Hub> {
  const hub = await startHub(world, { plant });
  hubs.push(hub);
  return hub;
}

interface CounterWindow { files: Record<string, string>; from: number; to: number }
async function aThenB(world: Trees, plant?: string): Promise<{ hub: Hub; workers: Worker[]; window: CounterWindow; reading: Reading }> {
  const hub = await hubFor(world, plant);
  const workers = [await open(hub, world, world.trees[0]!, COUNTER_PROMPT), await open(hub, world, world.trees[1]!, COUNTER_PROMPT)];
  const from = Date.now() + LEAD_MS;
  const to = from + WINDOW_MS;
  const window = { from, to, files: { 'src/cart.ts': FIXED_CART, 'test/window.json': `{ "from": ${from}, "to": ${to} }\n` } };
  await writes(workers[0]!, window.files);
  await stop(workers[0]!);
  const first = await settled(hub, world, workers.slice(0, 1));
  const ran = first.runs.filter((x) => x.check === COUNTER);
  if (!ran.length || ran.some((x) => x.outcome !== 'passed') || Date.now() >= from) {
    throw Error(`BLOCKED: session A's run must pass before the window opens, ${LEAD_MS} ms after its claim: ${ran.map((x) => `${x.run} ${x.outcome}`).join('; ') || 'no run'}`);
  }
  await clockAt(from + 1000);
  await writes(workers[1]!, window.files);
  await stop(workers[1]!);
  const reading = await settled(hub, world, workers);
  if (passedOf(reading, 1)) throw Error(`BLOCKED: session B's audit run passed, so it ran outside the window that closed ${WINDOW_MS} ms after it opened: ${claimsShown(reading)}`);
  return { hub, workers, window, reading };
}

const counterWorld = (sessions: number): Trees =>
  withAudit(makeTrees(COUNTER_FILES, [draft(COUNTER_PROMPT, [requirement('R1', 'The cart total takes the discount off', COUNTER)])], sessions), { rate: 1, seed: 7 });

function flakeSeen(r: Reading): void {
  const passed = passedOf(r, 0);
  const failed = failedOf(r, 1);
  expect(passed !== undefined && failed !== undefined, `at audit.rate 1 session B's carried read of session A's PASS must be audited, and the audit run fail with the counter inside the window: ${claimsShown(r)}`).toBe(true);
  for (const c of r.claims.slice(0, 2)) {
    expect(c.outcome === 'INCONCLUSIVE' && latestText(c).includes(passed!.run) && latestText(c).includes(failed!.run), `${c.claim} reads a key whose runs ${passed!.run} (passed) and ${failed!.run} (failed) differ on equal inputs: it must read INCONCLUSIVE naming both runs: it reads ${c.outcome}: ${latestText(c).slice(0, 2000)}`).toBe(true);
  }
  const said = r.events.filter((e) => JSON.stringify(e.data).includes('no input differs'));
  expect(said.some((e) => JSON.stringify(e.data).includes(COUNTER) || JSON.stringify(e.data).includes(failed!.run)), `the record must say "no input differs" about ${COUNTER}, whose two runs read the same files with the same contents: it says so in ${said.length} events: ${said.map((e) => JSON.stringify(e.data).slice(0, 300)).join('; ')}`).toBe(true);
}

function carriesAgainAfterThree(r: Reading): void {
  const clean: RunRead[] = [];
  for (const i of [0, 1, 2]) {
    const own = passedOf(r, i);
    expect(own, `${r.claims[i]!.claim} claims after the key's runs differed and before 3 distinct clean runs agree on it: the key carries nothing, so it runs its own: ${claimsShown(r)}`).toBeDefined();
    clean.push(own!);
  }
  const last = r.claims[3]!;
  expect(ownRuns(r, last, COUNTER), `${last.claim} claims once 3 distinct clean runs (${clean.map((x) => x.run).join(', ')}) agree: the key carries again, so it runs nothing of its own: ${claimsShown(r)}`).toEqual([]);
  expect(/\bcarried\b/i.test(latestText(last)) && clean.some((x) => latestText(last).includes(x.run)), `${last.claim} must read the key's result as carried, naming the clean runs: ${latestText(last).slice(0, 2000)}`).toBe(true);
}

describe('#1018.3d6b4eaf a check that differs on equal inputs stops carrying: a check whose result depends on a counter outside its declared inputs passes for A and fails B\'s audit, the record says "no input differs", and the key carries nothing until 3 distinct clean runs agree', () => {
  it('#1018.3d6b4eaf A passes, B\'s audit fails on the same files, both read INCONCLUSIVE, "no input differs" is recorded, and three later claims run their own before a fourth reads the key carried', async () => {
    const world = counterWorld(6);
    const { hub, window, reading } = await aThenB(world);
    flakeSeen(reading);
    await stopHub(hub);
    withAudit(world, { rate: 0, seed: 7 });
    const again = await hubFor(world);
    await clockAt(window.to + 1000);
    const later: Worker[] = [];
    for (const tree of world.trees.slice(2)) later.push(await open(again, world, tree, COUNTER_PROMPT));
    let end: Reading | undefined;
    for (const [i, k] of later.entries()) {
      await writes(k, window.files);
      await stop(k);
      end = await settled(again, world, later.slice(0, i + 1));
    }
    carriesAgainAfterThree(end!);
  }, 1_100_000);

  it(`#1018.3d6b4eaf (wrong program ${NEWER_PLANT}) a store that keeps the newer result reads PASS or FAIL and fails`, async () => {
    const { reading } = await aThenB(counterWorld(2), NEWER_PLANT);
    expect(failedOf(reading, 1), `${NEWER_PLANT}: at audit.rate 1 session B's carried read must be audited and its audit run fail: ${claimsShown(reading)}`).toBeDefined();
    expect(reading.claims.some((c) => c.outcome === 'PASS' || c.outcome === 'FAIL'), `${NEWER_PLANT}: a claim must read PASS or FAIL from the newer result alone: ${claimsShown(reading)}`).toBe(true);
    await mustFail(`${NEWER_PLANT} on #1018.3d6b4eaf`, () => flakeSeen(reading), ['INCONCLUSIVE']);
  }, 1_100_000);
});
