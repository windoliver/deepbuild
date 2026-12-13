import { createRequire, syncBuiltinESMExports } from 'node:module';
import { beforeAll, expect, it } from 'vitest';
import {
  CROWD, FILL, ID, MIB, PLAIN, STEER, answers, bakeCall, benchmark, brief, crowdPiece, fillPiece, fitReference, isObj, num, percentile, plainPiece,
  releaseLogic, rowsOf, type Judged, type Load, type Obj, type Verdict,
} from './helpers.ts';

const os = createRequire(import.meta.url)('node:os') as { loadavg: () => number[]; availableParallelism: () => number };
const PINNED_LOAD = os.availableParallelism() + 8;
os.loadavg = () => [PINNED_LOAD, PINNED_LOAD, PINNED_LOAD];
syncBuiltinESMExports();

const STEPS = 360;
const WARM_UP_STEPS = 60;
const READINGS = 5;
const MERGE_UNDER_MS = 0.1;
const MOST_TIMES_ONE_INSTANCE = 0.5;
const OVERHEAD_UNDER_MS = 0.3;
const BLOCK_WORK = ['blocks', 'order', 'wall_ns', 'merge_ns', 'merge_bytes', 'map_ns', 'sync_ns', 'synced_pages'];
const ITEMS = [CROWD, FILL, PLAIN] as const;

let bin = '';
beforeAll(() => {
  bin = releaseLogic();
},
// deadline: the release build of deep-logic, inside the lane's 20-minute cap with the test's own 4 minutes.
12 * 60_000);

interface Bakes { one: Obj[]; parallel: Obj[]; form: Verdict }
function bakesOf(form: Verdict): Bakes {
  const calls = (threads: number): Obj[] => [bakeCall(crowdPiece, STEPS, threads), bakeCall(fillPiece, STEPS, threads), bakeCall(plainPiece, STEPS, threads)];
  return { one: answers(bin, ['--verdict', 'one_instance'], calls(1)), parallel: answers(bin, ['--verdict', form], calls(4)), form };
}

const replyOf = (replies: Obj[], id: (typeof ITEMS)[number]): Obj => replies[ITEMS.indexOf(id)] ?? {};
const timedRows = (reply: Obj, id: string): Obj[] => rowsOf(reply, id).filter(({ step }) => step >= WARM_UP_STEPS).map(({ row }) => row);
const blocksFuel = (row: Obj): number | null => {
  const blocks = row['blocks'];
  return Array.isArray(blocks) && blocks.every((f) => typeof f === 'number') ? (blocks as number[]).reduce((sum, f) => sum + f, 0) : null;
};

function problemsOf(bakes: Bakes): string[] {
  const out: string[] = [];
  const sides: [Verdict, number, Obj[]][] = [['one_instance', 1, bakes.one], [bakes.form, 4, bakes.parallel]];
  const plainFuel: (number | null)[][] = [];
  for (const [form, threads, replies] of sides) {
    const on = `under --verdict ${form} on ${threads} threads`;
    for (const id of ITEMS) {
      const reply = replyOf(replies, id);
      if (reply['ok'] !== true) {
        out.push(`${id} ${on}: the bake failed: ${brief(reply)}`);
        continue;
      }
      const traps = reply['traps'];
      if (Array.isArray(traps) && traps.length > 0) out.push(`${id} ${on}: the bake trapped: ${brief(traps)}`);
      const host = reply['host'];
      if (!isObj(host) || host['form'] !== form || host['threads'] !== threads) out.push(`${id} ${on}: the bake ran as ${brief(host ?? null)}`);
      const rows = rowsOf(reply, id);
      if (rows.length !== STEPS) out.push(`${id} ${on}: ${rows.length} step records, not ${STEPS}`);
    }
    const crowd = rowsOf(replyOf(replies, CROWD), CROWD);
    for (const { step, row } of crowd) {
      const blocks = row['blocks'];
      if (!Array.isArray(blocks) || blocks.length !== STEER.blocks || blocks.some((f) => typeof f !== 'number' || !(f > 0))) out.push(`${CROWD} ${on}, step ${step}: its blocks' fuel is ${brief(blocks ?? null)}, not ${STEER.blocks} blocks that ran`);
      if (!((num(row, 'wall_ns') ?? 0) > 0)) out.push(`${CROWD} ${on}, step ${step}: no wall time for the step, ${brief(row['wall_ns'] ?? null)}`);
      if (form !== 'one_instance' && [num(row, 'sync_ns'), num(row, 'map_ns')].some((ns) => ns === null || ns < 0)) out.push(`${CROWD} ${on}, step ${step}: sync_ns ${brief(row['sync_ns'] ?? null)} and map_ns ${brief(row['map_ns'] ?? null)} aren't both read`);
    }
    for (const { step, row } of rowsOf(replyOf(replies, FILL), FILL)) {
      if (num(row, 'merge_bytes') !== MIB) out.push(`${FILL} ${on}, step ${step}: merged ${brief(row['merge_bytes'] ?? null)} bytes of slices, not ${MIB}`);
      if (!((num(row, 'merge_ns') ?? 0) > 0)) out.push(`${FILL} ${on}, step ${step}: the merge reads no time, ${brief(row['merge_ns'] ?? null)}`);
    }
    const plain = rowsOf(replyOf(replies, PLAIN), PLAIN);
    plainFuel.push(plain.map(({ row }) => num(row, 'fuel')));
    for (const { step, row } of plain) {
      const extra = BLOCK_WORK.filter((key) => key in row);
      if (extra.length) out.push(`${PLAIN} ${on}, step ${step}: an item without parallel reports step-block work ${brief(Object.fromEntries(extra.map((key) => [key, row[key] ?? null])))}`);
      const mine = num(row, 'fuel');
      const twin = crowd.find((c) => c.step === step)?.row;
      const stepPart = twin ? (num(twin, 'fuel') ?? Number.NaN) - (blocksFuel(twin) ?? Number.NaN) : Number.NaN;
      if (mine === null || mine !== stepPart) out.push(`${PLAIN} ${on}, step ${step}: an item without parallel used ${brief(mine)} fuel where the same step(k) of ${CROWD}, its blocks taken off, used ${stepPart}`);
    }
  }
  const [first, second] = plainFuel;
  if (JSON.stringify(first) !== JSON.stringify(second)) out.push(`${PLAIN}'s fuel per step differs between 1 thread under one_instance and 4 threads under ${bakes.form}: ${brief(first)} against ${brief(second)}`);
  return out;
}

