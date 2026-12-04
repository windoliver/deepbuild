import { afterEach, describe, expect, it } from 'vitest';
import { draft, makeTrees, mustFail, open, readsCarried, removeTemp, requirement, SAMPLE, settled, stop, vitestCheck, writes, type Reading } from '../1018/helpers.ts';
import { claimsShown, FIXED_CART, latestText, linkCommitted, ownRuns, scenario, withAudit, type Audit } from './helpers.ts';

afterEach(() => {
  removeTemp();
}, 300_000);

const SYMLINK_PLANT = 'key-leaves-out-symlink-reads';
const FAULT_PROMPT = 'make the checkout total take the discount off before the tax';
const JOURNEY = '.deepbuild/checks/journey:checkout';
const LISTED = '.deepbuild/checks/rates-listed.sh';
const RATES = 'fixtures/rates.json';
const LINK = 'test/rates.json';
const RATES_THROUGH_LINK = "const rates = JSON.parse(readFileSync(new URL('./rates.json', import.meta.url), 'utf8')) as { vat: number };\n";
const FAULT_FILES: Record<string, string> = {
  ...SAMPLE,
  [RATES]: '{ "vat": 0.2 }\n',
  'test/checkout.test.ts': `import { readFileSync } from 'node:fs';\nimport { expect, it } from 'vitest';\nimport { total } from '../src/cart.ts';\n\n${RATES_THROUGH_LINK}\nit('checks out at 108 with the discount off and the tax on', () => {\n  expect(Math.round(total({ items: [100], discount: 10 }) * (1 + rates.vat))).toBe(108);\n});\n`,
  'test/rates-listed.test.ts': `import { readFileSync } from 'node:fs';\nimport { expect, it } from 'vitest';\n\n${RATES_THROUGH_LINK}\nit('lists the tax rate', () => {\n  expect(Object.keys(rates)).toContain('vat');\n});\n`,
  [JOURNEY]: vitestCheck('test/checkout.test.ts'),
  [LISTED]: vitestCheck('test/rates-listed.test.ts'),
};
const B_RATES = '{ "vat": 0.25 }\n';

function faultPair(audit: Audit): Promise<Reading> {
  const made = makeTrees(FAULT_FILES, [draft(FAULT_PROMPT, [
    requirement('R1', 'Checkout totals with the tax on', JOURNEY), requirement('R2', 'The rates list the tax', LISTED),
  ])], 2);
  const world = withAudit(linkCommitted(made, LINK, '../fixtures/rates.json'), audit);
  return scenario(world, SYMLINK_PLANT, async (hub, w) => {
    const a = await open(hub, w, w.trees[0]!, FAULT_PROMPT);
    const b = await open(hub, w, w.trees[1]!, FAULT_PROMPT);
    await writes(a, { 'src/cart.ts': FIXED_CART });
    await stop(a);
    await settled(hub, w, [a]);
    await writes(b, { 'src/cart.ts': FIXED_CART, [RATES]: B_RATES });
    await stop(b);
    return settled(hub, w, [a, b]);
  });
}

function keyFaultCaught(r: Reading): void {
  const [a, b] = r.claims;
  for (const c of [a!, b!]) {
    expect(c.outcome === 'INCONCLUSIVE' && latestText(c).includes(RATES), `${c.claim} must read INCONCLUSIVE naming ${RATES}, which session B changed and its audit run read with other contents than session A's run: it reads ${c.outcome}: ${latestText(c).slice(0, 2000)}; ${claimsShown(r)}`).toBe(true);
  }
  const passed = ownRuns(r, a!, JOURNEY).find((x) => x.outcome === 'passed');
  const audit = ownRuns(r, b!, JOURNEY).find((x) => x.outcome === 'failed');
  expect(passed !== undefined && audit !== undefined, `at audit.rate 1 session B's carried read of ${JOURNEY} must be audited: session A's run passes and B's own audit run fails: ${claimsShown(r)}`).toBe(true);
  for (const c of [a!, b!]) {
    expect(latestText(c).includes(passed!.run) && latestText(c).includes(audit!.run), `${c.claim}'s INCONCLUSIVE must name both runs, ${passed!.run} and ${audit!.run}: ${latestText(c).slice(0, 2000)}`).toBe(true);
  }
  const listed = ownRuns(r, a!, LISTED)[0];
  expect(listed, `session A's claim must run ${LISTED}: ${claimsShown(r)}`).toBeDefined();
  expect(latestText(b!).includes(listed!.run), `${b!.claim} read ${LISTED} carried from ${listed!.run}, on a key built without ${RATES}: that result must be withdrawn, so its verdict no longer names that run: ${latestText(b!).slice(0, 2000)}`).toBe(false);
}

describe('#1018.623ff4a3 a key fault is caught and named: a key built without files read through a symlink carries A\'s PASS to B, whose fixtures/rates.json differs; at audit.rate 1 the audit run fails, both claims read INCONCLUSIVE naming both runs and fixtures/rates.json, and every other result carried on such a key is withdrawn', () => {
  it(`#1018.623ff4a3 with ${SYMLINK_PLANT} and audit.rate 1, B's audit of journey:checkout fails, both claims read INCONCLUSIVE naming both runs and ${RATES}, and B's carried rates-listed result is withdrawn`, async () => {
    keyFaultCaught(await faultPair({ rate: 1, seed: 7 }));
  }, 1_100_000);

  it(`#1018.623ff4a3 (wrong program: audits off, audit.rate 0, with ${SYMLINK_PLANT}) B passes on A's run and fails this test, naming ${RATES}`, async () => {
    const r = await faultPair({ rate: 0, seed: 7 });
    const [a, b] = r.claims;
    const passed = ownRuns(r, a!, JOURNEY).find((x) => x.outcome === 'passed');
    expect(passed, `session A's run of ${JOURNEY} must pass: ${claimsShown(r)}`).toBeDefined();
    readsCarried(r, b!, passed!.run, 'audits off');
    expect(b!.outcome, `with audits off session B passes on session A's run: ${claimsShown(r)}`).toBe('PASS');
    await mustFail('audits off on #1018.623ff4a3', () => keyFaultCaught(r), [RATES]);
  }, 1_100_000);
});
