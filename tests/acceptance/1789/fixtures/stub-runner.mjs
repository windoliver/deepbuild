import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readdirSync, readFileSync, statSync, writeSync } from 'node:fs';
import { join } from 'node:path';

const [root, planFile, tool, log, command] = process.argv.slice(2);
appendFileSync(log, `${command}\n`);
const plan = JSON.parse(readFileSync(planFile, 'utf8'));
const features = JSON.parse(execFileSync(tool, ['features'], { encoding: 'utf8' }).trim().split('\n').at(-1)).features;
const needs = (id) => {
  const file = join(root, id, 'case.json');
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).needs ?? [] : [];
};
const folders = existsSync(root) ? readdirSync(root).filter((name) => statSync(join(root, name)).isDirectory()).sort() : [];
const found = folders.filter((id) => needs(id).every((feature) => features.includes(feature)));
const out = (value) => writeSync(1, `${JSON.stringify(value)}\n`);

if (command === 'list') {
  for (const id of found) out({ found: id });
  process.exit(0);
}
if (command !== 'run') process.exit(2);
const counts = { passed: 0, failed: 0, skipped: 0 };
const key = { pass: 'passed', fail: 'failed', skip: 'skipped' };
for (const id of found) {
  if ((plan.filter_out ?? []).includes(id) || (plan.no_row ?? []).includes(id)) continue;
  out({ started: id });
  if (plan.exit_in === id) process.exit(101);
  const result = plan.results?.[id] ?? 'pass';
  out({ case: id, result });
  counts[key[result]] += 1;
}
out({ summary: plan.summary ?? counts });
process.exit(0);
