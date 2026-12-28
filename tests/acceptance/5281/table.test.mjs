import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { copyRepo, plantRelease, plantStopHolds, releaseRecord, removeScratch, runTable, stopHolds, tableLine, withoutKey } from './helpers.mjs';

after(removeScratch);

const written = (plant) => {
  const dir = copyRepo();
  plant(dir);
  const result = runTable(dir, 'write');
  return { dir, result };
};
const checkFails = (plant, ...named) => {
  const { dir } = written(plant);
  const checked = runTable(dir, 'check');
  assert.notEqual(checked.status, 0, `check passed a wrong record:\n${checked.out}`);
  for (const word of named) assert.ok(checked.out.includes(word), `check's failure names no ${word}:\n${checked.out}`);
};
const lastingRelease = (dir) => {
  plantRelease(dir, releaseRecord({ candidate: 'b'.repeat(40), date: '2026-12-01T10:00:00.000Z' }));
  plantRelease(dir, releaseRecord({
    date: '2026-12-21T10:00:00.000Z',
    tasks: [
      { id: 'deep-hook-overhead', state: 'PASS', keys: [{ key: 'overheadP95Ms', candidate: 0.85, last: 0.83 }] },
      { id: 'hub-idle', state: 'FAIL', keys: [{ key: 'cpuPercent', candidate: 0.4, last: 0.2 }] },
    ],
  }));
};

test('#5281.f997bddc write gives the Stop holds line its record\'s result, date, machine and method, naming the record, and check holds it', () => {
  const { dir, result } = written((at) => plantStopHolds(at, stopHolds()));
  assert.equal(result.status, 0, result.out);
  const line = tableLine(dir, 'Stop holds');
  assert.equal(line.Result, 'PASS', JSON.stringify(line));
  assert.ok(line.Date.includes('2026-12-20'), JSON.stringify(line));
  assert.ok(line.Machine.includes('Mac15,12'), JSON.stringify(line));
  assert.ok(line.Method.includes(stopHolds().method), JSON.stringify(line));
  assert.ok(line.Record.includes('stop-holds.json'), JSON.stringify(line));
  const checked = runTable(dir, 'check');
  assert.equal(checked.status, 0, checked.out);
});

test('#5281.f997bddc write gives the Release gates line the newest release record\'s result, date, machine and method, naming the record, and check holds it', () => {
  const { dir, result } = written(lastingRelease);
  assert.equal(result.status, 0, result.out);
  const line = tableLine(dir, 'Release gates');
  assert.equal(line.Result, 'FAIL', JSON.stringify(line));
  assert.ok(line.Date.includes('2026-12-21'), JSON.stringify(line));
  assert.ok(line.Machine.includes('Mac15,12'), JSON.stringify(line));
  assert.ok(line.Method.includes(releaseRecord().method), JSON.stringify(line));
  assert.ok(line.Record.includes(`${'c'.repeat(40)}.json`), JSON.stringify(line));
  const checked = runTable(dir, 'check');
  assert.equal(checked.status, 0, checked.out);
});

test('#5281.f997bddc with no record each line is unmeasured naming the record it waits on, and a release record lacking hub-idle is unmeasured naming it', () => {
  const bare = written(() => {});
  assert.equal(bare.result.status, 0, bare.result.out);
  const holds = tableLine(bare.dir, 'Stop holds');
  assert.match(holds.Result, /^unmeasured/);
  assert.ok(holds.Result.includes('stop-holds.json'), JSON.stringify(holds));
  const gates = tableLine(bare.dir, 'Release gates');
  assert.match(gates.Result, /^unmeasured/);
  assert.ok(gates.Result.includes('release'), JSON.stringify(gates));
  const partial = written((at) => plantRelease(at, releaseRecord({ tasks: releaseRecord().tasks.filter(({ id }) => id !== 'hub-idle') })));
  const lacking = tableLine(partial.dir, 'Release gates');
  assert.match(lacking.Result, /^unmeasured/);
  assert.ok(lacking.Result.includes('hub-idle'), JSON.stringify(lacking));
});

test('#5281.f997bddc check fails a Stop holds or Release gates line its record does not give', () => {
  const { dir } = written((at) => {
    plantStopHolds(at, stopHolds());
    plantRelease(at, releaseRecord());
  });
  rmSync(join(dir, 'benchmarks', 'dogfood', 'stop-holds.json'));
  const holds = runTable(dir, 'check');
  assert.notEqual(holds.status, 0, holds.out);
  assert.ok(holds.out.includes('Stop holds'), holds.out);
  plantStopHolds(dir, stopHolds());
  rmSync(join(dir, 'benchmarks', 'releases'), { recursive: true });
  const gates = runTable(dir, 'check');
  assert.notEqual(gates.status, 0, gates.out);
  assert.ok(gates.out.includes('Release gates'), gates.out);
});

test('#5281.f997bddc check fails a record with no date, machine or method', () => {
  for (const key of ['date', 'machine', 'method']) {
    checkFails((dir) => plantStopHolds(dir, withoutKey(stopHolds(), key)), 'stop-holds.json');
    checkFails((dir) => plantRelease(dir, withoutKey(releaseRecord(), key)), `${'c'.repeat(40)}.json`);
  }
});

test('#5281.f997bddc check fails a record whose state is not PASS, FAIL, INCONCLUSIVE or BLOCKED', () => {
  checkFails((dir) => plantStopHolds(dir, stopHolds({ state: 'DONE' })), 'stop-holds.json');
  checkFails((dir) => plantRelease(dir, releaseRecord({ tasks: releaseRecord().tasks.map((task) => ({ ...task, state: 'OK' })) })), `${'c'.repeat(40)}.json`);
});

test('#5281.f997bddc check fails a PASS its numbers do not give: no stops, a p95 over its budget, a longest hold over its hold, a release number beyond the margin', () => {
  checkFails((dir) => plantStopHolds(dir, stopHolds({ stops: 0 })), 'stop-holds.json');
  checkFails((dir) => plantStopHolds(dir, stopHolds({ p95Ms: 10500 })), 'stop-holds.json');
  checkFails((dir) => plantStopHolds(dir, stopHolds({ longestMs: 31000 })), 'stop-holds.json');
  checkFails((dir) => plantRelease(dir, releaseRecord({
    tasks: [
      { id: 'deep-hook-overhead', state: 'PASS', keys: [{ key: 'overheadP95Ms', candidate: 0.85, last: 0.83 }] },
      { id: 'hub-idle', state: 'PASS', keys: [{ key: 'cpuPercent', candidate: 0.3, last: 0.2 }] },
    ],
  })), `${'c'.repeat(40)}.json`);
});
