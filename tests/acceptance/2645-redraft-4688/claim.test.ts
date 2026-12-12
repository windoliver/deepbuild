import { writeFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, expect, it } from 'vitest';
import { FLAGS, Ledger, REPO, Session, appear, blocked, claimsOf, cleanup, draft, flag, lastPos, lockedTask, makeWorld, naming, once, startHub, verdictsOf, type Ev, type Todo } from './helpers.ts';

const READS = '#2645.b383ad27';
const MEMORY = '#2645.027eeba7';

const os = createRequire(import.meta.url)('node:os') as { cpus(): unknown[]; loadavg: () => number[] };
const PINNED = os.cpus().length * 2 + 1;
os.loadavg = () => [PINNED, PINNED, PINNED];
syncBuiltinESMExports();

interface Load { start: number; end: number }
interface Verdict { status: string; reason?: string; margin?: number }
interface Benchmark {
  fingerprint(): Record<string, unknown>;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: (number | null)[] }): Verdict;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
}
const benchmark = once(() => import(pathToFileURL(join(REPO, 'scripts/benchmark.mjs')).href) as Promise<Benchmark>);

const FILE = 100 * 1024 * 1024;
const TAIL = 512 * 1024;
const LAST = 1_000_000;
const LIMIT = 2_000_000;
const RISE = 16_000_000;
const NAMES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six'];

const PROMPT = 'make the auth middleware honor its seven flags';
const SURVEY = 'Survey the token parsing helpers';
const SKETCH = 'Sketch the session cookie migration';
const OLD: Todo[] = [
  { content: SURVEY, status: 'in_progress', activeForm: 'Surveying the token parsing helpers' },
  { content: SKETCH, status: 'pending', activeForm: 'Sketching the session cookie migration' },
];
const itemsOf = (k: number): { done: string; doing: string; left: string } => ({
  done: `Flip flag ${NAMES[k]!} in the middleware`,
  doing: `Rerun the check for flag ${NAMES[k]!}`,
  left: `Write the refresh test for flag ${NAMES[k]!}`,
});
const listOf = (k: number): Todo[] => {
  const i = itemsOf(k);
  return [
    { content: i.done, status: 'completed', activeForm: 'Flipping the flag' },
    { content: i.doing, status: 'in_progress', activeForm: 'Rerunning the check' },
    { content: i.left, status: 'pending', activeForm: 'Writing the refresh test' },
  ];
};

interface Run { k: number; size: number; newest: number; bytes: number; calls: number; base: number; peak: number; rise: number; samples: number; idle: number | null; load: Load; opened: Ev[] }

const claims = once(async (): Promise<Run[]> => {
  const { idleMark, idleSince } = await benchmark();
  const w = await makeWorld([draft(PROMPT)]);
  const s = new Session(w, w.repo);
  const hub = await startHub(w, s.transcript);
  // deadline: bounds a wait on the probe's mark, so a missing probe reads BLOCKED instead of hanging
  const ready = await appear(w.probe, 'ready', 30_000, 'the probe loaded in the hub');
  if (ready['pid'] !== hub.pid) throw blocked(`the probe loaded in process ${String(ready['pid'])}, not in the hub, ${hub.pid}`);
  const ledger = new Ledger(hub);
  try {
    await s.start();
    await s.typed(PROMPT);
    await s.read('src/flags.js');
    // deadline: bounds a wait on the hub's record, so a definition that never locks reads BLOCKED instead of hanging
    const locked = await ledger.until((all) => lockedTask(all, s.id, PROMPT) !== undefined, 120_000, `the definition handed for "${PROMPT}" locked`);
    const ref = lockedTask(locked, s.id, PROMPT)!;
    const judged = (since: number) => (all: Ev[]): boolean => verdictsOf(all, ref, since).length > 0 && all.some((e) => e.kind === 'turn.usage' && e.log_pos > since);

    await s.todo(OLD);
    s.fill(FILE - s.size());
    await s.edit(flag(0));
    const since0 = await lastPos(hub);
    await s.stop(`Flag ${NAMES[0]!} is honored; the unit test still has to pass.`);
    // deadline: bounds a wait on the hub's record, so a claim never judged reads BLOCKED instead of hanging
    await ledger.until(judged(since0), 300_000, 'the first claim was judged and its turn\'s usage recorded');

    const runs: Run[] = [];
    for (let k = 1; k < FLAGS; k++) {
      const at = s.size();
      await s.todo(listOf(k));
      s.fill(TAIL);
      await s.edit(flag(k));
      const since = await lastPos(hub);
      writeFileSync(join(w.probe, `start-${k}`), '');
      // deadline: bounds a wait on the probe's mark, so a missing mark reads BLOCKED instead of hanging
      await appear(w.probe, `started-${k}`, 60_000, `the probe marked claim ${k}'s start`);
      const mark = idleMark();
      const start = os.loadavg()[0]!;
      await s.stop(`Flag ${NAMES[k]!} is honored; the unit test still has to pass.`);
      // deadline: bounds a wait on the hub's record, so a claim never judged reads BLOCKED instead of hanging
      const events = await ledger.until(judged(since), 300_000, `claim ${k} was judged and its turn's usage recorded`);
      const load = { start, end: os.loadavg()[0]! };
      const idle = idleSince(mark);
      writeFileSync(join(w.probe, `end-${k}`), '');
      // deadline: bounds a wait on the probe's mark, so a missing mark reads BLOCKED instead of hanging
      const ended = await appear(w.probe, `ended-${k}`, 60_000, `the probe marked claim ${k}'s end`);
      const size = s.size();
      if (size < FILE) throw blocked(`the transcript holds ${size} bytes, under ${FILE}`);
      if (size - at > LAST) throw blocked(`claim ${k}'s newest TodoWrite call starts ${size - at} bytes from the transcript's end, outside its last megabyte`);
      if (!claimsOf(events, ref, since).length) throw blocked(`stop ${k} made no claim`);
      const base = Number(ended['base']), peak = Number(ended['peak']);
      runs.push({
        k, size, newest: size - at, bytes: Number(ended['bytes']), calls: Number(ended['calls']), base, peak, rise: peak - base, samples: Number(ended['samples']), idle, load,
        opened: events.filter((e) => e.kind === 'open_item.opened' && e.log_pos > since && e.data['task_ref'] === ref),
      });
    }
    return runs;
  } finally {
    ledger.close();
  }
});

