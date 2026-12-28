import { execFileSync } from 'node:child_process';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { fingerprint, idleMark, idleSince, judgeLimit, type Fingerprint } from '../../../scripts/benchmark.mjs';
import { budgetsText, budgetsTextAt } from '../../../scripts/budget-tasks.mjs';

const ID = '#348.b0d5cd73';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const TASK = 'extension-host';
const SCRIPT = 'benchmarks/extension-host.mjs';
const BENCH_TIMEOUT_MS = 600_000;

interface Reference { name: string; model: string; chip: string; memoryBytes: number }
interface Task { id: string; command: string[]; initialReason: string }
interface Places { hub: number; sandbox: number }
interface Reading { loadMs: Places; eventMs: Places }
interface Run { reading: Reading; load: { start: number; end: number }; idle: number | null }

const { references, validateBudgets } = (await import(join(REPO, 'scripts/benchmark.mjs'))) as {
  references: Reference[];
  validateBudgets(current: unknown, base: unknown): void;
};

const LIMITS = [
  { name: 'ms to load an extension in the hub', limit: 100, of: ({ loadMs }: Reading) => loadMs.hub },
  { name: 'ms to load an extension in the sandbox', limit: 100, of: ({ loadMs }: Reading) => loadMs.sandbox },
  { name: 'ms the host adds per event per subscribed extension in the hub', limit: 0.5, of: ({ eventMs }: Reading) => eventMs.hub },
  { name: 'ms the host adds per event per subscribed extension in the sandbox', limit: 0.5, of: ({ eventMs }: Reading) => eventMs.sandbox },
];

const WORST_FIRST = ['FAIL', 'BLOCKED', 'INCONCLUSIVE', 'PASS'];

function runBench(): Reading {
  const printed = execFileSync(process.execPath, [join(REPO, SCRIPT)], { cwd: REPO, encoding: 'utf8', timeout: BENCH_TIMEOUT_MS });
  return JSON.parse(printed.trim().split('\n').at(-1)!) as Reading;
}

function runTimedBench(): Run {
  const start = loadavg()[0]!;
  const mark = idleMark();
  const reading = runBench();
  return { reading, idle: idleSince(mark), load: { start, end: loadavg()[0]! } };
}

function holdToLimits(runs: Run[], machine: Fingerprint): string {
  const loads = runs.map(({ load }) => load);
  const idle = runs.map((run) => run.idle);
  const verdicts = LIMITS.map(({ name, limit, of }) => {
    const readings = runs.map(({ reading }) => of(reading));
    const { status, reason } = judgeLimit({ limit, runs: readings, fingerprint: machine, loads, idle });
    return { status, said: `${status} ${name}: ${readings.join(', ')} against ${limit}${reason ? ` (${reason})` : ''}` };
  });
  const worstFirst = verdicts.toSorted((a, b) => WORST_FIRST.indexOf(a.status) - WORST_FIRST.indexOf(b.status));
  const said = [...worstFirst.map((verdict) => verdict.said), `idle thousandths of a core: ${idle.join(', ')}`, `loads: ${JSON.stringify(loads)}`, `machine: ${JSON.stringify(machine)}`].join('\n');
  if (!verdicts.every(({ status }) => status === 'PASS')) throw Error(said);
  return said;
}

function outcomeOf(runs: Run[], machine: Fingerprint): string {
  try {
    return holdToLimits(runs, machine);
  } catch (error) {
    return (error as Error).message;
  }
}

const fitMac = ({ model, chip, memoryBytes }: Reference): Fingerprint => ({ model, chip, memoryBytes, power: 'ac', lowPowerMode: false, thermalState: 'nominal', macosBuild: 'planted' });
const fiveRunsOf = (reading: Reading): Run[] => Array.from({ length: 5 }, () => ({ reading, load: { start: 1, end: 1 }, idle: 4000 }));
const WITHIN: Reading = { loadMs: { hub: 99, sandbox: 99 }, eventMs: { hub: 0.49, sandbox: 0.49 } };
const SLOW_LOAD = 110;
const SLOW_EVENT = 0.55;
const PLANTED_SLOW: [string, Reading][] = [
  ['ms to load an extension in the hub', { ...WITHIN, loadMs: { ...WITHIN.loadMs, hub: SLOW_LOAD } }],
  ['ms to load an extension in the sandbox', { ...WITHIN, loadMs: { ...WITHIN.loadMs, sandbox: SLOW_LOAD } }],
  ['ms the host adds per event per subscribed extension in the hub', { ...WITHIN, eventMs: { ...WITHIN.eventMs, hub: SLOW_EVENT } }],
  ['ms the host adds per event per subscribed extension in the sandbox', { ...WITHIN, eventMs: { ...WITHIN.eventMs, sandbox: SLOW_EVENT } }],
];

