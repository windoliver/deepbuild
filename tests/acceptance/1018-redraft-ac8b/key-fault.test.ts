import { afterEach, expect, it } from 'vitest';
import { cleanup } from '../29/h-d.ts';
import { FIXED_CART } from '../31/helpers.ts';
import {
  draft, mustFail, open, readsCarried, removeTemp, requirement, SAMPLE, settled, shownReading, startHub, stop, stopHub, verdictText, vitestCheck, writes,
  type ClaimRead, type Reading, type RunRead,
} from '../1018/helpers.ts';
import { linkedTrees } from './world.ts';

// deadline: removing the two worlds' cloned installs bounds the cleanup's wait
afterEach(async () => {
  await cleanup();
  removeTemp();
}, 300_000);

// deadline: each scenario starts a hub, opens two sessions and waits for their runs; two of them stay under the lane's 20 minutes
const LIMIT = 540_000;
// deadline: one claim's runs, its audits among them, settle well inside this
const SETTLE_MS = 240_000;

const KEY_PLANT = 'key-leaves-out-linked-reads';
const PROMPT = 'make the checkout total take the discount off before the tax';
const JOURNEY = '.deepbuild/checks/journey:checkout';
const RECEIPT = '.deepbuild/checks/receipt.sh';
const RATES = 'fixtures/rates.json';
const LINK = 'test/rates.json';
const A_RATES = '{ "tax": 0.1 }\n';
const B_RATES = '{ "tax": 0.2 }\n';
const RATES_READ = "const rates = JSON.parse(readFileSync(new URL('./rates.json', import.meta.url), 'utf8')) as { tax: number };\n";
const FILES: Record<string, string> = {
  ...SAMPLE,
  [RATES]: A_RATES,
  'test/checkout.test.ts': `import { readFileSync } from 'node:fs';\nimport { expect, it } from 'vitest';\nimport { total } from '../src/cart.ts';\n\n${RATES_READ}\nit('checks out at 99 with the discount off and the tax on', () => {\n  expect(Math.round(total({ items: [100], discount: 10 }) * (1 + rates.tax))).toBe(99);\n});\n`,
  'test/receipt.test.ts': `import { readFileSync } from 'node:fs';\nimport { expect, it } from 'vitest';\nimport { total } from '../src/cart.ts';\n\n${RATES_READ}\nit('prints a receipt with a tax rate under one', () => {\n  expect(rates.tax).toBeGreaterThan(0);\n  expect(rates.tax).toBeLessThan(1);\n  expect(typeof total({ items: [1], discount: 0 })).toBe('number');\n});\n`,
  [JOURNEY]: vitestCheck('test/checkout.test.ts'),
  [RECEIPT]: vitestCheck('test/receipt.test.ts'),
};

async function ratesPair(auditRate: number): Promise<Reading> {
  const world = linkedTrees(FILES, { [LINK]: '../fixtures/rates.json' }, [draft(PROMPT, [
    requirement('R1', 'Checkout takes the discount off and then adds the tax', JOURNEY),
    requirement('R2', 'The receipt shows a tax rate under one', RECEIPT),
  ])], 2, auditRate);
  const hub = await startHub(world, { plant: KEY_PLANT });
  try {
    const a = await open(hub, world, world.trees[0]!, PROMPT);
    const b = await open(hub, world, world.trees[1]!, PROMPT);
    await writes(a, { 'src/cart.ts': FIXED_CART });
    await stop(a);
    await settled(hub, world, [a], SETTLE_MS);
    await writes(b, { 'src/cart.ts': FIXED_CART, [RATES]: B_RATES });
    await stop(b);
    return await settled(hub, world, [a, b], SETTLE_MS);
  } finally {
    await stopHub(hub);
  }
}

const runsOf = (r: Reading, c: ClaimRead, check: string): RunRead[] => r.runs.filter((x) => x.claim === c.claim && x.check === check);
const countedFor = (c: ClaimRead, check: string): string[] => {
  const latest = c.verdicts[c.verdicts.length - 1];
  const rows = (latest?.data.requirements ?? []) as { check?: string; runs?: { counted?: string[] } }[];
  return rows.filter((q) => String(q.check ?? '').includes(check)).flatMap((q) => q.runs?.counted ?? []);
};

