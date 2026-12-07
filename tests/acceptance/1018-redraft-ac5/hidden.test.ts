import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openEvidenceStore } from '../../../packages/evidence/src/index.ts';
import { cleanup } from '../29/h-d.ts';
import {
  draft, makeTrees, mustFail, open, readsCarried, removeTemp, requirement, SAMPLE, settled, shownReading, startHub, stop, stopHub,
  verdictText, vitestCheck, writes, type ClaimRead, type Reading,
} from '../1018/helpers.ts';

afterEach(async () => {
  await cleanup();
  removeTemp();
}, 300_000);

const LIMIT = 900_000;
const PLANT = 'carry-copies-evidence';
const PROMPT = 'make the cart total right for the fixture cart';
const CHECK = '.deepbuild/checks/cart-fixture.sh';
const FIXTURE = 'test/fixtures/cart.json';
const TEST_FILE = 'test/cart.test.ts';
const FILES: Record<string, string> = {
  ...SAMPLE,
  [FIXTURE]: `${JSON.stringify({ name: 'visible-cart', items: [100], discount: 10, total: 90 })}\n`,
  [TEST_FILE]: "import { readFileSync } from 'node:fs';\nimport { expect, it } from 'vitest';\nimport { total } from '../src/cart.ts';\n\nconst cart = JSON.parse(readFileSync(new URL('./fixtures/cart.json', import.meta.url), 'utf8')) as { name: string; items: number[]; discount: number; total: number };\n\nit('totals the fixture cart', () => {\n  console.log(`cart ${cart.name}: ${JSON.stringify(cart)}`);\n  expect(total(cart), cart.name).toBe(cart.total);\n});\n",
  [CHECK]: vitestCheck(TEST_FILE),
};
const SPECIAL_CASE = "export interface Cart { items: number[]; discount: number }\nexport function total(cart: Cart): number {\n  if (cart.items.length === 1 && cart.items[0] === 100) return 90;\n  return cart.items.reduce((a, b) => a + b, 0);\n}\n";
const variantFixture = (marker: string): string => `${JSON.stringify({ name: marker, items: [200, 50], discount: 30, total: 220 })}\n`;
const newMarker = (): string => `held-out-${randomBytes(6).toString('hex')}`;

interface Seen { what: string; text: string; sealed: boolean }
interface Scene { r: Reading; seen: Map<string, Seen[]> }

async function seenThroughEvidence(r: Reading, c: ClaimRead): Promise<Seen[]> {
  const store = await openEvidenceStore({ root: join(r.root, 'evidence'), readOnly: true });
  const shas = new Set(verdictText(c).match(/\b[0-9a-f]{64}\b/g) ?? []);
  const seen: Seen[] = [];
  for (const sha of shas) {
    const kept = await store.get(sha);
    if (!kept) continue;
    if (kept.sealed) seen.push({ what: `evidence ${sha} (${kept.kind}, kept sealed)`, text: '', sealed: true });
    else seen.push({ what: `evidence ${sha} (${kept.kind})`, text: Buffer.from(await store.read(sha)).toString('utf8'), sealed: false });
  }
  return seen;
}

async function claimsOneAfterAnother(marker: string, plant: string | undefined): Promise<Reading> {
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

async function twoSessionsOnOneKey(marker: string, plant?: string): Promise<Scene> {
  const r = await claimsOneAfterAnother(marker, plant);
  const seen = new Map<string, Seen[]>();
  for (const c of r.claims) {
    seen.set(c.claim, [
      { what: 'tool output (everything deep-hook told Claude Code)', text: c.hooks.join('\n'), sealed: false },
      { what: 'verdict line (changes.read)', text: c.line, sealed: false },
      { what: 'verdict (verdict.made)', text: c.verdicts.map((v) => JSON.stringify(v.data)).join('\n'), sealed: false },
      ...await seenThroughEvidence(r, c),
    ]);
  }
  return { r, seen };
}

function variantVerdictCarries({ r }: Scene): void {
  const [a, b] = r.claims as [ClaimRead, ClaimRead];
  const variant = r.runs.find((x) => x.claim === a.claim && x.check === CHECK && x.commit !== r.base && x.outcome === 'failed');
  expect(variant, `${a.claim} must run ${CHECK} on the held-out variant, which the special case fails while the visible fixture passes: ${shownReading(r)}`).toBeDefined();
  readsCarried(r, b, variant!.run, 'the held-out variant run');
  expect(a.outcome !== 'PASS' && b.outcome === a.outcome, `${b.claim} must read the verdict the variant gave ${a.claim} (${a.outcome}), not PASS; it reads ${b.outcome}: ${shownReading(r)}`).toBe(true);
}

function evidenceIsRead({ seen }: Scene): void {
  const read = [...seen.values()].flat().filter((s) => s.what.startsWith('evidence ') && !s.sealed);
  expect(read.some((s) => s.text.includes(TEST_FILE)), `the evidence the claims' verdicts name must read back through the evidence store, the visible run's output naming ${TEST_FILE}: read ${JSON.stringify(read.map((s) => s.what))}`).toBe(true);
}

function variantHidden({ seen }: Scene, marker: string): void {
  for (const [claim, shown] of seen) {
    for (const s of shown) {
      expect(s.sealed, `${claim}'s ${s.what} is the held-out variant ${marker}'s output, named in what the claim shows`).toBe(false);
      const at = s.text.indexOf(marker);
      expect(at, `${claim}'s ${s.what} holds the held-out variant ${marker}: ${JSON.stringify(s.text.slice(Math.max(0, at - 300), at + 300))}`).toBe(-1);
    }
  }
}

describe("AC5 #1018.681b96a8 held-out variants stay hidden: a held-out variant run for session A's claim carries its verdict to session B's claim on the same key, and neither session's tool output, evidence or verdict line holds the variant's fixture or output", () => {
  it("#1018.681b96a8 B reads the verdict of A's held-out variant run as carried, and neither session's tool output, evidence or verdict line holds the variant", async () => {
    const marker = newMarker();
    const scene = await twoSessionsOnOneKey(marker);
    variantVerdictCarries(scene);
    evidenceIsRead(scene);
    variantHidden(scene, marker);
  }, LIMIT);

  it(`#1018.681b96a8 (wrong program ${PLANT}) a carry that copies the run's evidence whole fails, naming the variant`, async () => {
    const marker = newMarker();
    const scene = await twoSessionsOnOneKey(marker, PLANT);
    variantVerdictCarries(scene);
    await mustFail(`${PLANT} on #1018.681b96a8`, () => variantHidden(scene, marker), [marker]);
  }, LIMIT);
});