interface Reading { merge_one_instance_ms: number; merge_parallel_ms: number; step_ratio: number; sync_and_map_ms: number }
function readingOf(bakes: Bakes): Reading {
  const mergeMs = (replies: Obj[]): number => percentile(timedRows(replyOf(replies, FILL), FILL).map((row) => ((num(row, 'merge_ns') ?? Number.NaN) * MIB) / (num(row, 'merge_bytes') ?? Number.NaN) / 1e6), 0.5);
  const wall = (replies: Obj[]): number => percentile(timedRows(replyOf(replies, CROWD), CROWD).map((row) => num(row, 'wall_ns') ?? Number.NaN), 0.5);
  const overhead = timedRows(replyOf(bakes.parallel, CROWD), CROWD).map((row) => ((num(row, 'sync_ns') ?? Number.NaN) + (num(row, 'map_ns') ?? Number.NaN)) / 1e6);
  return {
    merge_one_instance_ms: mergeMs(bakes.one),
    merge_parallel_ms: mergeMs(bakes.parallel),
    step_ratio: wall(bakes.parallel) / wall(bakes.one),
    sync_and_map_ms: percentile(overhead, 0.95),
  };
}

it(`${ID} merging 1 MiB of slices takes under 0.1 ms a step under either verdict; under the copy-on-write verdict a step of the 8,000-agent fixture with 8 blocks on 4 threads takes at most half its one-instance wall time with under 0.3 ms of sync and mapping; and an item without parallel gains no work per step; timed on a fit reference Mac, a reading anywhere else`, async (ctx) => {
  const about = answers(bin, [], [{ call: 'about' }])[0] ?? {};
  const said = about['step_blocks'];
  const verdict = isObj(said) ? said['verdict'] : null;
  expect(['one_instance', 'worker_buffers'], `deep-logic's about names the verdict this build read: ${brief(about)}`).toContain(verdict);
  const copyOnWrite = verdict === 'worker_buffers';
  const form: Verdict = 'worker_buffers';

  const warm = bakesOf(form);
  const problems = problemsOf(warm);
  expect(problems, `the bakes the budgets read, on any machine: ${problems.length} problems\n  ${problems.slice(0, 20).join('\n  ')}\n`).toEqual([]);
  readingOf(warm);

  const bench = await benchmark();
  const runs: Reading[] = [];
  const loads: Load[] = [];
  const idle: (number | null)[] = [];
  for (let i = 0; i < READINGS; i++) {
    const start = os.loadavg()[0] ?? Number.NaN;
    const mark = bench.idleMark();
    const bakes = bakesOf(form);
    idle.push(bench.idleSince(mark));
    loads.push({ start, end: os.loadavg()[0] ?? Number.NaN });
    runs.push(readingOf(bakes));
  }
  const machine = bench.fingerprint();
  const limits: { name: keyof Reading; limit: number; under: boolean }[] = [
    { name: 'merge_one_instance_ms', limit: MERGE_UNDER_MS, under: true },
    { name: 'merge_parallel_ms', limit: MERGE_UNDER_MS, under: true },
    ...(copyOnWrite ? [{ name: 'step_ratio' as const, limit: MOST_TIMES_ONE_INSTANCE, under: false }, { name: 'sync_and_map_ms' as const, limit: OVERHEAD_UNDER_MS, under: true }] : []),
  ];
  const judged = limits.map(({ name, limit, under }) => {
    const values = runs.map((run) => run[name]);
    const result: Judged = bench.judgeLimit({ limit, runs: values, fingerprint: machine, loads, idle });
    return { name, limit, under, values, result };
  });
  const say = (j: (typeof judged)[number]): string => `${j.name} ${j.result.status} against ${j.limit}: runs ${brief(j.values)}${j.result.reason ? `, ${j.result.reason}` : ''}`;
  console.log(JSON.stringify({ criterion: ID, verdict, form, runs, loads, idle, machine, judged: judged.map(say) }));

  expect(judged.filter((j) => j.result.status === 'FAIL').map(say), 'each budget, judged by judgeLimit, is within its limit').toEqual([]);
  const open = judged.filter((j) => j.result.status !== 'PASS');
  if (open.length) {
    const fit = fitReference(bench, machine) && idle.every((cores) => cores !== null && cores >= 1000);
    if (fit) expect(open.map(say), `on a fit reference Mac with a core or more idle over every run (${brief(idle)}), each budget reads PASS or FAIL; INCONCLUSIVE here is the judge reading the one-minute load, planted at ${PINNED_LOAD}`).toEqual([]);
    return ctx.skip(`INCONCLUSIVE: ${open.map(say).join('; ')}`);
  }
  expect(judged.filter((j) => j.under).flatMap((j) => j.values.filter((v) => !(v < j.limit)).map((v) => `${j.name} ${v} is not under ${j.limit}`)), 'each "under" budget holds strictly').toEqual([]);
},
// deadline: six rounds of release bakes, a warm-up and five timed, well inside the lane's 20-minute cap with the build.
4 * 60_000);