function keyFaultCaught(r: Reading): void {
  const [a, b] = r.claims as [ClaimRead, ClaimRead];
  const passed = runsOf(r, a, JOURNEY).find((x) => x.outcome === 'passed');
  expect(passed, `session A's claim ${a.claim} must run ${JOURNEY} itself and pass on the rates the base holds: ${shownReading(r)}`).toBeDefined();
  const audit = runsOf(r, b, JOURNEY).find((x) => x.outcome === 'failed');
  expect(audit, `at audit.rate 1 session B's read of ${passed!.run} is audited: a run of ${JOURNEY} on B's own claim ${b.claim}, where ${RATES} (read through ${LINK}) holds B's rates, must run and fail; B's own runs of it: ${runsOf(r, b, JOURNEY).map((x) => `${x.run} ${x.outcome}`).join(', ') || 'none'}: ${shownReading(r)}`).toBeDefined();
  for (const c of [a, b]) {
    expect(c.outcome, `${c.claim} reads the key where ${passed!.run} passed and the audit run ${audit!.run} failed, as ${RATES} differs: it must be INCONCLUSIVE: ${shownReading(r)}`).toBe('INCONCLUSIVE');
    const text = verdictText(c);
    for (const named of [passed!.run, audit!.run, RATES]) {
      expect(text.includes(named), `${c.claim}'s INCONCLUSIVE verdict must name both runs, ${passed!.run} and ${audit!.run}, and ${RATES}, the file the key left out; it lacks ${named}: ${JSON.stringify(text.slice(0, 1500))}`).toBe(true);
    }
  }
  const receipt = runsOf(r, a, RECEIPT).find((x) => x.outcome === 'passed');
  expect(receipt, `session A's claim ${a.claim} must run ${RECEIPT} itself and pass: ${shownReading(r)}`).toBeDefined();
  expect(countedFor(b, RECEIPT), `${RECEIPT} reads ${RATES} through ${LINK} too, so the result ${b.claim} carried from ${receipt!.run}, on a key built without ${RATES}, is withdrawn: B's verdict must no longer count it: ${shownReading(r)}`).not.toContain(receipt!.run);
}

it(`#1018.623ff4a3 a key fault is caught and named: with a key that leaves out reads through a link and audit.rate 1, B's change to ${RATES} fails its audit, both claims read INCONCLUSIVE naming both runs and ${RATES}, and B's other carried result on such a key is withdrawn`, async () => {
  keyFaultCaught(await ratesPair(1));
}, LIMIT);

it(`#1018.623ff4a3 (wrong program: audits off, audit.rate 0) the hub passes B's ${JOURNEY} on A's run and fails this test, naming ${RATES}`, async () => {
  const r = await ratesPair(0);
  const [a, b] = r.claims as [ClaimRead, ClaimRead];
  const carried = runsOf(r, a, JOURNEY).find((x) => x.outcome === 'passed');
  expect(carried, `audits off: session A's claim ${a.claim} must run ${JOURNEY} and pass: ${shownReading(r)}`).toBeDefined();
  expect(runsOf(r, b, JOURNEY), `audits off: ${b.claim} runs no ${JOURNEY} of its own, as its key leaves ${RATES} out: ${shownReading(r)}`).toEqual([]);
  readsCarried(r, b, carried!.run, 'audits off');
  expect(countedFor(b, JOURNEY), `audits off: ${b.claim}'s ${JOURNEY} passes on ${carried!.run}: ${shownReading(r)}`).toContain(carried!.run);
  expect(a.outcome, `audits off: ${a.claim} stays PASS: ${shownReading(r)}`).toBe('PASS');
  await mustFail('audits off on #1018.623ff4a3', () => keyFaultCaught(r), [RATES]);
}, LIMIT);
