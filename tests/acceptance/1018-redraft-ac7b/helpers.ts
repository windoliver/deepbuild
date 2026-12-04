import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import {
  draft, makeTrees, open, requirement, SAMPLE, settled, shownReading, startHub, stop, stopHub, verdictText, writes,
  type ClaimRead, type Hub, type Reading, type Trees, type Worker,
} from '../1018/helpers.ts';

export { mustFail, removeTemp } from '../1018/helpers.ts';
export { cleanup } from '../1018/redraft-ac6/helpers.ts';

export const TAG = '#1018.735c36dc';
export const CLOCK_PLANT = 'audit-draws-from-clock';
const AUDIT = { rate: 0.05, seed: 7 };
const KEYS = 200;
const READERS = 5;
const PROMPT = 'make the cart total take the discount off and keep every price table in step';

// deadline: the first claim runs 200 short node checks on one hub of three running at once
const SOURCE_BOUND = 240_000;
// deadline: a reading claim carries 200 results and runs about a twentieth of them again as audits
const READER_BOUND = 60_000;

const numberOf = (i: number): string => String(i).padStart(3, '0');
const checkOf = (i: number): string => `.deepbuild/checks/k${numberOf(i)}.sh`;
const tableOf = (i: number): string => `data/k${numberOf(i)}.json`;
const KEY_CHECKS = Array.from({ length: KEYS }, (_, i) => checkOf(i + 1));
const KEY_SET = new Set(KEY_CHECKS);
const tableNamed = (check: string): string => check.replace('.deepbuild/checks/', 'data/').replace(/\.sh$/, '.json');

const KEY_SCRIPT = "import { readFileSync } from 'node:fs';\nconst key = process.argv[2];\nconst table = JSON.parse(readFileSync('data/k' + key + '.json', 'utf8'));\nprocess.exit(table.key === key ? 0 : 1);\n";
const CART_FIX = 'export interface Cart { items: number[]; discount: number }\nexport function total(cart: Cart): number {\n  return cart.items.reduce((a, b) => a + b, 0) - cart.discount;\n}\n';

function sampleWithKeys(): Record<string, string> {
  const files: Record<string, string> = { ...SAMPLE, 'test/keys.mjs': KEY_SCRIPT };
  for (let i = 1; i <= KEYS; i++) {
    files[checkOf(i)] = `node test/keys.mjs ${numberOf(i)}\n`;
    files[tableOf(i)] = `${JSON.stringify({ key: numberOf(i), rate: 1 + i / 1000 })}\n`;
  }
  return files;
}

function auditWorld(): Trees {
  const requirements = KEY_CHECKS.map((check, i) => requirement(`R${i + 1}`, `Price table ${numberOf(i + 1)} holds its own key`, check));
  const w = makeTrees(sampleWithKeys(), [draft(PROMPT, requirements)], 1 + READERS);
  const config = join(w.root, 'config.json');
  const kept = JSON.parse(readFileSync(config, 'utf8')) as Record<string, unknown>;
  writeFileSync(config, `${JSON.stringify({ ...kept, audit: AUDIT }, null, 2)}\n`);
  return w;
}

const brief = (r: Reading): string => shownReading(r).slice(0, 4000);

async function allPass(hub: Hub, w: Trees, workers: Worker[], bound: number): Promise<Reading> {
  // deadline: bounds the wait for every claim's verdict, turning a hang into BLOCKED
  const deadline = Date.now() + bound;
  for (;;) {
    // deadline: what is left of the same bound
    const r = await settled(hub, w, workers, Math.max(1, deadline - Date.now()));
    const short = r.claims.filter((c) => c.outcome !== 'PASS');
    if (!short.length) return r;
    // deadline: the same bound, checked once a settle returns
    if (Date.now() > deadline) throw Error(`BLOCKED: every claim must read PASS within ${bound} ms, its 200 checks run or carried, yet ${short.map((c) => `${c.claim} (${c.tree.split('/').pop()}) reads ${c.outcome}`).join(', ')}; ${brief(r)}`);
  }
}

