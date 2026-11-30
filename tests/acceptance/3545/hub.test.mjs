import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { uncitedShas } from './fixture.mjs';
import { ID, call, clone, deepHook, pair, pairMessage, readLedger, rowsOf, sizeOf, startHub, within } from './helpers.mjs';

const cleanups = [];
after(() => {
  for (const f of cleanups) f();
});

let observed;
const observe = () => (observed ??= (async () => {
  if (!deepHook()) throw Error('BLOCKED: no deep-hook is built (target/release, target/debug or its npm package), and the hub\'s core stops at its start without one; run cargo build --locked -p deep-hook first');
  const fixture = await pair({ after: (f) => cleanups.push(f) });
  const out = { fixture };
  for (const name of ['newer', 'older']) {
    const home = fixture.homes[name];
    const log = join(fixture.base, `hub-${name}.rows`);
    const hub = startHub(home, log);
    try {
      const ready = await hub.ready;
      if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start on the ${name} record:\n${hub.stderr().slice(-3000)}`);
      const started = sizeOf(log);
      const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
      const added = await call(ready.socket, token, 'person.add', { person: 'bob', repo: clone(home) }).catch((error) => {
        throw Error(`BLOCKED: the owner could not add a second person (person.add): ${error.message}`);
      });
      if (typeof added?.token !== 'string') throw Error(`BLOCKED: person.add answered no credential: ${JSON.stringify(added)}`);
      const listing = sizeOf(log);
      await call(ready.socket, token, 'rows.read', { detail: false });
      const listed = sizeOf(log);
      await call(ready.socket, token, 'rows.read', { detail: true });
      const statused = sizeOf(log);
      out[name] = {
        start: rowsOf(log, 0, started),
        list: rowsOf(log, listing, listed),
        status: rowsOf(log, listed, statused),
      };
    } finally {
      await hub.stop();
    }
    out[name].removed = readLedger(join(home, '.deepbuild'), "SELECT json_extract(data, '$.sha256') AS sha FROM events WHERE kind = 'evidence.removed'").map((r) => r.sha).sort();
  }
  return out;
})());

test(`${ID.pair} ${ID.planted} AC1 and AC3: on the fixture pair, a hub start (with its retention pass and the series' pass it runs), the owner's list read on a hub with two people, and deep status read from the hub each return at most 1.1 times the rows on the older record that they return on the newer, naming each statement that grew, its file and both counts`, { timeout: 3_600_000 }, async () => {
  const o = await observe();
  const surfaces = [
    ['a hub start', 'start'],
    ["the owner's list read (rows.read) on a hub with two people", 'list'],
    ['deep status read from the hub (rows.read with detail)', 'status'],
  ];
  const failed = surfaces.filter(([, key]) => !within(o.newer[key], o.older[key])).map(([surface, key]) => pairMessage(surface, o.newer[key], o.older[key]));
  assert.deepEqual(failed, [], failed.join('\n\n'));
});

test(`${ID.equal} AC4: the retention pass's removals at a hub start on the newer record are the merge base's, the uncited files past their retention and no file an event cites`, { timeout: 3_600_000 }, async () => {
  const o = await observe();
  const expected = uncitedShas();
  const lost = o.newer.removed.filter((sha) => !expected.includes(sha));
  const kept = expected.filter((sha) => !o.newer.removed.includes(sha));
  assert.deepEqual({ lost, kept }, { lost: [], kept: [] }, `the retention pass on the newer record removed ${o.newer.removed.length} files, not the merge base's ${expected.length}: ${lost.length} it removed are cited by an event the record holds (a read lost their rows), and ${kept.length} uncited ones past their retention stayed`);
});
