import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fingerprint, judgeCount, judgeLimit } from '../scripts/benchmark.mjs';
import { budgetsText } from '../scripts/budget-tasks.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

export function timeRelease(task, picks, once, features = []) {
  const built = spawnSync('cargo', ['build', '--locked', '--release', ...picks, ...features], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
  if (built.status !== 0) throw Error(`cargo build --release ${picks.join(' ')} exited ${built.status}`);
  const toolchain = spawnSync('rustc', ['-V'], { cwd: root, encoding: 'utf8' }).stdout.trim();
  once();
  const runs = Array.from({ length: 5 }, () => once());
  console.log(JSON.stringify({ task, fingerprint: { ...fingerprint(), build: { profile: 'release', toolchain } }, runs }));
}

export function judgeRelease(task, current, counts = []) {
  const profile = current?.fingerprint?.build?.profile ?? null;
  if (profile !== 'release') return { task, status: 'INVALID', profile, targets: {}, reason: 'only a release build is timed' };
  const { targets } = JSON.parse(budgetsText(join(root, 'benchmarks', 'budgets.json'))).tasks.find((t) => t.id === task);
  const read = current.runs ?? [];
  const loads = read.map((r) => ({ start: r.loadStart, end: r.loadEnd })), idle = read.map((r) => r.idle);
  const judged = Object.fromEntries(Object.entries(targets).map(([name, limit]) => {
    const runs = read.map((r) => r[name]);
    return [name, counts.includes(name) ? judgeCount({ limit, runs }) : judgeLimit({ limit, runs, fingerprint: current.fingerprint, loads, idle })];
  }));
  const statuses = Object.values(judged).map((v) => v.status);
  const status = ['FAIL', 'BLOCKED', 'INCONCLUSIVE'].find((s) => statuses.includes(s)) ?? 'PASS';
  const reasons = Object.entries(judged).filter(([, v]) => v.reason).map(([name, v]) => `${name}: ${v.reason}`);
  return { task, status, profile, targets: judged, ...(reasons.length ? { reason: reasons.join(' | ') } : {}) };
}

export function judgeOrMeasure(task, judge, measure) {
  if (process.argv[2] !== 'judge') return measure();
  try { console.log(JSON.stringify(judge(JSON.parse(readFileSync(0, 'utf8'))?.current))); }
  catch (error) { console.log(JSON.stringify({ task, status: 'BLOCKED', targets: {}, reason: `invalid judge input: ${error.message}` })); }
}
