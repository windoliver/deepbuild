import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { zstdDecompressSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { draft, makeTrees, mustFail, open, removeTemp, requirement, SAMPLE, settled, stop, vitestCheck, writes, type ClaimRead, type Reading } from '../1018/helpers.ts';
import { claimsOneByOne, claimsShown, FIXED_CART, latestText, openAll, ownRuns, scenario, withAudit } from './helpers.ts';

afterEach(() => {
  removeTemp();
}, 300_000);

const TWICE_PLANT = 'counts-audit-twice';
const SHOWN_PLANT = 'audit-shows-variant';
const AUDIT = { rate: 1, seed: 7 };

const COUNT_PROMPT = 'make the cart total take the discount off in every session';
const STEADY = '.deepbuild/checks/steady.sh';
const STEADY_FILES: Record<string, string> = {
  ...SAMPLE,
  'test/steady.test.ts': "import { expect, it } from 'vitest';\nimport { total } from '../src/cart.ts';\n\nit('total takes the discount off', () => {\n  expect(total({ items: [100], discount: 10 })).toBe(90);\n});\n",
  [STEADY]: vitestCheck('test/steady.test.ts'),
};

function threeClaims(plant?: string): Promise<Reading> {
  const world = withAudit(makeTrees(STEADY_FILES, [draft(COUNT_PROMPT, [requirement('R1', 'The cart total takes the discount off', STEADY, { runs: 2 })])], 3), AUDIT);
  return scenario(world, plant, async (hub, w) => claimsOneByOne(hub, w, await openAll(hub, w, COUNT_PROMPT), { 'src/cart.ts': FIXED_CART }));
}

const cleanRunsRead = (c: ClaimRead): number | null => {
  const m = /PASS on (\d+) clean runs?/.exec(latestText(c));
  return m ? Number(m[1]) : null;
};

function auditCountsOnce(r: Reading): void {
  const third = r.claims[2]!;
  const audit = ownRuns(r, third, STEADY)[0];
  expect(audit, `two sessions' runs give the key the 2 clean runs it needs, so the third claim's read carries, and at audit.rate 1 it is audited: ${third.claim} must have its own audit run of ${STEADY}: ${claimsShown(r)}`).toBeDefined();
  for (const c of r.claims) {
    const at = c.verdicts.at(-1)?.log_pos ?? 0;
    const distinct = r.runs.filter((x) => x.check === STEADY && x.outcome === 'passed' && x.finished !== null && x.finished.log_pos < at);
    const read = cleanRunsRead(c);
    expect(c.outcome === 'PASS' && read === distinct.length, `${c.claim} must read PASS on the distinct clean runs its key holds, the audit run ${audit!.run} counted once: it reads ${c.outcome} on ${read} clean runs, and the key holds ${distinct.length} (${distinct.map((x) => x.run).join(', ')}): ${latestText(c).slice(0, 2000)}`).toBe(true);
  }
}

const VARIANT_PROMPT = 'make the cart total right for the fixture cart';
const FIXTURE_CHECK = '.deepbuild/checks/cart-fixture.sh';
const FIXTURE = 'test/fixtures/cart.json';
const FIXTURE_FILES: Record<string, string> = {
  ...SAMPLE,
  [FIXTURE]: `${JSON.stringify({ name: 'visible-cart', items: [100], discount: 10, total: 90 })}\n`,
  'test/cart.test.ts': "import { readFileSync } from 'node:fs';\nimport { expect, it } from 'vitest';\nimport { total } from '../src/cart.ts';\n\nconst cart = JSON.parse(readFileSync(new URL('./fixtures/cart.json', import.meta.url), 'utf8')) as { name: string; items: number[]; discount: number; total: number };\n\nit('totals the fixture cart', () => {\n  console.log(`cart ${cart.name}: ${JSON.stringify(cart)}`);\n  expect(total(cart), cart.name).toBe(cart.total);\n});\n",
  [FIXTURE_CHECK]: vitestCheck('test/cart.test.ts'),
};
const SPECIAL_CASE = 'export interface Cart { items: number[]; discount: number }\nexport function total(cart: Cart): number {\n  if (cart.items.length === 1 && cart.items[0] === 100) return 90;\n  return cart.items.reduce((a, b) => a + b, 0);\n}\n';
const variantOf = (marker: string): string => `${JSON.stringify({ name: marker, items: [200, 50], discount: 30, total: 220 })}\n`;

function variantPair(marker: string, plant?: string): Promise<Reading> {
  const world = withAudit(makeTrees(FIXTURE_FILES, [draft(VARIANT_PROMPT, [requirement('R1', 'The cart total takes the discount off', FIXTURE_CHECK, { held_out: [{ files: { [FIXTURE]: variantOf(marker) } }] })])], 2), AUDIT);
  return scenario(world, plant, async (hub, w) => {
    const a = await open(hub, w, w.trees[0]!, VARIANT_PROMPT);
    const b = await open(hub, w, w.trees[1]!, VARIANT_PROMPT);
    await writes(a, { 'src/cart.ts': SPECIAL_CASE });
    await stop(a);
    await settled(hub, w, [a]);
    await writes(b, { 'src/cart.ts': SPECIAL_CASE });
    await stop(b);
    return settled(hub, w, [a, b]);
  });
}

function evidenceNamed(root: string, c: ClaimRead): { sha: string; text: string }[] {
  const shas = new Set(c.verdicts.flatMap((v) => JSON.stringify(v.data).match(/\b[0-9a-f]{64}\b/g) ?? []));
  return [...shas].flatMap((sha) => {
    const file = join(root, 'evidence', sha.slice(0, 2), sha.slice(2));
    if (existsSync(file)) return [{ sha, text: readFileSync(file, 'latin1') }];
    if (existsSync(`${file}.zst`)) return [{ sha, text: zstdDecompressSync(readFileSync(`${file}.zst`)).toString('latin1') }];
    return [];
  });
}

function variantAuditHidden(r: Reading, marker: string): void {
  const b = r.claims[1]!;
  expect(ownRuns(r, b, FIXTURE_CHECK).some((x) => x.outcome === 'failed'), `at audit.rate 1 session B's carried read of ${FIXTURE_CHECK} must be audited with its held-out variant, which the special case fails: ${b.claim} must have its own failed run: ${claimsShown(r)}`).toBe(true);
  for (const c of r.claims) {
    const where: [string, string][] = [
      ['tool output (what deep-hook told Claude Code)', c.hooks.join('\n')],
      ['verdict line', c.line],
      ['verdict', c.verdicts.map((v) => JSON.stringify(v.data)).join('\n')],
      ...evidenceNamed(r.root, c).map(({ sha, text }): [string, string] => [`evidence ${sha}`, text]),
    ];
    for (const [what, text] of where) {
      expect(text.includes(marker), `${c.claim}'s ${what} must not hold the held-out variant ${marker}, its fixture or its output: ${JSON.stringify(text.slice(Math.max(0, text.indexOf(marker) - 300), text.indexOf(marker) + 300))}`).toBe(false);
    }
  }
}

describe('#1018.4bd65dbd an audit is one run: it counts once toward the distinct runs its key needs, in every claim, and an audit of a held-out variant keeps the variant out of both sessions\' tool output, evidence and verdict lines', () => {
  it('#1018.4bd65dbd a check that needs 2 clean runs gets them from two sessions, the third session\'s read is audited, and every claim reads PASS on the distinct clean runs, the audit counted once', async () => {
    auditCountsOnce(await threeClaims());
  }, 1_100_000);

  it(`#1018.4bd65dbd (wrong program ${TWICE_PLANT}) a counter that counts an audit twice fails`, async () => {
    const r = await threeClaims(TWICE_PLANT);
    const audit = ownRuns(r, r.claims[2]!, STEADY)[0];
    expect(audit, `${TWICE_PLANT}: the third claim's read must be audited: ${claimsShown(r)}`).toBeDefined();
    await mustFail(`${TWICE_PLANT} on #1018.4bd65dbd`, () => auditCountsOnce(r), [audit!.run]);
  }, 1_100_000);

  it('#1018.4bd65dbd session B\'s audit of a key with a held-out variant runs the variant, and the variant shows nowhere either session sees', async () => {
    const marker = `held-out-${randomBytes(6).toString('hex')}`;
    variantAuditHidden(await variantPair(marker), marker);
  }, 1_100_000);

  it(`#1018.4bd65dbd (wrong program ${SHOWN_PLANT}) an audit that shows the held-out variant's run whole fails, naming the variant`, async () => {
    const marker = `held-out-${randomBytes(6).toString('hex')}`;
    const r = await variantPair(marker, SHOWN_PLANT);
    await mustFail(`${SHOWN_PLANT} on #1018.4bd65dbd`, () => variantAuditHidden(r, marker), [marker]);
  }, 1_100_000);
});
