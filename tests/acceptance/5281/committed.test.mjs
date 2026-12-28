import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { copyRepo, removeScratch, repoRoot, runTable, STATES, tableLine } from './helpers.mjs';

after(removeScratch);

test('#5281.b4388c92 after the dogfood week and a release with a last release, the committed table reads a state for Stop holds and Release gates from committed records, and check holds', () => {
  assert.ok(existsSync(join(repoRoot, 'benchmarks', 'dogfood', 'stop-holds.json')), 'the repo holds no benchmarks/dogfood/stop-holds.json: the dogfood week has not been recorded');
  const folder = join(repoRoot, 'benchmarks', 'releases');
  const releases = existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith('.json')) : [];
  assert.ok(releases.length, 'the repo holds no release record under benchmarks/releases');
  const dir = copyRepo({ withRecords: true });
  const checked = runTable(dir, 'check');
  assert.equal(checked.status, 0, checked.out);
  for (const budget of ['Stop holds', 'Release gates']) {
    const line = tableLine(dir, budget);
    assert.ok(line, `the committed table has no ${budget} line`);
    assert.match(line.Result, STATES, `${budget} reads ${JSON.stringify(line.Result)}`);
    assert.ok(line.Date && line.Machine && line.Method, `${budget} gives no date, machine or method: ${JSON.stringify(line)}`);
  }
});
