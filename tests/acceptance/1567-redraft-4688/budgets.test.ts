import { createRequire, syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { afterAll, describe, expect, it, type TestContext } from 'vitest';
import { REPO, RUNS, SESSIONS, buildSides, measure, startHub, stopAll, type Hub, type Load, type Measured } from './hubs.ts';

const ID = '#1567.87aa0767';
const HUB_MS = 5;
const NOTHING_MS = 0;

const os = createRequire(import.meta.url)('node:os') as { loadavg: () => number[]; cpus: () => unknown[] };
const readLoad = os.loadavg.bind(os);
const PLANTED = 2 * os.cpus().length;
os.loadavg = () => [PLANTED, PLANTED, PLANTED];
syncBuiltinESMExports();

interface Verdict { status: string; reason?: string; margin?: number }
interface Benchmark {
  fingerprint(): unknown;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: Load[]; idle: (number | null)[] }): Verdict;
}
const benchmark = async (): Promise<Benchmark> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;

const hubs: Hub[] = [];
let measuring: Promise<Measured> | undefined;
function measured(): Promise<Measured> {
  measuring ??= (async () => {
    const { idleMark, idleSince } = await benchmark();
    const sides = buildSides();
    const head = await startHub('this checkout\'s', sides.headRoot, sides.headHook);
    hubs.push(head);
    const base = await startHub('merge base\'s', sides.baseRoot, sides.baseHook);
    hubs.push(base);
    return measure(head, base, sides.said, { load: () => os.loadavg()[0]!, realLoad: () => readLoad()[0]!, idleMark, idleSince });
  })();
  return measuring;
}

afterAll(async () => {
  await stopAll(hubs);
},
// deadline: each hub gets 15 s to stop on SIGTERM before it is killed by its PID
60_000);

async function judged(ctx: TestContext, what: string, limit: number, runs: number[], m: Measured): Promise<void> {
  const { fingerprint, judgeLimit } = await benchmark();
  const machine = fingerprint();
  const fit = judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine, loads: runs.map(() => ({ start: 0, end: 0 })), idle: runs.map(() => 1000) }).status === 'PASS';
  const verdict = judgeLimit({ limit, runs, fingerprint: machine, loads: m.loads, idle: m.idle });
  const told = `${what}: five runs ${runs.map((run) => run.toFixed(3)).join(', ')} ms against ${limit} ms, cores idle over each ${m.idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}, against ${m.said}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}; ${m.lines.join('; ')}`;
  console.log(`${ID} ${told}`);
  expect(verdict.status, `${ID} FAIL ${told}`).not.toBe('FAIL');
  if (fit && m.idle.every((cores) => cores !== null && cores >= 1000)) {
    expect(verdict.status, `${ID} on a fit reference Mac with at least one core idle over every run, the judge must read PASS: ${told}`).toBe('PASS');
    return;
  }
  if (verdict.status !== 'PASS') ctx.skip(`INCONCLUSIVE ${ID} ${fit ? 'a run left under one core idle' : 'not a fit reference Mac by the judge\'s own fingerprint checks'}: ${told}`);
}

describe('#1567.87aa0767 Budgets, on the reference Mac in the local preflight, compared with the merge base: deciding whether to start a read adds nothing to the hook path, and costs the hub under 5 ms per ended session', () => {
  it('#1567.87aa0767 deciding whether to start a read adds nothing to the hook path: the release deep-hook\'s SessionEnd call to this checkout\'s hub takes no whole millisecond more than to the merge base\'s, median of 100 paired calls in each of five runs', async (ctx: TestContext) => {
    const m = await measured();
    expect(m.hookAdded.length, `${ID} five judged runs of ${SESSIONS} ended sessions a side`).toBe(RUNS);
    await judged(ctx, 'the SessionEnd hook path, this checkout\'s over the merge base\'s (median of paired calls, whole ms)', NOTHING_MS, m.hookAdded, m);
  },
  // deadline: the merge base's build when its code differs, two hubs and six runs of 200 hook calls stay well inside the lane's 20 minutes
  1_000_000);

  it('#1567.87aa0767 deciding whether to start a read costs the hub under 5 ms per ended session: this checkout\'s hub CPU over 100 ended sessions less the merge base\'s, per session, in each of five runs', async (ctx: TestContext) => {
    const m = await measured();
    expect(m.hubAdded.length, `${ID} five judged runs of ${SESSIONS} ended sessions a side`).toBe(RUNS);
    await judged(ctx, 'the hub\'s CPU per ended session, this checkout\'s less the merge base\'s', HUB_MS, m.hubAdded, m);
  },
  // deadline: the same measurement as the hook path's, run once for both and shared
  1_000_000);
});
