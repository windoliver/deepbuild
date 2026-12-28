import assert from 'node:assert/strict';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { ID, envFor, golden, pair, pairMessage, plans, rowsOf, run, shown, sqlsOf, within } from './helpers.mjs';

let fixture;
const cleanups = [];
before(async () => {
  fixture = await pair({ after: (f) => cleanups.push(f) });
}, { timeout: 1_800_000 });
after(() => {
  for (const f of cleanups) f();
});

const listed = (r, command) => {
  if (r.code !== 3 || !r.stdout.trim()) throw Error(`BLOCKED: ${command} with the hub down did not read the list from the hub's database (exit 3 with the list):\n${shown(r)}`);
};

test(`${ID.pair} ${ID.planted} AC1 and AC3: on the fixture pair, deep status with the hub down returns at most 1.1 times the rows on the older record that it returns on the newer, naming each statement that grew, its file and both counts`, { timeout: 3_600_000 }, async () => {
  const counted = {};
  for (const name of ['newer', 'older']) {
    const home = fixture.homes[name];
    const log = join(fixture.base, `status-${name}.rows`);
    const r = await run(['status'], envFor(home, { READS_LOG_3545: log }));
    listed(r, 'deep status');
    counted[name] = rowsOf(log);
  }
  assert.ok(within(counted.newer, counted.older), pairMessage('deep status', counted.newer, counted.older));
});

test(`${ID.since} AC2: on the older record, deep with the hub down prints the same sentence and the same time as on the merge base, from statements whose plans search events and never scan it`, { timeout: 1_800_000 }, async () => {
  const home = fixture.homes.older;
  const log = join(fixture.base, 'deep-older.rows');
  const r = await run([], envFor(home, { READS_LOG_3545: log }));
  listed(r, 'deep');
  assert.equal(r.stdout, golden('deep-older.txt'), "deep with the hub down prints, on the older record, other than the merge base's output (golden/deep-older.txt)");
  const read = sqlsOf(log).map((line) => line.split('\t')).filter(([, sql]) => /\bevents\b/.test(sql));
  assert.ok(read.length, 'deep with the hub down ran no statement that reads events, so nothing says since when');
  const planned = plans(join(home, '.deepbuild'), read.map(([, sql]) => sql));
  const scans = read.flatMap(([where, sql], i) => planned[i].filter((detail) => /^SCAN\b/.test(detail) && !/^SCAN CONSTANT ROW/.test(detail)).map((detail) => `  ${where}: ${sql.slice(0, 160)}\n    plan: ${detail}`));
  assert.deepEqual(scans, [], `deep with the hub down reads events by a scan of the table, not a search:\n${scans.join('\n')}`);
});

test(`${ID.equal} AC4: deep status --json is byte-equal on the newer record to the merge base's, so no read lost a row`, { timeout: 1_800_000 }, async () => {
  const r = await run(['status', '--json'], envFor(fixture.homes.newer));
  listed(r, 'deep status --json');
  assert.equal(r.stdout, golden('status-newer.json'), "deep status --json on the newer record differs from the merge base's output (golden/status-newer.json)");
});
