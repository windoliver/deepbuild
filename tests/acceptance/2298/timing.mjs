import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkout, checkoutEnvironment, node, redacted, run, scratch } from './helpers.mjs';
import { tarFiles } from './snapshot.mjs';

const oneMinuteLoad = () => loadavg()[0];

export const madeReading = (lines) => (lines.pass.length > 0 || lines.fail.length > 0) && lines.unread.length === 0;

function laneVerdict(limit, runs, loads) {
  const code = `import { fingerprint, judgeLimit } from ${JSON.stringify(pathToFileURL(join(checkout, 'scripts', 'benchmark.mjs')).href)};
const { limit, runs, loads } = JSON.parse(process.argv[1]);
console.log(JSON.stringify(judgeLimit({ limit, runs, fingerprint: fingerprint(), loads })));`;
  const judged = run([node, '--input-type=module', '-e', code, JSON.stringify({ limit, runs, loads })], { cwd: checkout, env: checkoutEnvironment() });
  if (judged.status !== 0) return { status: 'BLOCKED', reason: `scripts/benchmark.mjs could not judge: ${redacted(judged.output.trim().split('\n').at(-1))}` };
  return JSON.parse(judged.stdout.trim().split('\n').at(-1));
}

function whyNoBudgetCountsHere() {
  const now = oneMinuteLoad();
  const verdict = laneVerdict(1, [0, 0, 0, 0, 0], Array.from({ length: 5 }, () => ({ start: now, end: now })));
  return verdict.status === 'PASS' ? null : verdict.reason ?? verdict.status;
}

export function judgeBudget(what, limit, secondsOfOneRun) {
  const off = whyNoBudgetCountsHere();
  const runs = [];
  const loads = [];
  for (let taken = 0; taken < (off ? 1 : 5); taken += 1) {
    const start = oneMinuteLoad();
    runs.push(secondsOfOneRun());
    loads.push({ start, end: oneMinuteLoad() });
  }
  const reading = `${what} ${runs.map((seconds) => seconds.toFixed(2)).join(', ')} s against ${limit} s, at one-minute loads ${loads.map(({ start, end }) => `${start.toFixed(1)} to ${end.toFixed(1)}`).join(', ')} on ${availableParallelism()} cores`;
  console.log(reading);
  if (off) assert.fail(`INCONCLUSIVE: ${off}; one reading, taken after a warm-up: ${reading}; this is not a pass`);
  const verdict = laneVerdict(limit, runs, loads);
  assert.notEqual(verdict.status, 'FAIL', `${reading}: ${verdict.reason}`);
  if (verdict.status !== 'PASS') assert.fail(`${verdict.status}: ${verdict.reason}; ${reading}; this is not a pass`);
}

export function mergeBaseRules() {
  const git = (...args) => run(['git', ...args], { cwd: checkout, env: checkoutEnvironment() });
  const base = git('merge-base', 'HEAD', 'origin/main');
  if (base.status !== 0) return { blocked: 'git finds no merge base with origin/main' };
  const folder = scratch('merge-base');
  const archive = join(folder, 'scripts.tar');
  if (git('archive', '--format=tar', `--output=${archive}`, base.stdout.trim(), 'scripts').status !== 0) return { blocked: "git could not archive the merge base's scripts folder" };
  for (const { name, bytes } of tarFiles(readFileSync(archive))) {
    const file = join(folder, ...name.split('/'));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, bytes);
  }
  const script = join(folder, 'scripts', 'repo-rules.mjs');
  const text = readFileSync(script, 'utf8');
  if (!text.includes('import.meta.url')) return { blocked: "the merge base's scripts/repo-rules.mjs doesn't find its root from import.meta.url, so it can't be run over this checkout" };
  writeFileSync(script, text.replaceAll('import.meta.url', JSON.stringify(pathToFileURL(join(checkout, 'scripts', 'repo-rules.mjs')).href)));
  return { blocked: null, command: [node, script] };
}
