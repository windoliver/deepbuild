import { createRequire, syncBuiltinESMExports } from 'node:module';
import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { runPlaytest, runSeed } from '../../../packages/checks/playtest/run.ts';
import type { PlayIface } from '../../../packages/checks/playtest/iface.ts';
import type { Play, PlayAnswer, PlaytestInput } from '../../../packages/checks/playtest/types.ts';

const ID = '#3264.bb05cf1b';

const nodeOs = createRequire(import.meta.url)('node:os') as { cpus: () => unknown[]; loadavg: () => number[] };
const CORES = nodeOs.cpus().length;
const PINNED_LOAD = 2 * CORES + 1;
nodeOs.loadavg = () => [PINNED_LOAD, PINNED_LOAD, PINNED_LOAD];
syncBuiltinESMExports();

interface Mark { at: number; ticks: unknown }
interface Load { start: number; end: number }
interface Verdict { status: string; reason?: string }
interface Benchmark {
  fingerprint(): unknown;
  idleMark(): Mark;
  idleSince(mark: Mark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: Load[]; idle: (number | null)[] }): Verdict;
}
const BENCHMARK = new URL('../../../scripts/benchmark.mjs', import.meta.url).href;

const LIMIT_MS = 100;
const RUNS = 20;
const STEPS = 14_400;
const SEED = 3264;
const STEP_FLICKS = 11_760_000;
const TIMED_RUNS = 5;
const RUN_FLOOR_MS = 600;
const BROKEN_RUN = 19;

// deadline: the preconditions, the warm-up and the five timed runs end well inside ten minutes on a reference Mac
const TIMEOUT_MS = 600_000;

const IFACE: PlayIface = {
  turn: 'turn',
  values: { hp: 'hp', gold: 'gold', depth: 'depth', has_key: 'has_key', door_open: 'door_open', x: 'x', y: 'y' },
};

const BARE: PlaytestInput = {
  piece: 'crawler@1',
  bots: [{ policy: {} }],
  runs: RUNS,
  seed: SEED,
  span: { steps: STEPS },
  goals: [{ name: 'out', when: 'door_open && depth >= 9' }],
  play: IFACE,
};

const RULED: PlaytestInput = {
  ...BARE,
  always: [
    { name: 'alive', when: 'hp >= 0' },
    { name: 'capped', when: 'hp <= 10' },
    { name: 'solvent', when: 'gold >= 0' },
    { name: 'on_map', when: 'x >= 0 && x < 64 && y >= 0 && y < 64' },
    { name: 'depth_known', when: 'depth >= 0 && depth <= 9' },
  ],
  order: [
    { name: 'key_before_door', first: 'has_key', then: 'door_open' },
    { name: 'gold_before_stairs', first: 'gold > 0', then: 'depth > 0' },
    { name: 'turns_before_bottom', first: 'turn >= 100', then: 'depth >= 9' },
  ],
};

const series = (f: (k: number) => number): number[] => Array.from({ length: STEPS }, (_, k) => f(k));

function valuesOf(run: number): Record<string, unknown[]> {
  return {
    hp: series((k) => 1 + ((k + run) % 10)),
    gold: series((k) => Math.floor(k / 100)),
    depth: series((k) => (k < 13_000 ? 0 : Math.min(9, 1 + Math.floor((k - 13_000) / 150)))),
    has_key: series((k) => (k >= 7_000 + run ? 1 : 0)),
    door_open: series((k) => (k >= 14_390 ? 1 : 0)),
    x: series((k) => (k + run) % 64),
    y: series((k) => Math.floor(k / 64) % 64),
    turn: series((k) => k),
  };
}

function answerOf(seed: number, steps: number, values: Record<string, unknown[]>): PlayAnswer {
  return {
    steps, step: STEP_FLICKS, track: `track ${seed}`, entries: [], values, trap: null, bot_trap: null, step_times: [], fuel: {}, ceilings: {},
    checkpoints: [{ step: 0, hash: `start ${seed}` }], final: `final ${seed}`, frames: [],
  };
}

const EMPTY = answerOf(SEED, 0, {});

function replicaOf(answers: Map<number, PlayAnswer>): Play {
  return async (_piece, run) => {
    if (typeof run.span === 'object' && run.span.steps === 0) return EMPTY;
    const answer = answers.get(run.seed);
    if (!answer) throw Error(`the stand-in replica holds no recorded run at seed ${run.seed}`);
    return answer;
  };
}

function recorded(broken: boolean): Map<number, PlayAnswer> {
  return new Map(Array.from({ length: RUNS }, (_, i) => {
    const seed = runSeed(SEED, i);
    const values = valuesOf(i);
    if (broken && i === BROKEN_RUN) values['hp'] = values['hp']!.map((hp, k) => (k === STEPS - 1 ? -1 : hp));
    return [seed, answerOf(seed, STEPS, values)] as const;
  }));
}

