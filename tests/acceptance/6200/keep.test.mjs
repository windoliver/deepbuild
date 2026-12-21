import { after, before, test } from 'node:test';
import { GB, LIMIT, LONG, UNDER_PIECES, assert, dump, lanesOf, scene } from './helpers.mjs';

let seen;
before(async () => { seen = await scene({ pieces: UNDER_PIECES }); }, LONG);
after(() => seen?.box.cleanup());

test('#6200.07329ab0 a due tick that finds target/ at or under 100 GB leaves its build output in place', LONG, () => {
  const { box, second, secondNotes, old, sizes, after: left } = seen;
  const all = () => dump(box, second);
  assert.ok(sizes.used <= LIMIT && sizes.apparent <= LIMIT && sizes.used > 90 * GB, `the fixture's target/ isn't just under 100 GB: ${sizes.used / GB} GB by the sandbox's du, ${sizes.apparent / GB} GB apparent`);
  assert.deepEqual(lanesOf(secondNotes), ['lint', 'unit'], `the due tick didn't run the unit and lint lanes once each\n${all()}`);
  for (const { lane, files } of secondNotes) {
    const gone = old.filter((path) => !files.includes(path));
    assert.deepEqual(gone.slice(0, 5), [], `the ${lane} lane started with ${gone.length} of the ${old.length} build files gone from a target/ of ${(sizes.used / GB).toFixed(1)} GB\n${all()}`);
  }
  const gone = old.filter((path) => !left.includes(path));
  assert.deepEqual(gone.slice(0, 5), [], `after the tick, ${gone.length} of the ${old.length} build files are gone from a target/ of ${(sizes.used / GB).toFixed(1)} GB\n${all()}`);
});

test('#6200.361c95ae the lanes\' commands run with CARGO_INCREMENTAL=0, whatever the tick\'s own environment leaves unset', LONG, () => {
  const { box, first, second, firstNotes, secondNotes } = seen;
  assert.ok(!Object.hasOwn(box.env, 'CARGO_INCREMENTAL'), 'the tick\'s environment sets CARGO_INCREMENTAL');
  const ran = [...firstNotes, ...secondNotes];
  assert.deepEqual(lanesOf(ran), ['lint', 'lint', 'unit', 'unit'], `the two due ticks didn't run the unit and lint lanes once each\n${dump(box, first, second)}`);
  const wrong = ran.filter(({ incremental }) => incremental !== '0').map(({ lane, incremental }) => `${lane}: ${incremental === null ? 'unset' : JSON.stringify(incremental)}`);
  assert.deepEqual(wrong, [], `these lane commands ran without CARGO_INCREMENTAL=0`);
});
