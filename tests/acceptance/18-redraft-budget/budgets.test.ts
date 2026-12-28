import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, type TestContext } from 'vitest';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const ID = '#18.42323f56';
const WARM = 1;
const RUNS = 5;
const HOOKS = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PermissionRequest', 'PostToolUse', 'PostToolUseFailure', 'Stop', 'StopFailure', 'SessionEnd'];
const MAP = { id: 'claude-code-map', command: ['node', 'benchmarks/claude-code.mjs', 'map'] };
const BACKFILL = { id: 'claude-code-backfill', command: ['node', 'benchmarks/claude-code.mjs', 'backfill'] };
const SESSIONS = 100;
const DAYS = 30;
const LINES_EACH = 2000;
const MAP_FLOOR_MS = 0.002;
const CORPUS = join(REPO, 'adapters/corpus/claude-code');

interface Entry { type?: unknown; message?: unknown }

function recordedInASession(): { prompts: number; turnEnds: number; from: string } {
  const factsFile = join(REPO, 'adapters/claude-code.facts.json');
  let version: string | undefined;
  try {
    const facts = JSON.parse(readFileSync(factsFile, 'utf8')) as { events?: { versions?: Record<string, unknown> } };
    version = Object.keys(facts.events?.versions ?? {}).at(-1);
  } catch (error) {
    return expect.fail(`BLOCKED: ${factsFile} can't be read for the newest version its facts cover: ${(error as Error).message}`);
  }
  const from = join(CORPUS, String(version), 'tools', 'transcript.jsonl');
  if (!version || !existsSync(from)) return expect.fail(`BLOCKED: no recorded tools transcript at ${from}, for the newest version ${String(version)} ${factsFile} covers, to count the backfill's input from`);
  const recorded = readFileSync(from, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line) as Entry);
  let prompts = 0;
  let turnEnds = 0;
  let ending = false;
  for (let k = 0; k < LINES_EACH; k++) {
    const entry = recorded[k % recorded.length]!;
    if ((entry.type !== 'user' && entry.type !== 'assistant') || !entry.message || typeof entry.message !== 'object') continue;
    const content = (entry.message as { content?: unknown }).content;
    const parts = Array.isArray(content) ? content.filter((part): part is Record<string, unknown> => !!part && typeof part === 'object') : [];
    const ends = entry.type === 'assistant' && !parts.some((part) => part.type === 'tool_use');
    if (ends && !ending) turnEnds++;
    ending = ends;
    if (entry.type !== 'user') continue;
    const text = typeof content === 'string' ? content : parts.map((part) => (typeof part.text === 'string' ? part.text : '')).join('');
    if (text && !parts.some((part) => part.type === 'tool_result')) prompts++;
  }
  return { prompts, turnEnds, from };
}

interface Load { start: number; end: number }
interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string; runs: number[]; limit: number; margin?: number }
type Machine = Record<string, unknown>;
interface Once { elapsedMs: number; loadStart: number; loadEnd: number; idle: number | null; status: number | null; output: string; stdout: string }
interface Benchmark {
  fingerprint(): Machine;
  judgeMachine(machine: Machine): { status: 'PASS' | 'INCONCLUSIVE'; reason?: string };
  measureOnce(command: string[], cwd: string, stream: boolean, timeoutMs: number, follow: boolean): Once;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Judged;
  validateBudgets(current: unknown, base: unknown, approved: unknown): unknown;
  approvedItems(root: string, base: string, head: string): unknown;
}
interface BudgetTasks { budgetsText(file: string): string; budgetsTextAt(cwd: string, rev: string): string }
interface Task { id: string; command: string[]; margin: number; limits: Record<string, number> }
type Report = Record<string, unknown>;

const benchmark = (): Promise<Benchmark> => import(join(REPO, 'scripts/benchmark.mjs')) as Promise<Benchmark>;
const budgetTasks = (): Promise<BudgetTasks> => import(join(REPO, 'scripts/budget-tasks.mjs')) as Promise<BudgetTasks>;

async function composed(): Promise<{ tasks: Task[] }> {
  const { budgetsText } = await budgetTasks();
  return JSON.parse(budgetsText(join(REPO, 'benchmarks/budgets.json'))) as { tasks: Task[] };
}

async function taskCommand(wanted: { id: string; command: string[] }): Promise<string[]> {
  const task = (await composed()).tasks.find(({ id }) => id === wanted.id);
  if (!task) return expect.fail(`BLOCKED: benchmarks/budgets.json holds no task ${wanted.id} to time`);
  expect(task.command, `${wanted.id}'s command`).toEqual(wanted.command);
  return task.command;
}

function reportOf(stdout: string): Report | null {
  const last = stdout.trim().split('\n').filter((line) => line.trim().startsWith('{')).at(-1);
  if (!last) return null;
  try {
    const value = JSON.parse(last) as unknown;
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Report) : null;
  } catch {
    return null;
  }
}