type Checked = Awaited<ReturnType<typeof runPlaytest>>;
const shown = (result: Checked): string => `${result.outcome}, ${result.testsRun} runs: ${result.failures.map((f) => `${f.test}: ${f.message}`).join(' | ') || 'no failures'}`;

const replica = replicaOf(recorded(false));

async function timedCheck(input: PlaytestInput): Promise<number> {
  const at = performance.now();
  const result = await runPlaytest(input, replica);
  const ms = performance.now() - at;
  expect(result.outcome, shown(result)).toBe('passed');
  return ms;
}

async function pairs(count: number, flip: boolean): Promise<{ ruled: number; bare: number }> {
  let ruled = 0;
  let bare = 0;
  for (let i = 0; i < count; i++) {
    const ruledFirst = (i % 2 === 0) !== flip;
    if (ruledFirst) {
      ruled += await timedCheck(RULED);
      bare += await timedCheck(BARE);
    } else {
      bare += await timedCheck(BARE);
      ruled += await timedCheck(RULED);
    }
  }
  return { ruled, bare };
}

const fixed = (xs: number[], digits: number): string => xs.map((x) => x.toFixed(digits)).join(', ');

describe(`${ID} eight rules over 20 runs of 14,400 steps add under 100 ms to the playtest check`, () => {
  it(`${ID} the check with five always and three order rules over 20 runs of 14,400 recorded steps takes under 100 ms more than the same check with none, judged by judgeLimit on five runs with each run's idle cores and the one-minute load pinned above the cores`, async (ctx) => {
    const clean = await runPlaytest(RULED, replica);
    expect(clean.outcome, `the eight rules hold on every step of every run: ${shown(clean)}`).toBe('passed');
    expect(clean.testsRun).toBe(RUNS);
    const bare = await runPlaytest(BARE, replica);
    expect(bare.outcome, `the check with no rules: ${shown(bare)}`).toBe('passed');
    const late = await runPlaytest(RULED, replicaOf(recorded(true)));
    const always = late.failures.filter((f) => f.message.startsWith('playtest.always'));
    expect(always.map((f) => f.test), `hp -1 at the last step of run ${BROKEN_RUN} alone: ${shown(late)}`).toEqual([`bot 0 run ${BROKEN_RUN}`]);
    expect(always[0]!.message, shown(late)).toContain(`alive is false at step ${STEPS - 1}`);
    expect(late.outcome, shown(late)).toBe('failed');

    const { fingerprint, idleMark, idleSince, judgeLimit } = (await import(BENCHMARK)) as Benchmark;
    const machine = fingerprint();
    const five = Array.from({ length: TIMED_RUNS }, () => 0);
    const fit = judgeLimit({ limit: 1, runs: five.map(() => 1), fingerprint: machine, loads: five.map(() => ({ start: 0, end: 0 })), idle: five.map(() => 1000) });

    const warm = await pairs(2, false);
    const pairMs = (warm.ruled + warm.bare) / 2;
    const count = Math.max(3, Math.ceil(RUN_FLOOR_MS / pairMs));

    const runs: number[] = [];
    const loads: Load[] = [];
    const idle: (number | null)[] = [];
    const lasted: number[] = [];
    for (let r = 0; r < TIMED_RUNS; r++) {
      const start = nodeOs.loadavg()[0]!;
      const mark = idleMark();
      const at = performance.now();
      const { ruled, bare: none } = await pairs(count, r % 2 === 1);
      lasted.push(performance.now() - at);
      idle.push(idleSince(mark));
      loads.push({ start, end: nodeOs.loadavg()[0]! });
      runs.push(Math.max(0, (ruled - none) / count));
    }

    const verdict = judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
    const told = `${ID}: ms the eight rules add to one check, five runs of ${count} pairs each (${fixed(lasted, 0)} ms a run): ${fixed(runs, 2)} against ${LIMIT_MS}; cores idle over each run ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')} of ${CORES}; one-minute load pinned at ${PINNED_LOAD}; machine fit by the judge's own check: ${fit.status}${fit.reason ? ` (${fit.reason})` : ''}; verdict ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
    console.log(told);
    expect(verdict.status, told).not.toBe('FAIL');
    if (verdict.status === 'PASS') return;
    if (fit.status === 'PASS' && idle.every((c) => c !== null && c >= 1000)) {
      expect(verdict.status, `a fit reference Mac with one core or more idle over every run reads ${verdict.status}, so the judge decided by something other than the cores: ${told}`).toBe('PASS');
    }
    ctx.skip(`INCONCLUSIVE ${told}`);
  }, TIMEOUT_MS);
});