describe('loading an extension takes under 100 ms and the host adds under 0.5 ms per event for each subscribed extension, on the repo\'s reference Macs by the repo\'s timing rule', () => {
  it(`AC8 ${ID} the perf lane has a ${TASK} task running node ${SCRIPT}, a first measurement naming #348, valid against the merge base's budgets`, () => {
    const current = JSON.parse(budgetsText(join(REPO, 'benchmarks/budgets.json'))) as { tasks: Task[] };
    const base = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' }).trim();
    validateBudgets(current, JSON.parse(budgetsTextAt(REPO, base)));
    const task = current.tasks.find(({ id }) => id === TASK);
    expect(task?.command).toEqual(['node', SCRIPT]);
    expect(task?.initialReason).toMatch(/#348\b/);
  });

  it(`AC8 ${ID} node ${SCRIPT} runs, exits 0 and prints its four readings: a load and an event's added time, in the hub and in the sandbox`, () => {
    const { loadMs, eventMs } = runBench();
    expect(loadMs.hub).toBeGreaterThan(0);
    expect(loadMs.sandbox).toBeGreaterThan(0);
    expect(eventMs.hub).toBeGreaterThanOrEqual(0);
    expect(eventMs.sandbox).toBeGreaterThanOrEqual(0);
  }, BENCH_TIMEOUT_MS);

  it(`AC8 ${ID} a load takes under 100 ms and the host adds under 0.5 ms per event per subscribed extension, in the hub and in the sandbox, on five bench runs after a warm-up`, () => {
    runBench();
    const runs = Array.from({ length: 5 }, runTimedBench);
    console.log(holdToLimits(runs, fingerprint()));
  }, 6 * BENCH_TIMEOUT_MS);

  it(`AC8 ${ID} (planted twin) on every reference Mac the repo lists, readings just within the limits pass, and one slow load of ${SLOW_LOAD} ms or one slow event of ${SLOW_EVENT} ms, in the hub or in the sandbox, fails by name`, () => {
    for (const machine of references.map(fitMac)) {
      expect(outcomeOf(fiveRunsOf(WITHIN), machine)).toMatch(/^PASS /);
      for (const [name, slow] of PLANTED_SLOW) expect(outcomeOf(fiveRunsOf(slow), machine).split(':')[0]).toBe(`FAIL ${name}`);
    }
  });

  it(`AC8 ${ID} (planted twin) readings within the limits read INCONCLUSIVE with the rule's reason, never a pass, on a machine outside the repo's list, on a hot reference Mac and on a loaded run`, () => {
    const listed = fitMac(references[0]!);
    const loaded = fiveRunsOf(WITHIN).map((run, k) => (k === 2 ? { ...run, idle: 999 } : run));
    const unlisted = outcomeOf(fiveRunsOf(WITHIN), { ...listed, model: 'Mac0,0' });
    expect(unlisted).toMatch(/^INCONCLUSIVE /);
    expect(unlisted).toContain(`model is "Mac0,0", chip is "${listed.chip}", memoryBytes is ${listed.memoryBytes}: none of ${references.map(({ name }) => name).join(' or ')}`);
    const hot = outcomeOf(fiveRunsOf(WITHIN), { ...listed, thermalState: 'serious' });
    expect(hot).toMatch(/^INCONCLUSIVE /);
    expect(hot).toContain('thermal state is "serious", not "nominal"');
    const busy = outcomeOf(loaded, listed);
    expect(busy).toMatch(/^INCONCLUSIVE /);
    expect(busy).toContain('run 3 left 0.999 cores idle');
  });
});