const reading = (report: Report, key: string, what: string): number => {
  const value = report[key];
  expect(typeof value === 'number' && Number.isFinite(value) && value >= 0, `${what}: the report's ${key} is a reading, got ${JSON.stringify(value)}`).toBe(true);
  return value as number;
};

interface Readings { values: number[]; walls: number[]; idle: (number | null)[]; loads: Load[]; shown: string[] }

async function benchRuns(ctx: TestContext, command: string[], timeoutMs: number, read: (report: Report, run: string) => { value: number; shown: string }): Promise<Readings> {
  const { measureOnce, fingerprint, judgeMachine } = await benchmark();
  const readings: Readings = { values: [], walls: [], idle: [], loads: [], shown: [] };
  for (let index = 0; index < WARM + RUNS; index++) {
    const run = index < WARM ? 'the warm-up run' : `run ${index}`;
    const once = measureOnce(command, REPO, false, timeoutMs, false);
    if (once.status !== 0) expect.fail(`BLOCKED: ${command.join(' ')} (${run}) exited ${String(once.status)}; it needs \`npm run build\` first: ${once.output.slice(-2000)}`);
    const report = reportOf(once.stdout);
    if (!report) return expect.fail(`${command.join(' ')} (${run}) printed no JSON report as its last line: ${once.stdout.slice(-500)}`);
    const { value, shown } = read(report, run);
    expect(value, `${run}: the reading the report gives is within the ${once.elapsedMs.toFixed(0)} ms the process ran`).toBeLessThanOrEqual(once.elapsedMs);
    if (index < WARM) {
      const machine = judgeMachine(fingerprint());
      if (machine.status !== 'PASS') {
        console.log(`${ID} ${command.join(' ')}: ${shown} in the warm-up run; INCONCLUSIVE (${String(machine.reason)})`);
        ctx.skip(`INCONCLUSIVE: ${command.join(' ')} after its warm-up run: ${String(machine.reason)}`);
      }
      continue;
    }
    readings.values.push(value);
    readings.walls.push(once.elapsedMs);
    readings.idle.push(once.idle);
    readings.loads.push({ start: once.loadStart, end: once.loadEnd });
    readings.shown.push(shown);
  }
  return readings;
}

async function settle(ctx: TestContext, readings: Readings, limits: { what: string; limit: number; runs: number[] }[]): Promise<void> {
  const { fingerprint, judgeLimit } = await benchmark();
  const machine = fingerprint();
  const results = limits.map(({ what, limit, runs }) => {
    const result = judgeLimit({ limit, runs, fingerprint: machine, loads: readings.loads, idle: readings.idle });
    return { result, shown: `${what}, limit ${limit}, runs ${runs.map((run) => run.toFixed(4)).join(', ')}: ${result.status}${result.reason ? ` (${result.reason})` : ''}` };
  });
  const shown = `${readings.shown.join('; ')}; idle ${JSON.stringify(readings.idle)} thousandths of a core; one-minute load ${readings.loads.map(({ start, end }) => `${start.toFixed(1)}→${end.toFixed(1)}`).join(', ')} on ${cpus().length} cores; ${String(machine.model)} ${String(machine.chip)} macOS ${String(machine.macosBuild)}; ${results.map((judged) => judged.shown).join('; ')}`;
  console.log(`${ID} ${shown}`);
  const statuses = results.map(({ result }) => result.status);
  if (statuses.includes('BLOCKED')) expect.fail(`BLOCKED: ${shown}`);
  expect(statuses.filter((status) => status === 'FAIL'), `FAIL: ${shown}`).toEqual([]);
  if (statuses.includes('INCONCLUSIVE')) ctx.skip(`INCONCLUSIVE: ${shown}`);
  expect(statuses, shown).toEqual(limits.map(() => 'PASS'));
}

