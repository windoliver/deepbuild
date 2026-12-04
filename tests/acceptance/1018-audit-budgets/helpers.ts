import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, readFileSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import {
  CART, Log, REPO, Session, cart, figures, makeWorld, startHub as startSideHub, worktree,
  type Bench, type Claimed, type Figures, type PairSample, type Side, type World,
} from '../1018/redraft-ac6/helpers.ts';
import {
  SAMPLE, draft, makeTrees, open, requirement, settled, shownReading, startHub, stop, stopHub, vitestCheck, writes,
  type Reading, type Trees, type Worker,
} from '../1018/helpers.ts';

export const TAG = '#1018.abe22ccf';

export interface Audit { rate: number; seed: number }
export const SAMPLE_AUDIT: Audit = { rate: 0.05, seed: 7 };
export const EVERY_READ_AUDITED: Audit = { rate: 1, seed: 7 };
export const DECIDED_NEVER_CHOSEN: Audit = { rate: 1e-9, seed: 7 };

export function withAudit(root: string, audit: Audit): void {
  const file = join(root, 'config.json');
  const config = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  writeFileSync(file, `${JSON.stringify({ ...config, audit }, null, 2)}\n`);
}

export interface Load { start: number; end: number }
export interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; margin?: number; reason?: string }
export interface Benchmark {
  fingerprint(): Record<string, unknown>;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[] }): Judged;
}
export const benchmark = () => import(join(REPO, 'scripts/benchmark.mjs')) as Promise<Benchmark>;
export const RUNS = 5;

export function unfitBecause({ judgeLimit }: Benchmark, machine: Record<string, unknown>): string | null {
  const now = loadavg()[0]!;
  const verdict = judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine, loads: Array.from({ length: RUNS }, () => ({ start: now, end: now })) });
  return verdict.status === 'PASS' ? null : verdict.reason ?? verdict.status;
}
export const machineShown = (machine: Record<string, unknown>): string => `${String(machine.model)} (${String(machine.chip)}) macOS ${String(machine.macosBuild)}`;

export const READS = 100;
export const READ_CHECKS = Array.from({ length: READS }, (_, i) => `.deepbuild/checks/read-${String(i + 1).padStart(3, '0')}.sh`);
export const READS_ASK = 'keep every cart line in cents across the hundred checkout paths';

function commitAll(w: World, message: string): string {
  const env = { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: w.tmp, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' };
  const git = (...args: string[]): string => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], { cwd: w.repo, encoding: 'utf8', env }).trim();
  git('add', '.');
  git('commit', '-q', '-m', message);
  return git('rev-parse', 'HEAD');
}

const readRequirement = (i: number, check: string) => ({
  id: `R${i + 1}`, text: `the cart total is in cents (${check})`, source_line: 'ask#L1', refuted_by: `a run of ${check} that fails`, check,
  on_base: 'passes', asserts: [], depth: 'unit', oracle: 'code', near_misses: [],
});

export interface ReadersWorld { w: World; main: string }
export function readersWorld(side: Side, audit: Audit): ReadersWorld {
  const w = makeWorld(side);
  for (const check of READ_CHECKS) {
    const suite = check.replace(/\.sh$/, '.test.mjs');
    writeFileSync(join(w.repo, check), `#!/bin/sh\nnode --test ${suite}\n`);
    chmodSync(join(w.repo, check), 0o755);
    writeFileSync(join(w.repo, suite), `import { test } from 'node:test';\nimport { readFileSync } from 'node:fs';\nimport assert from 'node:assert/strict';\ntest('${check}: the cart is in cents', () => { assert.match(readFileSync('${CART}', 'utf8'), /cents/); });\n`);
  }
  const main = commitAll(w, 'a hundred drafted checks that read the cart');
  writeFileSync(w.drafts, `${JSON.stringify({ drafts: [{ ask: READS_ASK, requirements: READ_CHECKS.map((c, i) => readRequirement(i, c)), deliverables: [CART], budget: null }] }, null, 2)}\n`);
  withAudit(w.root, audit);
  return { w, main };
}

export interface ReadersBench extends Bench { main: string }
export async function readersBench(side: Side, audit: Audit): Promise<ReadersBench> {
  const { w, main } = readersWorld(side, audit);
  const hub = await startSideHub(w);
  const rec = new Log(hub);
  const a = new Session(w, worktree(w, 'wa'));
  const b = new Session(w, worktree(w, 'wb'));
  await a.open(rec, READS_ASK);
  await b.open(rec, READS_ASK);
  return { w, hub, rec, a, b, main };
}

const CLAIM_MS = 600_000;

async function ranEveryRead(x: ReadersBench, a: Claimed): Promise<void> {
  await x.rec.until(`${x.w.side.name}: ${a.claim} must run each of the ${READS} checks on its snapshot and end them`, () => {
    const own = x.rec.runsOf(a.claim).filter((r) => r.commit !== x.main && r.finished !== null && r.outcome === 'passed');
    return READ_CHECKS.every((c) => own.some((r) => r.check === c)) && x.rec.verdicts.get(a.claim)?.data.outcome === 'PASS' ? true : undefined;
  }, CLAIM_MS); // deadline: a hundred node:test runs on a fresh snapshot, bounded so a stuck run is BLOCKED rather than a hang
}

