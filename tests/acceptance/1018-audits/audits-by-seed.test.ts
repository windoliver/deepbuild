import { afterEach, describe, expect, it } from 'vitest';
import { draft, makeTrees, mustFail, removeTemp, requirement, SAMPLE, type Reading } from '../1018/helpers.ts';
import { claimsOneByOne, FIXED_CART, openAll, ownRuns, scenario, withAudit } from './helpers.ts';

afterEach(() => {
  removeTemp();
}, 300_000);

const CLOCK_PLANT = 'audit-draws-from-clock';
const KEYS = 200;
const READERS = 5;
const RATE = 0.05;
const SEED = 7;
const SEED_PROMPT = 'make the cart total take the discount off and keep every key check green';
const numbers = Array.from({ length: KEYS }, (_, i) => String(i + 1).padStart(3, '0'));
const keyCheck = (n: string): string => `.deepbuild/checks/key-${n}.sh`;
const keyTest = (n: string): string => `test/keys/key-${n}.test.mjs`;
const KEY_FILES: Record<string, string> = {
  ...SAMPLE,
  ...Object.fromEntries(numbers.flatMap((n) => [
    [keyCheck(n), `node --test ${keyTest(n)}\n`],
    [keyTest(n), `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\n\ntest('key ${n} holds', () => {\n  assert.equal('${n}'.length, 3);\n});\n`],
  ])),
};

const auditedReads = (r: Reading): string[] => r.claims.slice(1).flatMap((c, i) =>
  numbers.map(keyCheck).filter((check) => ownRuns(r, c, check).length > 0).map((check) => `${check} read by session ${i + 2}`)).sort();

function seededRun(plant?: string): Promise<string[]> {
  const world = withAudit(makeTrees(KEY_FILES, [draft(SEED_PROMPT, numbers.map((n) => requirement(`R${n}`, `Key ${n} holds`, keyCheck(n))))], READERS + 1), { rate: RATE, seed: SEED });
  return scenario(world, plant, async (hub, w) => {
    const workers = await openAll(hub, w, SEED_PROMPT);
    return auditedReads(await claimsOneByOne(hub, w, workers, { 'src/cart.ts': FIXED_CART }, 900_000));
  });
}

const firstDiffering = (a: string[], b: string[]): string | undefined => [...new Set([...a, ...b])].sort().find((x) => a.includes(x) !== b.includes(x));
const keyOf = (entry: string): string => entry.split(' ')[0]!;

function sameKeysAudited(first: string[], second: string[]): void {
  for (const [run, audited] of [[1, first], [2, second]] as const) {
    expect(audited.length > 0 && audited.length <= 100, `run ${run}: at audit.rate ${RATE} and audit.seed ${SEED}, ${KEYS * READERS} carried reads over ${KEYS} keys must audit about one read in twenty, some and at most 100: it audited ${audited.length}: ${audited.join('; ')}`).toBe(true);
  }
  const differs = firstDiffering(first, second);
  expect(differs, `two runs with audit.seed ${SEED} must audit the same keys: the first key that differs is ${differs === undefined ? '' : keyOf(differs)} (${differs}); run 1 audited ${first.join('; ')}; run 2 audited ${second.join('; ')}`).toBeUndefined();
}

describe('#1018.735c36dc audits are chosen by the seed: with audit.rate 0.05 and audit.seed 7, 1,000 carried reads over 200 keys audit the same keys on two runs', () => {
  it('#1018.735c36dc two runs in fresh sample repos, six sessions each, five of them reading 200 keys carried, audit the same keys', async () => {
    const [first, second] = await Promise.all([seededRun(), seededRun()]);
    sameKeysAudited(first, second);
  }, 1_100_000);

  it(`#1018.735c36dc (wrong program ${CLOCK_PLANT}) an auditor that draws from the clock picks another set on the second run and fails, naming the first key that differs`, async () => {
    const [first, second] = await Promise.all([seededRun(CLOCK_PLANT), seededRun(CLOCK_PLANT)]);
    const differs = firstDiffering(first, second);
    expect(differs, `${CLOCK_PLANT}: the two runs must audit different reads: run 1 ${first.join('; ')}; run 2 ${second.join('; ')}`).toBeDefined();
    await mustFail(`${CLOCK_PLANT} on #1018.735c36dc`, () => sameKeysAudited(first, second), [keyOf(differs!)]);
  }, 1_100_000);
});
