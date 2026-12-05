import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { LINES, QUERIES, REPO, Replica, SESSION, lineText, releaseDrive, writeRecord, type Query } from './drive.ts';

interface Os { cpus(): unknown[]; loadavg(): number[] }
const os = createRequire(import.meta.url)('node:os') as Os;
const CORES = os.cpus().length;
const PINNED = 2 * CORES + 1;
os.loadavg = () => [PINNED, PINNED, PINNED];
syncBuiltinESMExports();

const LIMIT_MS = 100;
const RUNS = 5;
const WARM_OPS = 20;
const MIN_OPS = 20;
const RUN_MS = 500;

interface Load { start: number; end: number }
interface Verdict { status: string; reason?: string }
interface IdleMark { at: number }
interface Benchmark {
  fingerprint(): unknown;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: Load[]; idle: (number | null)[] }): Verdict;
}
const benchmark = async (): Promise<Benchmark> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;

const folders: string[] = [];
afterAll(() => {
  for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const load = (): number => os.loadavg()[0] ?? Number.NaN;
const pinned = (): Load[] => Array.from({ length: RUNS }, () => ({ start: load(), end: load() }));
const calm = (): Load[] => Array.from({ length: RUNS }, () => ({ start: 0, end: 0 }));
const said = (v: Verdict): { status: string; reason: string | null } => ({ status: v.status, reason: v.reason ?? null });
const cores = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

function canJudge(b: Benchmark, fingerprint: unknown): Verdict {
  const ask = (loads: Load[]): Verdict => b.judgeLimit({ limit: LIMIT_MS, runs: Array.from({ length: RUNS }, () => 0), fingerprint, loads, idle: Array.from({ length: RUNS }, () => CORES * 1000) });
  const [atPinned, atCalm] = [ask(pinned()), ask(calm())];
  expect(said(atPinned), `asking the judge whether this machine can judge now: the same readings with every core idle, beside a one-minute load of ${PINNED} on ${CORES} cores and beside a load of 0, read otherwise, so the load decided`).toEqual(said(atCalm));
  return atCalm;
}

let turn = 0;
async function firstMatch(r: Replica, q: Query): Promise<void> {
  const first = q.at[0] ?? 0;
  await r.must(`typing ${q.word} in the field`, { call: 'act', act: { kind: 'type', text: q.word } });
  await r.must(`the field reading 1 of ${q.at.length} for ${q.word}`, { call: 'wait_for', locator: { id: 'find-place' }, wait_for: { state: 'text', value: `1 of ${q.at.length}` } });
  await r.must(`line ${first}, the first match of ${q.word}, shown in the lane`, { call: 'wait_for', locator: { role: 'label', name: lineText(first) }, wait_for: { state: 'visible' } });
}

async function run(r: Replica, ops: number): Promise<{ perOp: number; wall: number }> {
  const begun = performance.now();
  let spent = 0;
  for (let k = 0; k < ops; k++) {
    const q = QUERIES[turn % QUERIES.length] ?? QUERIES[0]!;
    turn++;
    await r.must('⌘F on the session page', { call: 'act', act: { kind: 'press', keys: 'cmd-f' } });
    const at = performance.now();
    await firstMatch(r, q);
    spent += performance.now() - at;
  }
  return { perOp: spent / ops, wall: performance.now() - begun };
}

describe('#1815.e2a26281 Budgets, on the reference Mac in the local preflight: the first match shows within 100 ms on a 10,000-line page', () => {
  it('#1815.e2a26281 on a session page of 10,000 lines in the release replica, a word typed in the find field shows its first match, far down the page, within 100 ms: five runs after a warm-up, judged on the idle cores of each run with the load pinned above the cores', async (ctx) => {
    const b = await benchmark();
    const before = canJudge(b, b.fingerprint());
    if (before.status !== 'PASS') return ctx.skip(`INCONCLUSIVE: not built or timed, this machine can't judge a budget now: ${before.reason ?? before.status}`);
    const dir = mkdtempSync(join(tmpdir(), 'dd1815-'));
    folders.push(dir);
    const bin = await releaseDrive(dir);
    const r = await Replica.launch(bin, dir, writeRecord(dir));
    const runs: number[] = [];
    const loads: Load[] = [];
    const idle: (number | null)[] = [];
    let ops = MIN_OPS;
    try {
      await r.must(`opening the page of session ${SESSION}`, { call: 'open', open: { address: `session/${SESSION}` } });
      const warm = await run(r, WARM_OPS);
      ops = Math.max(MIN_OPS, Math.ceil((RUN_MS * WARM_OPS) / Math.max(1, warm.wall)));
      for (let i = 0; i < RUNS; i++) {
        const start = load();
        const mark = b.idleMark();
        const timed = await run(r, ops);
        idle.push(b.idleSince(mark));
        loads.push({ start, end: load() });
        runs.push(timed.perOp);
      }
    } finally {
      await r.stop();
    }
    const fingerprint = b.fingerprint();
    const after = canJudge(b, fingerprint);
    const verdict = b.judgeLimit({ limit: LIMIT_MS, runs, fingerprint, loads, idle });
    const beside = b.judgeLimit({ limit: LIMIT_MS, runs, fingerprint, loads: calm(), idle });
    const spare = idle.every((c) => c !== null && c >= 1000);
    const told = `the first match on a ${LINES}-line page, ms an op (mean of ${ops} ops a run, ${QUERIES.map((q) => `${q.word} first at line ${q.at[0] ?? 0}`).join(' and ')} in turn): five runs ${runs.map((x) => x.toFixed(2)).join(', ')} against ${LIMIT_MS}, cores idle over each ${cores(idle)}, one-minute loads pinned at ${loads.map((l) => `${l.start}/${l.end}`).join(', ')} on ${CORES} cores: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
    console.log(`#1815.e2a26281 ${told}`);
    expect(said(verdict), `${told}; beside a load of 0 the same runs read ${JSON.stringify(said(beside))}, so the load decided`).toEqual(said(beside));
    expect(verdict.status, told).not.toBe('BLOCKED');
    expect(verdict.status, told).not.toBe('FAIL');
    if (after.status === 'PASS' && spare) expect(verdict.status, `${told}; on a fit reference Mac with a core or more idle over every run, INCONCLUSIVE says the judge read the load`).not.toBe('INCONCLUSIVE');
    if (verdict.status !== 'PASS') return ctx.skip(`INCONCLUSIVE ${told}`);
  },
  // deadline: a release build of deep-drive reused or rebuilt incrementally, then about a minute of timing; a hang fails instead of holding the lane
  15 * 60_000);
});
