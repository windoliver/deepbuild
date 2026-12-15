import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { copyRepo, laneRecords, removeScratch, runReleaseBudgets, runTable, scratch, STATES, tableLine, tinyReleaseRepo } from './helpers.mjs';

after(removeScratch);

const releaseRun = () => {
  const { dir, candidate, last } = tinyReleaseRepo();
  const home = scratch('home');
  const run = runReleaseBudgets(dir, candidate, home);
  assert.equal(run.status, 0, run.out);
  assert.deepEqual(laneRecords(home), [`release-budgets-${candidate}.json`], run.out);
  return { home, candidate, last, record: JSON.parse(readFileSync(join(home, '.deepbuild', 'lanes', `release-budgets-${candidate}.json`), 'utf8')) };
};

test('#5281.f997bddc a release budgets run that compares with a last release writes its lane record with candidate, last release, margin, date, machine, method and each task\'s numbers', () => {
  const { candidate, last, record } = releaseRun();
  assert.equal(record.candidate, candidate);
  assert.deepEqual({ sha: record.lastRelease?.sha, tag: record.lastRelease?.tag }, { sha: last, tag: 'release/0.0.1' });
  assert.equal(record.margin, 0.1);
  assert.ok(Number.isFinite(Date.parse(record.date)), `date ${JSON.stringify(record.date)}`);
  assert.ok(record.machine && typeof record.machine === 'object', `machine ${JSON.stringify(record.machine)}`);
  assert.ok(typeof record.method === 'string' && record.method.length > 0, `method ${JSON.stringify(record.method)}`);
  const byId = Object.fromEntries((record.tasks ?? []).map((task) => [task.id, task]));
  for (const [id, key] of [['deep-hook-overhead', 'overheadP95Ms'], ['hub-idle', 'cpuPercent']]) {
    assert.equal(byId[id]?.state, 'PASS', JSON.stringify(byId[id]));
    assert.deepEqual(byId[id].keys.find((entry) => entry.key === key), { key, candidate: 1, last: 1 });
  }
});

test('#5281.f997bddc collect copies the release budgets lane record to benchmarks/releases and the Release gates line reads it', () => {
  const { home, candidate } = releaseRun();
  const dir = copyRepo();
  const collected = runTable(dir, 'collect', { HOME: home });
  assert.equal(collected.status, 0, collected.out);
  const copied = JSON.parse(readFileSync(join(dir, 'benchmarks', 'releases', `${candidate}.json`), 'utf8'));
  assert.equal(copied.candidate, candidate);
  const line = tableLine(dir, 'Release gates');
  assert.ok(`${line.Record} ${line.Result}`.includes(candidate.slice(0, 12)), `the Release gates line names no record of ${candidate}: ${JSON.stringify(line)}`);
  assert.ok(STATES.test(line.Result) || /^reading/.test(line.Result), `Release gates reads ${JSON.stringify(line.Result)}`);
  assert.ok(line.Date && line.Machine && line.Method, JSON.stringify(line));
  const checked = runTable(dir, 'check');
  assert.equal(checked.status, 0, checked.out);
});