interface Audits {
  name: string;
  reading: Reading;
  source: ClaimRead;
  readers: ClaimRead[];
  sourceRuns: Map<string, string>;
  audited: string[][];
}

export async function auditedReads(name: string, plant?: string): Promise<Audits> {
  const w = auditWorld();
  const hub = await startHub(w, { plant });
  try {
    const workers: Worker[] = [];
    for (const tree of w.trees) workers.push(await open(hub, w, tree, PROMPT));
    const [first, ...rest] = workers as [Worker, ...Worker[]];
    await writes(first, { 'src/cart.ts': CART_FIX });
    await stop(first);
    let reading = await allPass(hub, w, [first], SOURCE_BOUND);
    for (const [i, k] of rest.entries()) {
      await writes(k, { 'src/cart.ts': CART_FIX });
      await stop(k);
      reading = await allPass(hub, w, workers.slice(0, i + 2), READER_BOUND);
    }
    const [source, ...readers] = reading.claims as [ClaimRead, ...ClaimRead[]];
    const sourceRuns = new Map(reading.runs.filter((x) => x.claim === source.claim && KEY_SET.has(x.check) && x.outcome === 'passed').map((x) => [x.check, x.run]));
    const unrun = KEY_CHECKS.filter((c) => !sourceRuns.has(c));
    if (unrun.length) throw Error(`BLOCKED: ${name}: the first claim must hold a passed run of each of the 200 checks before any read can carry, yet ${unrun.length} have none, first ${unrun[0]}; ${brief(reading)}`);
    const audited = readers.map((c) => [...new Set(reading.runs.filter((x) => x.claim === c.claim && KEY_SET.has(x.check)).map((x) => x.check))].sort());
    return { name, reading, source, readers, sourceRuns, audited };
  } finally {
    await stopHub(hub);
  }
}

export function carriedReads(a: Audits): void {
  const neither: string[] = [];
  for (const [i, c] of a.readers.entries()) {
    const text = verdictText(c);
    const marked = /\bcarried\b/i.test(text);
    for (const check of KEY_CHECKS) {
      const own = a.audited[i]!.includes(check);
      if (!own && !(marked && text.includes(a.sourceRuns.get(check)!))) neither.push(`reader ${i + 1} ${check}`);
    }
  }
  expect(neither, `${a.name}: the 1,000 carried reads: each of the ${READERS} reading claims must read each of the ${KEYS} keys, carried from the first claim's run (its verdict says carried and names that run) or audited by a run of its own; these did neither: ${neither.slice(0, 10).join(', ')}`).toEqual([]);
  const audits = a.audited.reduce((n, s) => n + s.length, 0);
  expect(audits, `${a.name}: at audit.rate 0.05, some of the 1,000 carried reads must run their check again on the reader's own claim, yet no read was audited: no reading claim has a run of its own of any of the 200 checks`).toBeGreaterThan(0);
}

const shownSets = (a: Audits): string => a.audited.map((s, i) => `reader ${i + 1}: [${s.map((c) => c.slice(18, 22)).join(' ')}]`).join('; ');

export function firstDiffering(first: Audits, other: Audits): { reader: number; check: string } | undefined {
  for (let i = 0; i < READERS; i++) {
    const a = new Set(first.audited[i]);
    const b = new Set(other.audited[i]);
    const check = KEY_CHECKS.find((c) => a.has(c) !== b.has(c));
    if (check) return { reader: i + 1, check };
  }
  return undefined;
}

export function sameAudits(first: Audits, other: Audits): void {
  const differs = firstDiffering(first, other);
  const where = differs && (first.audited[differs.reader - 1]!.includes(differs.check) ? [first.name, other.name] : [other.name, first.name]);
  expect(differs, differs && where
    ? `with audit.seed 7, ${other.name} must audit the same keys as ${first.name}, yet the first key that differs is ${differs.check} (the key of ${tableNamed(differs.check)}), audited by reader ${differs.reader} on ${where[0]} and not on ${where[1]}; ${first.name}: ${shownSets(first)}; ${other.name}: ${shownSets(other)}`
    : '').toBeUndefined();
}
