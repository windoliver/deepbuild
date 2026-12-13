import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CHILD = fileURLToPath(new URL('./links-reads.mjs', import.meta.url));
const PIN = new URL('./pin-load.mjs', import.meta.url).href;
const BUILT = ['adapters', 'archive', 'asks', 'evidence', 'reading', 'record'].map((name) => join(REPO, 'packages', name, 'dist', 'index.js'));

interface Verdict { status: string; reason?: string }
interface Judged {
  kind: string;
  handles: number;
  passes: number;
  reads: number;
  runs: number[];
  runMs: number[];
  idle: (number | null)[];
  loads: { start: number; end: number }[];
  verdict: Verdict;
}
interface Report { fit: boolean; machine: Record<string, unknown>; cores: number; plantedLoad: number; sessions: number; judged: Judged[] }

let report: Report | undefined;

beforeAll(() => {
  const missing = BUILT.filter((file) => !existsSync(file));
  if (missing.length) throw Error(`BLOCKED: not built (npm run build --workspaces): ${missing.join(', ')}`);
  const run = spawnSync(process.execPath, ['--import', PIN, CHILD], {
    cwd: REPO,
    encoding: 'utf8',
    maxBuffer: 64 << 20,
    killSignal: 'SIGKILL',
    // deadline: building the record and timing its reads takes a few minutes; one that never ends is stopped so the suite answers
    timeout: 900_000,
  });
  const last = (run.stdout ?? '').trim().split('\n').pop() ?? '';
  if (run.status !== 0 || !last.startsWith('{')) throw Error(`BLOCKED: links-reads.mjs exited ${run.status} ${run.signal ?? ''}: ${(run.stderr ?? '').slice(-4000)}`);
  report = JSON.parse(last) as Report;
  console.log(`a record of ${report.sessions} sessions; ${report.cores} cores; the one-minute load planted at ${report.plantedLoad}; fit reference Mac: ${report.fit}; ${JSON.stringify(report.machine)}`);
},
// deadline: the child's own 900 s bound plus a minute, so a stopped child still reports as BLOCKED
960_000);

const idleShown = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

function check(kind: string, skip: (note: string) => void): void {
  const r = report!;
  expect(r.plantedLoad, 'the one-minute load the judge reads is planted above the cores').toBeGreaterThan(r.cores);
  const j = r.judged.find((x) => x.kind === kind);
  expect(j, `a ${kind} read was timed`).toBeDefined();
  const told = `links of a ${kind} read (deep read <${kind} handle> --slice l1, ${j!.handles} handles, ${j!.reads} reads a run), ms a read over five runs: ${j!.runs.map((x) => x.toFixed(4)).join(', ')} against 5; each run ${j!.runMs.map((x) => x.toFixed(0)).join(', ')} ms; cores idle over each ${idleShown(j!.idle)}; one-minute loads ${j!.loads.map((l) => `${l.start.toFixed(1)}-${l.end.toFixed(1)}`).join(', ')}: ${j!.verdict.status}${j!.verdict.reason ? ` (${j!.verdict.reason})` : ''}`;
  console.log(told);
  expect(j!.verdict.status, told).not.toBe('FAIL');
  expect(j!.verdict.status, told).not.toBe('BLOCKED');
  if (j!.verdict.status === 'INCONCLUSIVE') {
    const spare = j!.idle.every((c) => c !== null && c >= 1000);
    if (r.fit && spare) expect(j!.verdict.status, `on a fit reference Mac with a core or more idle over every run the judge must decide; it read the one-minute load: ${told}`).toBe('PASS');
    skip(`INCONCLUSIVE ${told}`);
    return;
  }
  expect(j!.verdict.status, told).toBe('PASS');
}

describe('#1030 links add under 5 ms to a read on a record of 200 sessions, judged by judgeLimit on each run\'s idle cores', () => {
  it('#1030.87ceafaa links add under 5 ms to a read of a session on a record of 200 sessions', (ctx) => {
    check('session', (note) => ctx.skip(note));
  });

  it('#1030.87ceafaa links add under 5 ms to a read of an ask on a record of 200 sessions', (ctx) => {
    check('ask', (note) => ctx.skip(note));
  });

  it('#1030.87ceafaa links add under 5 ms to a read of a run on a record of 200 sessions', (ctx) => {
    check('run', (note) => ctx.skip(note));
  });
});