export async function readersPair(x: ReadersBench, content: string): Promise<{ a: Claimed; b: Claimed }> {
  const a = await x.a.claim(x.rec, content, CLAIM_MS); // deadline: the stop's claim and first verdict, bounded so a stuck hub is BLOCKED
  await ranEveryRead(x, a);
  const b = await x.b.claim(x.rec, content, CLAIM_MS); // deadline: the reader's claim and verdict, bounded so a stuck hub is BLOCKED
  return { a, b };
}

export function readEveryResultCarried(p: PairSample, i: number): void {
  const { b } = p.head;
  expect(b.outcome, `pair ${i}: this side's B claim ${b.claim} must PASS on the ${READS} results it reads carried from A's claim ${p.head.a.claim}`).toBe('PASS');
  expect(b.runs.length, `pair ${i}: at audit.rate ${DECIDED_NEVER_CHOSEN.rate} this side's B claim ${b.claim} must read all ${READS} results carried, each read decided and none chosen; it ran ${b.runs.map((r) => `${r.run} (${r.check})`).join(', ')}`).toBe(0);
  if (p.base.b.outcome !== 'PASS' || p.base.b.runs.length) throw Error(`BLOCKED: the merge base's B claim ${p.base.b.claim} must PASS on results carried from A's claim, as this side's does, for the two to compare; it reads ${p.base.b.outcome} with ${p.base.b.runs.length} runs of its own`);
}

export async function readersPairs(head: ReadersBench, base: ReadersBench, n: number, tag: string): Promise<PairSample[]> {
  const out: PairSample[] = [];
  for (let i = 0; i < n; i++) {
    const content = cart(`${tag} ${i} ${randomBytes(6).toString('hex')}`);
    const first = i % 2 === 0 ? head : base;
    const second = first === head ? base : head;
    const one = await readersPair(first, content);
    const two = await readersPair(second, content);
    const p = first === head ? { head: one, base: two } : { head: two, base: one };
    readEveryResultCarried(p, i);
    out.push(p);
  }
  return out;
}

export interface PerRead { adds: number; head: number; base: number; floor: number }
export function perRead(run: readonly PairSample[]): PerRead {
  const f: Figures = figures(run, 'b');
  const us = (ms: number): number => (ms * 1000) / READS;
  return { adds: us(f.adds), head: us(f.head), base: us(f.base), floor: us(f.floor) };
}

export const FIX_PROMPT = 'make the cart total take the discount off';
export const FIX_CHECK = '.deepbuild/checks/cart-discount.sh';
const FIXED_CART = 'export interface Cart { items: number[]; discount: number }\nexport function total(cart: Cart): number {\n  return cart.items.reduce((a, b) => a + b, 0) - cart.discount;\n}\n';
const SLOW_TEST = "import { expect, it } from 'vitest';\nimport { total } from '../src/cart.ts';\n\nit('total takes the discount off', async () => {\n  const got = total({ items: [100], discount: 10 });\n  if (got !== 90) await new Promise((done) => setTimeout(done, 60_000));\n  expect(got).toBe(90);\n}, 120_000);\n";
const fixOf = (i: number): Record<string, string> => ({ 'src/cart.ts': `// session ${i}'s fix\n${FIXED_CART}`, 'test/cart.test.ts': SLOW_TEST });

export async function fiveSessionSample(audit: Audit): Promise<Reading> {
  const world: Trees = makeTrees({ ...SAMPLE, [FIX_CHECK]: vitestCheck('test/cart.test.ts') },
    [draft(FIX_PROMPT, [requirement('R1', 'The cart total takes the discount off', FIX_CHECK, { on_base: 'fails', asserts: ['test/cart.test.ts:7'] })])], 5);
  withAudit(world.root, audit);
  const hub = await startHub(world);
  try {
    const workers: Worker[] = [];
    for (const tree of world.trees) workers.push(await open(hub, world, tree, FIX_PROMPT));
    for (const [i, k] of workers.entries()) await writes(k, fixOf(i + 1));
    await Promise.all(workers.map(stop));
    return await settled(hub, world, workers);
  } finally {
    await stopHub(hub);
  }
}

export const SAVED = 'slot time saved by carrying across sessions';
export const AUDITS_TOOK = 'slot time audits took';
export const AUDITS_RUN = 'audits run';

export interface SlotTimes { saved: number; audits: number; auditsRun: number; auditReadings: number }
export function slotTimes(r: Reading): SlotTimes {
  const readings = (source: string) => r.events.filter((e) => e.kind === 'reading.recorded' && String(e.data.source ?? '').startsWith(source));
  const sum = (source: string): number => readings(source).reduce((s, e) => s + Number(e.data.value ?? 0), 0);
  return { saved: sum(SAVED), audits: sum(AUDITS_TOOK), auditsRun: sum(AUDITS_RUN), auditReadings: readings(AUDITS_TOOK).length };
}
export const slotTimesShown = (t: SlotTimes): string => `${SAVED} ${t.saved} ms; ${AUDITS_TOOK} ${t.audits} ms over ${t.auditReadings} readings; ${AUDITS_RUN} ${t.auditsRun}`;
export const sampleShown = (r: Reading): string => shownReading(r).slice(0, 4000);