describe('#18.42323f56 Budgets, on the reference Mac in the local preflight, compared with the merge base: mapping a hook payload to events adds under 1 ms at p95 in the hub; backfilling 30 days of transcripts for 100 sessions takes under 2 minutes', () => {
  it('#18.42323f56 the map and backfill timings each have a perf-lane task the local preflight compares with the merge base at no more than a 50% margin, and the budgets are valid against the merge base\'s', async () => {
    const { validateBudgets, approvedItems } = await benchmark();
    const { budgetsTextAt } = await budgetTasks();
    const current = await composed();
    const { tasks } = current;
    let base: string;
    try {
      base = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    } catch (error) {
      return expect.fail(`BLOCKED: no merge base to compare with (git merge-base HEAD origin/main in ${REPO}): ${(error as Error).message.split('\n')[0]}`);
    }
    const established = JSON.parse(budgetsTextAt(REPO, base)) as unknown;
    const approved = approvedItems(REPO, base, 'HEAD');
    expect(() => validateBudgets(current, established, approved), `the budgets against the merge base ${base}'s`).not.toThrow();
    const missing = [MAP, BACKFILL].filter(({ id }) => !tasks.some((task) => task.id === id)).map(({ id }) => id);
    expect(missing, 'timings with no perf-lane task to compare with the merge base').toEqual([]);
    const commands = [MAP, BACKFILL].map(({ id }) => ({ id, command: tasks.find((task) => task.id === id)?.command }));
    expect(commands, 'what each task times').toEqual([MAP, BACKFILL]);
    const wide = tasks.filter((task) => [MAP.id, BACKFILL.id].includes(task.id) && !(task.margin <= 0.5)).map((task) => `${task.id} margin ${task.margin}`);
    expect(wide, 'a regression is a p50 more than 50% above the merge base\'s').toEqual([]);
  },
  // deadline: git and the budget files only; a hung git fails the test instead of holding the file
  120_000);

  it('#18.42323f56 mapping a hook payload to events adds under 1 ms at p95 in the hub: five runs of the claude-code-map task after a warm-up, each the p95 of at least 1,000 recorded payloads of all nine hooks mapped as the hub maps a hook, judged by judgeLimit on the cores left idle', async (ctx) => {
    const command = await taskCommand(MAP);
    const readings = await benchRuns(ctx, command, 120_000, (report, run) => {
      const hooks = reading(report, 'hooks', run);
      expect(hooks, `${run}: hook payloads mapped`).toBeGreaterThanOrEqual(1000);
      const byHook = (report.byHook && typeof report.byHook === 'object' ? report.byHook : {}) as Record<string, unknown>;
      const unmapped = HOOKS.filter((hook) => !(typeof byHook[hook] === 'number' && (byHook[hook] as number) > 0));
      expect(unmapped, `${run}: hooks the issue maps whose payloads mapped to no event (${JSON.stringify(report.byHook)})`).toEqual([]);
      const p95 = reading(report, 'p95Ms', run);
      expect(p95, `${run}: a p95 under ${MAP_FLOOR_MS} ms is no mapping of a hook payload, only the clock read twice`).toBeGreaterThanOrEqual(MAP_FLOOR_MS);
      return { value: p95, shown: `${hooks} payloads, p95 ${p95.toFixed(4)} ms` };
    });
    await settle(ctx, readings, [{ what: 'mapping one hook payload to its events, p95 (ms)', limit: 1, runs: readings.values }]);
  },
  // deadline: six runs of the map bench, each bounded by measureOnce's own timeout, on a loaded machine
  900_000);

  it('#18.42323f56 backfilling 30 days of transcripts for 100 sessions takes under 2 minutes: five runs of the claude-code-backfill task after a warm-up, each 100 sessions of 2,000 transcript lines over 30 days backfilled through the hub, judged by judgeLimit on the cores left idle', async (ctx) => {
    const command = await taskCommand(BACKFILL);
    const { prompts, turnEnds, from } = recordedInASession();
    expect({ prompts: prompts > 0, turnEnds: turnEnds > 0 }, `typed prompts (${prompts}) and turn ends (${turnEnds}) in a session's ${LINES_EACH} lines of ${from}`).toEqual({ prompts: true, turnEnds: true });
    const floor = SESSIONS * (prompts + turnEnds);
    const readings = await benchRuns(ctx, command, 600_000, (report, run) => {
      expect(reading(report, 'sessions', run), `${run}: sessions backfilled`).toBe(SESSIONS);
      expect(reading(report, 'days', run), `${run}: days the transcripts span`).toBe(DAYS);
      const lines = reading(report, 'lines', run);
      expect(lines, `${run}: transcript lines backfilled`).toBeGreaterThanOrEqual(SESSIONS * LINES_EACH);
      const events = reading(report, 'events', run);
      expect(events, `${run}: events the record holds from the backfill, at least the ${prompts} typed prompts and ${turnEnds} turn ends in each session's ${LINES_EACH} lines of ${from}, ${floor} in all`).toBeGreaterThanOrEqual(floor);
      const ms = reading(report, 'elapsedMs', run);
      return { value: ms, shown: `${lines} lines, ${events} events in ${(ms / 1000).toFixed(2)} s` };
    });
    await settle(ctx, readings, [{ what: 'backfilling 100 sessions over 30 days, as the bench reports it (ms)', limit: 120_000, runs: readings.values }, { what: 'the whole backfill bench process, writing the transcripts and starting the hub included (ms)', limit: 120_000, runs: readings.walls }]);
  },
  // deadline: six runs of the backfill bench, each bounded by measureOnce's own 10-minute timeout
  3_900_000);
});
