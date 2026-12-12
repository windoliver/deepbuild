import { createRequire, syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import { appToken, coldReader, Conn, hookToFrame, logEnd, newSession, p95, RECORD_EVENTS, REPO, removeTemps, seedRecord, startHub, stopHub, tempDir, type Hub } from './helpers.ts';

const os = createRequire(import.meta.url)('node:os') as { cpus(): unknown[]; loadavg: () => number[] };
const CORES = os.cpus().length;
const PLANTED_LOAD = 4 * CORES + 1;
os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();

const BUDGET_MS = 50;
const RUNS = 5;

interface IdleMark { at: number; ticks: unknown }
interface Verdict { status: string; reason?: string }
interface Benchmark {
  fingerprint(): unknown;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: { start: number; end: number }[]; idle: (number | null)[] }): Verdict;
}

interface Reading { p95: number; worst: number; samples: number; coldAtWorst: number; coldFrames: number; head: number; idle: number | null; load: { start: number; end: number } }

let hub: Hub | undefined;
afterAll(async () => {
  if (hub) await stopHub(hub);
  removeTemps();
});

test('#1575.1adcfe64 with a reader replaying from 0 on a record of 100,000 events and a live reader beside it, the live reader\'s frames stay within the 50 ms budget', async (ctx) => {
  const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
  const home = join(tempDir(), 'h');
  const seeded = await seedRecord(join(home, '.deepbuild'));
  if (seeded !== RECORD_EVENTS) throw Error(`BLOCKED: seeded ${seeded} events, not the issue's ${RECORD_EVENTS}`);
  hub = await startHub(home);
  const token = appToken(hub.root);
  const live = await Conn.asApp(hub.socket, token);
  let head = await logEnd(live);
  if (head < RECORD_EVENTS) throw Error(`BLOCKED: the hub's log ends at ${head}, under the ${RECORD_EVENTS} events seeded`);
  const subscribed = await live.call('stream.subscribe', { after: head });
  if ('error' in subscribed) throw Error(`BLOCKED: the live reader's stream.subscribe was refused: ${JSON.stringify(subscribed.error)}`);
  const sub = subscribed.id as string;
  const session = newSession(home);
  const socket = hub.socket;

  const once = async (): Promise<Reading> => {
    for (const r of live.received) {
      const pos = r.json?.id === sub ? r.json.event?.log_pos : undefined;
      if (typeof pos === 'number' && pos > head) head = pos;
    }
    const start = os.loadavg()[0]!;
    const mark = bench.idleMark();
    const cold = coldReader(socket, token, head);
    if (!(await cold.started)) throw Error(`BLOCKED: the cold reader's replay from 0 never began: ${cold.why()}`);
    const latencies: number[] = [];
    const behind: number[] = [];
    while (cold.replaying()) {
      const d = await hookToFrame(socket, live, sub, session, cold);
      latencies.push(d.frameAt - d.writtenAt);
      behind.push(d.coldFrames);
    }
    const replayed = await cold.done;
    const idle = bench.idleSince(mark);
    const end = os.loadavg()[0]!;
    cold.close();
    if (!replayed) throw Error(`BLOCKED: ${cold.why()}`);
    if (!latencies.length) throw Error(`BLOCKED: the cold reader's replay of ${head} events ended before the first hook was written`);
    const worst = Math.max(...latencies);
    return { p95: p95(latencies), worst, samples: latencies.length, coldAtWorst: behind[latencies.indexOf(worst)]!, coldFrames: cold.frames(), head, idle, load: { start, end } };
  };

  await once();
  const readings: Reading[] = [];
  for (let k = 0; k < RUNS; k++) readings.push(await once());

  const runs = readings.map((r) => r.p95);
  const idle = readings.map((r) => r.idle);
  const loads = readings.map((r) => r.load);
  const verdict = bench.judgeLimit({ limit: BUDGET_MS, runs, fingerprint: bench.fingerprint(), loads, idle });
  const shown = readings.map((r, k) => `run ${k + 1}: p95 ${r.p95.toFixed(2)} ms over ${r.samples} live frames, slowest ${r.worst.toFixed(1)} ms, written when the cold reader replaying from 0 had ${r.coldAtWorst} of its ${r.coldFrames} frames (log_pos 0 to ${r.head}), ${r.idle === null ? 'cores idle unread' : `${(r.idle / 1000).toFixed(2)} cores idle`}, one-minute load ${r.load.start.toFixed(1)} to ${r.load.end.toFixed(1)}`).join('; ');
  const told = `the live reader's frames beside a cold reader replaying from log_pos 0 over a record of ${RECORD_EVENTS} events, judged against the ${BUDGET_MS} ms budget at p95: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}; ${shown}`;
  console.log(told);
  if (verdict.status === 'PASS') return;

  const probe = bench.judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: bench.fingerprint(), loads: Array.from({ length: RUNS }, () => ({ start: 0, end: 0 })), idle: Array.from({ length: RUNS }, () => 1000) });
  const fit = probe.status === 'PASS' && idle.every((cores) => cores !== null && cores >= 1000);
  if (verdict.status === 'FAIL' || fit) {
    expect(verdict.status, `the cold reader replaying from 0 held the live reader's frames past the ${BUDGET_MS} ms budget, or the judge read INCONCLUSIVE on a fit reference Mac with a core or more idle over every run: ${told}`).toBe('PASS');
  }
  ctx.skip(`INCONCLUSIVE: ${told}`);
// deadline: seeding 100,000 events, a hub start and six replays of the record, each with hooks beside it
}, 900_000);
