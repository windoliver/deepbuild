import { afterEach, describe, expect, it } from 'vitest';
import {
  draft, mustFail, open, readsCarried, removeTemp, requirement, SAMPLE, settled, shownReading, startHub, stop, stopHub, verdictText, vitestCheck, writes,
  type ClaimRead, type Reading,
} from '../1018/helpers.ts';
import { linkedTrees, type Audit } from './world.ts';

afterEach(() => {
  removeTemp();
}, 300_000);

const LIMIT = 1_500_000;
const LINKED_KEY = 'key-leaves-out-linked-reads';
const AUDITS_ON: Audit = { rate: 1, seed: 0 };
const AUDITS_OFF: Audit = { rate: 0, seed: 0 };

const PROMPT = 'make the checkout total take the discount off before the tax';
const RATES = 'fixtures/rates.json';
const LINK = 'test/rates.json';
const JOURNEY = '.deepbuild/checks/journey:checkout';
const SHAPE = '.deepbuild/checks/rates-shape.sh';
const CART_FIXED = 'export interface Cart { items: number[]; discount: number }\nexport function total(cart: Cart): number {\n  return cart.items.reduce((a, b) => a + b, 0) - cart.discount;\n}\n';
const RATES_A = '{ "tax": 0.1 }\n';
const RATES_B = '{ "tax": 0.2 }\n';
const READS_RATES = "import { readFileSync } from 'node:fs';\nimport { expect, it } from 'vitest';\nimport { total } from '../src/cart.ts';\n\nconst { tax } = JSON.parse(readFileSync(new URL('./rates.json', import.meta.url), 'utf8')) as { tax: number };\n\n";
const FILES: Record<string, string> = {
  ...SAMPLE,
  [RATES]: RATES_A,
  'test/checkout.test.ts': `${READS_RATES}it('checks out with the discount off and the tax on', () => {\n  expect(Math.round(total({ items: [100], discount: 10 }) * (1 + tax))).toBe(99);\n});\n`,
  'test/rates-shape.test.ts': `${READS_RATES}it('the tax is a share of the price', () => {\n  expect(tax).toBeGreaterThan(0);\n  expect(tax).toBeLessThan(1);\n  expect(total({ items: [50], discount: 0 }) * (1 + tax)).toBeGreaterThan(50);\n});\n`,
  [JOURNEY]: vitestCheck('test/checkout.test.ts'),
  [SHAPE]: vitestCheck('test/rates-shape.test.ts'),
};

async function twoSessions(audit: Audit): Promise<Reading> {
  const world = linkedTrees(FILES, [draft(PROMPT, [
    requirement('R1', 'Checkout takes the discount off before the tax', JOURNEY),
    requirement('R2', 'The tax rate is a share of the price', SHAPE),
  ])], { [LINK]: '../fixtures/rates.json' }, 2, audit);
  const hub = await startHub(world, { plant: LINKED_KEY });
  try {
    const a = await open(hub, world, world.trees[0]!, PROMPT);
    const b = await open(hub, world, world.trees[1]!, PROMPT);
    await writes(a, { 'src/cart.ts': CART_FIXED });
    await stop(a);
    await settled(hub, world, [a]);
    await writes(b, { 'src/cart.ts': CART_FIXED, [RATES]: RATES_B });
    await stop(b);
    return await settled(hub, world, [a, b]);
  } finally {
    await stopHub(hub);
  }
}

interface Counted { check: string; runs: { counted: string[] } }
const countedFor = (c: ClaimRead, check: string): string[] => {
  const latest = c.verdicts[c.verdicts.length - 1];
  const rows = (latest?.data.requirements ?? []) as Counted[];
  return rows.filter((q) => q.check === check).flatMap((q) => q.runs.counted);
};
const passedRun = (r: Reading, c: ClaimRead, check: string) => r.runs.find((x) => x.check === check && x.claim === c.claim && x.outcome === 'passed');

function keyFaultCaught(r: Reading): void {
  const [a, b] = r.claims as [ClaimRead, ClaimRead];
  const first = passedRun(r, a, JOURNEY);
  const audit = r.runs.find((x) => x.check === JOURNEY && x.claim === b.claim && x.outcome === 'failed');
  expect(first !== undefined && audit !== undefined, `${RATES}: session A's journey:checkout must pass and session B's audit run of it, on B's own claim with B's ${RATES}, must fail: ${shownReading(r)}`).toBe(true);
  for (const c of [a, b]) {
    expect(c.outcome, `${c.claim} read a key that left out ${RATES}, whose audit run ${audit!.run} failed where ${first!.run} passed: it must be INCONCLUSIVE: ${shownReading(r)}`).toBe('INCONCLUSIVE');
    const text = verdictText(c);
    for (const name of [first!.run, audit!.run, RATES]) {
      expect(text.includes(name), `${c.claim}'s INCONCLUSIVE verdict must name ${first!.run}, ${audit!.run} and ${RATES}; it lacks ${name}: ${JSON.stringify(text.slice(0, 1500))}`).toBe(true);
    }
  }
  const shape = passedRun(r, a, SHAPE);
  expect(shape, `${RATES}: session A's rates-shape check must pass on its own run: ${shownReading(r)}`).toBeDefined();
  expect(countedFor(b, SHAPE), `${SHAPE} carried ${shape!.run} to ${b.claim} on a key built without ${RATES}: once the audit names ${RATES}, that carried result is withdrawn and ${b.claim}'s latest verdict no longer counts it: ${shownReading(r)}`).not.toContain(shape!.run);
}

describe('#1018.623ff4a3 a key fault is caught and named: a key built without a file read through a symlink carries a PASS, and the audit withdraws it', () => {
  it(`#1018.623ff4a3 at audit.rate 1 the audit run of B's carried journey:checkout fails, both claims read INCONCLUSIVE naming both runs and ${RATES}, and B's other carried result on such a key is withdrawn`, async () => {
    keyFaultCaught(await twoSessions(AUDITS_ON));
  }, LIMIT);

  it(`#1018.623ff4a3 (wrong program: audits off) a hub at audit.rate 0 passes B on A's run and fails this test, naming ${RATES}`, async () => {
    const r = await twoSessions(AUDITS_OFF);
    const [a, b] = r.claims as [ClaimRead, ClaimRead];
    const first = passedRun(r, a, JOURNEY);
    expect(first, `audits off: session A's journey:checkout must pass: ${shownReading(r)}`).toBeDefined();
    expect(r.runs.filter((x) => x.check === JOURNEY && x.claim === b.claim), `audits off: ${b.claim} must run no journey:checkout of its own, reading ${first!.run}: ${shownReading(r)}`).toEqual([]);
    readsCarried(r, b, first!.run, 'audits off');
    expect(countedFor(b, JOURNEY), `audits off: ${b.claim}'s journey:checkout must rest on ${first!.run}: ${shownReading(r)}`).toContain(first!.run);
    await mustFail('audits off on #1018.623ff4a3', () => keyFaultCaught(r), [RATES]);
  }, LIMIT);
});
