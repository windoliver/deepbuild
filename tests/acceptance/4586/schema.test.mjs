import { after, before, test } from 'node:test';
import { LONG, PLANTED_SCHEMA, assert, ledgersSaid, promotedBefore, rollbacks, schemaMovingScene, sha7, shownHome, toldOf } from './helpers.mjs';

let scene;
const cleanups = [];
after(async () => { for (const cleanup of cleanups) await cleanup(); });
before(async () => { scene = await schemaMovingScene({ after: (cleanup) => cleanups.push(cleanup) }); }, LONG);

function planted(o, id) {
  promotedBefore(o, id);
  assert.ok(o.s.recorded, `INCONCLUSIVE: ${id} the session's calls before the promotion never all reached the record, so the record as it stood before can't be read`);
  assert.ok(o.plantedAt, `${id} the planted build of ${o.c2} never ran, so nothing moved the schema or was rolled back\n${toldOf(o)}`);
  assert.ok(o.schemaLoads.length > 0, `BLOCKED: ${id} the planted build's hub never loaded the record at schema ${PLANTED_SCHEMA}, so the plant didn't take (its loads: ${JSON.stringify(o.schemaLoads)}; ${ledgersSaid(o)})\n${toldOf(o)}`);
}

test('#4586.71891587 a planted build that moves the record to a newer schema at its first write and judges the fixture claim wrongly is rolled back to the last good build, whose hub is up and reads the record as it stood before the promotion; a promote that takes no copy leaves no working hub and fails, naming the schema', LONG, () => {
  const id = '#4586.71891587';
  const o = scene;
  planted(o, id);
  const { fx, c2 } = o;
  assert.ok(o.working, `${id} no working hub after the rollback, none whose record reads through events.read within 60 s: ~/.deepbuild/ledger.db is at schema ${o.live.schema}, newer than the last good build's (${sha7(fx.c1)}) schema 1, and nothing copied the record before the planted build's first write; the hub's log: ${shownHome(o.box, o.hubLog) || '(nothing on the schema)'}\n${toldOf(o)}`);
  assert.equal(o.current?.commit, fx.c1, `${id} versions/current must name the last good build ${fx.c1} after the rollback\n${toldOf(o)}`);
  assert.equal(o.hubRuns.at(-1)?.build, 'good', `${id} the hub up after the rollback runs the ${o.hubRuns.at(-1)?.build ?? 'unknown'} build, not the last good one of ${fx.c1}\n${toldOf(o)}`);
  assert.notEqual(o.live.schema, PLANTED_SCHEMA, `${id} the hub reads the record the planted build wrote, at schema ${PLANTED_SCHEMA}, not the one from before the promotion (${ledgersSaid(o)})`);
  assert.ok(o.after, `${id} the record can't be read through the last good build's hub\n${toldOf(o)}`);
  const ids = new Set(o.after.map((e) => e.id));
  const gone = o.before.filter((e) => !ids.has(e.id));
  assert.deepEqual(gone.map((e) => `${e.kind} ${e.id}`), [], `${id} the record the last good build's hub reads lacks ${gone.length} of the ${o.before.length} events it held before the promotion`);
  const before = new Set(o.before.map((e) => e.id));
  const wrote = o.others.filter((r) => r.schema === PLANTED_SCHEMA).flatMap((r) => r.ids).filter((e) => !before.has(e));
  const leaked = wrote.filter((e) => ids.has(e));
  assert.deepEqual(leaked, [], `${id} the record the last good build's hub reads holds ${leaked.length} events the planted build wrote, so it isn't the record as it stood before the promotion`);
  const notices = rollbacks(o.after);
  assert.equal(notices.length, 1, `${id} the rollback records one notice, a build.rolled_back event naming the promoted commit ${sha7(c2)}; there are ${notices.length}: ${JSON.stringify(notices.map((e) => e.data))}\n${toldOf(o)}`);
  const named = notices[0].data?.commit;
  assert.ok(typeof named === 'string' && named.length >= 7 && c2.startsWith(named), `${id} the rollback's notice must name the promoted commit ${c2} in data.commit, not ${JSON.stringify(notices[0].data)}`);
});

test('#4586.71891587 the record the planted build wrote at the newer schema is kept beside the restored one, as a restore keeps the record it replaces', LONG, () => {
  const id = '#4586.71891587';
  const o = scene;
  planted(o, id);
  assert.notEqual(o.live.schema, PLANTED_SCHEMA, `${id} nothing put the record back: ~/.deepbuild/ledger.db is still the planted build's record at schema ${PLANTED_SCHEMA}, so none is kept beside a restored one (${ledgersSaid(o)})\n${toldOf(o)}`);
  const kept = o.others.find((r) => r.schema === PLANTED_SCHEMA);
  assert.ok(kept, `${id} the record the planted build wrote, at schema ${PLANTED_SCHEMA}, isn't kept under ~/.deepbuild beside the restored record (${ledgersSaid(o)})`);
  const held = new Set(kept.ids);
  const missing = o.before.filter((e) => !held.has(e.id));
  assert.deepEqual(missing.map((e) => `${e.kind} ${e.id}`), [], `${id} the record kept at ${shownHome(o.box, kept.file)} reads schema ${PLANTED_SCHEMA} but lacks ${missing.length} of the ${o.before.length} events the record held before the promotion, so it isn't the one the planted build wrote on`);
});
