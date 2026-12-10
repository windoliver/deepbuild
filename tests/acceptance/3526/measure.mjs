import { spawnSync } from 'node:child_process';
import { cpus, loadavg } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeLimit, judgeTask } from '../../../scripts/benchmark.mjs';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const [id, base] = process.argv.slice(2);
const env = { ...process.env, RUSTC_WRAPPER: '' };
const taskAt = (root) => JSON.parse(budgetsText(join(root, 'benchmarks', 'budgets.json'))).tasks.find((task) => task.id === id);
const lastJson = (text) => JSON.parse(String(text).trim().split('\n').at(-1));
const verdicts = [];
const add = (what, { status, reason = null, runs = null, limit = null }) => verdicts.push({ what, status, reason, runs, limit });

function targetsAt(task, cwd, side) {
  const ran = spawnSync(task.command[0], task.command.slice(1), { cwd, encoding: 'utf8', timeout: 3_600_000, maxBuffer: 1 << 29, env });
  if (ran.status !== 0) return { verdict: { status: 'BLOCKED', reason: `${task.command.join(' ')} exited ${ran.status} on the ${side}: ${String(ran.stderr).slice(-1000)}` }, report: null };
  const report = lastJson(ran.stdout);
  const judged = spawnSync(task.command[0], [task.command[1], 'judge'], { cwd, encoding: 'utf8', input: JSON.stringify({ current: report, base: null }), env });
  if (judged.status !== 0) return { verdict: { status: 'BLOCKED', reason: `the judge exited ${judged.status} on the ${side}: ${String(judged.stderr).slice(-1000)}` }, report };
  return { verdict: lastJson(judged.stdout), report };
}

try {
  const now = taskAt(REPO);
  if (!now) throw Error(`the change's benchmarks/budgets.json has no task ${id}`);
  const then = taskAt(base) ?? now;
  const result = judgeTask(now, then, REPO, base);
  if (result.regression) add('merge-base regression', { status: 'FAIL', reason: result.regression });
  for (const [metric, limit] of Object.entries(result.limits)) add(metric, limit);
  add('instructions against the merge base', result.instructions ?? { status: 'INCONCLUSIVE', reason: 'no instructions retired were compared' });
  if (result.work) add('work', result.work);
  if (result.lowering) add('lowering', result.lowering);
  if (now.targets) {
    const change = targetsAt(now, REPO, 'change');
    const was = targetsAt(then, base, 'merge base');
    add('targets', change.verdict);
    for (const [name, verdict] of Object.entries(change.verdict.targets ?? {})) {
      const before = was.verdict.targets?.[name]?.runs;
      if (!Array.isArray(before) || !before.length || !before.every(Number.isFinite)) {
        add(`${name} against the merge base`, { status: 'BLOCKED', reason: `the merge base's ${name} readings are ${JSON.stringify(before ?? null)}` });
        continue;
      }
      add(`${name} against the merge base`, judgeLimit({ limit: Math.max(...before), runs: verdict.runs, fingerprint: change.report?.fingerprint, idle: change.report?.runs?.map((run) => run.idle) }));
    }
  }
  const read = [...result.now.loads, ...(result.then?.loads ?? []), ...result.loads].flatMap(({ start, end }) => [start, end]).concat(loadavg()[0]);
  if (!read.every(Number.isFinite)) add('load', { status: 'INCONCLUSIVE', reason: "a run's load couldn't be read" });
  else if (Math.max(...read) >= cpus().length) add('load', { status: 'INCONCLUSIVE', reason: `the load was ${Math.max(...read).toFixed(1)} on ${cpus().length} cores` });
} catch (error) {
  add('run', { status: 'BLOCKED', reason: error.message.slice(0, 3000) });
}
console.log(JSON.stringify({ id, verdicts }));
