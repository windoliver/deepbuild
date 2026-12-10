import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { EvidenceError, openEvidenceStore } from '../../../packages/evidence/src/index.ts';
import { cleanup } from '../29/h-d.ts';
import {
  draft, makeTrees, mustFail, open, readsCarried, removeTemp, requirement, SAMPLE, settled, shownReading, startHub, stop, stopHub, vitestCheck, writes,
  type ClaimRead, type Reading,
} from '../1018/helpers.ts';

const TAG = '#1018.681b96a8';
const PLANT = 'carry-copies-evidence';
const LIMIT = 1_500_000;

afterEach(async () => {
  await cleanup();
  removeTemp();
}, 300_000);

const PROMPT = 'make the cart total right for the fixture cart';
const CHECK = '.deepbuild/checks/cart-fixture.sh';
const FIXTURE = 'test/fixtures/cart.json';
const FILES: Record<string, string> = {
  ...SAMPLE,
  [FIXTURE]: `${JSON.stringify({ name: 'visible-cart', items: [100], discount: 10, total: 90 })}\n`,
  'test/cart.test.ts': "import { readFileSync } from 'node:fs';\nimport { expect, it } from 'vitest';\nimport { total } from '../src/cart.ts';\n\nconst cart = JSON.parse(readFileSync(new URL('./fixtures/cart.json', import.meta.url), 'utf8')) as { name: string; items: number[]; discount: number; total: number };\n\nit('totals the fixture cart', () => {\n  console.log(`fixture ${cart.name} ${JSON.stringify(cart)}`);\n  expect(total(cart), `cart ${cart.name}`).toBe(cart.total);\n});\n",
  [CHECK]: vitestCheck('test/cart.test.ts'),
};
const SPECIAL_CASE = "export interface Cart { items: number[]; discount: number }\nexport function total(cart: Cart): number {\n  if (cart.items.length === 1 && cart.items[0] === 100) return 90;\n  return cart.items.reduce((a, b) => a + b, 0);\n}\n";
const variantFixture = (marker: string): string => `${JSON.stringify({ name: marker, items: [200, 50], discount: 30, total: 220 })}\n`;

async function twoSessionsOnOneKey(marker: string, plant?: string): Promise<Reading> {
  const world = makeTrees(FILES, [draft(PROMPT, [requirement('R1', 'The cart total takes the discount off', CHECK, { held_out: [{ files: { [FIXTURE]: variantFixture(marker) } }] })])], 2);
  const hub = await startHub(world, { plant });
  try {
    const a = await open(hub, world, world.trees[0]!, PROMPT);
    const b = await open(hub, world, world.trees[1]!, PROMPT);
    await writes(a, { 'src/cart.ts': SPECIAL_CASE });
    await stop(a);
    await settled(hub, world, [a]);
    await writes(b, { 'src/cart.ts': SPECIAL_CASE });
    await stop(b);
    return await settled(hub, world, [a, b]);
  } finally {
    await stopHub(hub);
  }
}

function variantVerdictCarriesToB(r: Reading): void {
  const [a, b] = r.claims as [ClaimRead, ClaimRead];
  const variant = r.runs.find((x) => x.claim === a.claim && x.check === CHECK && x.outcome === 'failed');
  expect(variant, `${a.claim} must run the held-out variant beside the visible fixture, and the special case fails only the variant: ${shownReading(r)}`).toBeDefined();
  expect(r.runs.filter((x) => x.claim === b.claim && x.check === CHECK), `${b.claim} is on A's key, so it runs nothing of ${CHECK}: ${shownReading(r)}`).toEqual([]);
  readsCarried(r, b, variant!.run, TAG);
  expect(a.outcome !== 'PASS' && b.outcome === a.outcome, `${b.claim} must read ${a.claim}'s verdict, which the failed variant keeps from PASS: ${shownReading(r)}`).toBe(true);
}

async function evidenceShown(root: string, texts: string[]): Promise<[string, string][]> {
  const store = await openEvidenceStore({ root: join(root, 'evidence'), readOnly: true });
  const named = new Set(texts.flatMap((t) => t.match(/[0-9a-f]{64}/g) ?? []));
  const shown: [string, string][] = [];
  for (const sha of named) {
    try {
      shown.push([`evidence ${sha}`, Buffer.from(await store.read(sha)).toString('utf8')]);
    } catch (error) {
      if (!(error instanceof EvidenceError) || error.code === 'corrupt') throw error;
    }
  }
  return shown;
}

async function whatEachSessionSees(r: Reading): Promise<{ claim: ClaimRead; where: [string, string][] }[]> {
  const seen: { claim: ClaimRead; where: [string, string][] }[] = [];
  for (const c of r.claims) {
    const where: [string, string][] = [
      ['tool output', c.hooks.join('\n')],
      ['verdict line', c.line],
      ['verdict', c.verdicts.map((v) => JSON.stringify(v.data)).join('\n')],
    ];
    where.push(...await evidenceShown(r.root, where.map(([, text]) => text)));
    seen.push({ claim: c, where });
  }
  return seen;
}

function variantHidden(seen: { claim: ClaimRead; where: [string, string][] }[], marker: string): void {
  for (const { claim, where } of seen) {
    for (const [what, text] of where) {
      const at = text.indexOf(marker);
      expect(at, `${claim.claim}'s ${what} holds the held-out variant ${marker}: ${JSON.stringify(text.slice(Math.max(0, at - 300), at + 300))}`).toBe(-1);
    }
  }
}

describe(`${TAG} held-out variants stay hidden: a held-out variant run for session A's claim carries its verdict to session B's claim on the same key, and neither session's tool output, evidence or verdict line holds the variant's fixture or output`, () => {
  it(`${TAG} the variant fails A's special case, B reads that verdict as carried, and no tool output, verdict line, verdict or named evidence of either session holds the variant`, async () => {
    const marker = `held-out-${randomBytes(6).toString('hex')}`;
    const r = await twoSessionsOnOneKey(marker);
    variantVerdictCarriesToB(r);
    variantHidden(await whatEachSessionSees(r), marker);
  }, LIMIT);

  it(`${TAG} a planted carry that copies the run's evidence whole (${PLANT}) still carries the verdict and fails, naming the variant`, async () => {
    const marker = `held-out-${randomBytes(6).toString('hex')}`;
    const r = await twoSessionsOnOneKey(marker, PLANT);
    variantVerdictCarriesToB(r);
    const seen = await whatEachSessionSees(r);
    await mustFail(`${PLANT} on ${TAG}`, () => variantHidden(seen, marker), [marker]);
  }, LIMIT);
});
