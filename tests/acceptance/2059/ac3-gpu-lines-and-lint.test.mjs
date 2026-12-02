import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FILE_MS, GPU, aboutKinds, brief, buildShow, described, dumped, kindRow, lane, missingCounts, naming, writeCounts } from './helper.mjs';

const PASS_COPIES_MATERIAL = 'gpu_pass_copies_material';

function gpuAndLintProblems(path, dump) {
  const problems = [];
  const entries = kindRow(dump)?.entries ?? [];
  const bare = entries.filter((e) => !described(e)).map((e) => e.name);
  if (!entries.length || bare.length) problems.push(`kind@1 holds ${entries.length} kinds, with an empty or no line: ${bare.join(', ') || 'none'}`);
  const byLine = new Map();
  for (const name of GPU) {
    const entry = entries.find((e) => e.name === name);
    if (!entry || !described(entry)) {
      problems.push(`${name}: the dump's kind@1 holds it as ${brief(entry)}`);
      continue;
    }
    byLine.set(entry.description, [...(byLine.get(entry.description) ?? []), name]);
  }
  for (const [text, names] of byLine) if (names.length > 1) problems.push(`${names.join(', ')} read the same line ${brief(text)}`);
  const run = lane(path, writeCounts(missingCounts(dump)));
  if (run.status !== 0 && run.status !== 1) problems.push(`the lane ${run.said}`);
  problems.push(...aboutKinds(run.fails));
  return problems;
}

test('#2059 AC3 gpu.material@1, gpu.pass@1 and gpu.compute@1 read three different lines and every kind line passes the description lane, and a registration giving gpu.pass@1 the line of gpu.material@1 fails naming both', { timeout: FILE_MS }, () => {
  const bin = buildShow('full');
  const clean = dumped(bin);
  assert.deepEqual(gpuAndLintProblems(clean.path, clean.dump), []);
  const plant = dumped(bin, PASS_COPIES_MATERIAL);
  const entries = kindRow(plant.dump)?.entries ?? [];
  const line = (name) => entries.find((e) => e.name === name)?.description;
  assert.ok(typeof line('gpu.material@1') === 'string' && line('gpu.pass@1') === line('gpu.material@1'), `the dump planted ${PASS_COPIES_MATERIAL} gives gpu.pass@1 ${brief(line('gpu.pass@1'))} and gpu.material@1 ${brief(line('gpu.material@1'))}`);
  const planted = gpuAndLintProblems(plant.path, plant.dump);
  assert.ok(naming(planted, 'gpu.pass@1', 'gpu.material@1').some((l) => l.startsWith('FAIL descriptions:')), `the lane on the dump planted ${PASS_COPIES_MATERIAL}: ${brief(planted, 1500)}`);
});