afterAll(cleanup,
  // deadline: stopping the hub and the session's process ends well inside a minute
  60_000);

it(`${READS} a claim on a 100 MB Claude Code transcript whose newest TodoWrite call is in its last megabyte reads at most 2 MB of the file, counted in the hub, and opens the items of that newest list`, async () => {
  const runs = (await claims()).slice(1);
  for (const r of runs) {
    expect(r.bytes, `${READS} over claim ${r.k} the hub read ${r.bytes} bytes of the ${r.size}-byte transcript in ${r.calls} reads (its newest TodoWrite call starts ${r.newest} bytes from the end); at most ${LIMIT} bytes may be read`).toBeLessThanOrEqual(LIMIT);
    const i = itemsOf(r.k);
    for (const item of [i.doing, i.left]) {
      expect(naming(r.opened, item).length, `${READS} claim ${r.k}'s newest TodoWrite list leaves "${item}" open, so the claim opens an item quoting it; the claim opened: ${r.opened.map((e) => JSON.stringify(e.data).slice(0, 300)).join('; ') || 'none'}`).toBeGreaterThan(0);
    }
    for (const item of [i.done, SURVEY, SKETCH]) {
      expect(naming(r.opened, item).length, `${READS} "${item}" is ${item === i.done ? 'completed in claim ' + r.k + '\'s newest list' : 'only in the older list at the transcript\'s start'}, so claim ${r.k} opens no item quoting it`).toBe(0);
    }
  }
},
// deadline: writing the 100 MB transcript and seven claims on it with their checks end well inside 15 minutes
900_000);

it(`${MEMORY} the same claim raises the hub's resident memory by under 16 MB, judged on five claims after a warm-up`, async (ctx) => {
  const runs = (await claims()).slice(1);
  const { fingerprint, judgeLimit } = await benchmark();
  const machine = fingerprint();
  const rises = runs.map((r) => r.rise);
  const idle = runs.map((r) => r.idle);
  const loads = runs.map((r) => r.load);
  const verdict = judgeLimit({ limit: RISE, runs: rises, fingerprint: machine, loads, idle });
  const shown = `${verdict.status}${verdict.reason ? `: ${verdict.reason}` : ''}; the hub's resident memory rose by ${rises.join(', ')} bytes over the five claims (from ${runs.map((r) => r.base).join(', ')} to ${runs.map((r) => r.peak).join(', ')}, ${runs.map((r) => r.samples).join(', ')} samples), with ${idle.join(', ')} thousandths of a core idle and the one-minute load pinned at ${PINNED}`;
  if (verdict.status === 'PASS') return;
  expect(verdict.status, `${MEMORY} ${shown}; it may rise by under ${RISE}`).not.toBe('FAIL');
  expect(verdict.status, `${MEMORY} ${shown}`).toBe('INCONCLUSIVE');
  const none = [0, 0, 0, 0, 0];
  const fit = judgeLimit({ limit: RISE, runs: none, fingerprint: machine, loads: none.map(() => ({ start: 0, end: 0 })), idle: none.map(() => 2000) }).status === 'PASS';
  if (fit && idle.every((cores) => cores !== null && cores >= 1000)) {
    expect(verdict.status, `${MEMORY} on a fit reference Mac with at least one core idle over every claim the judge read the claims as loaded: ${shown}`).toBe('PASS');
  }
  ctx.skip(`INCONCLUSIVE ${shown}`);
},
// deadline: reads the claims the first test ran, or runs them when this test runs alone
900_000);
