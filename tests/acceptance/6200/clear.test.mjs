import { after, before, test } from 'node:test';
import { GB, HELD, HELD_TEXT, LIMIT, LONG, OVER_PIECES, assert, dump, lanesOf, scene } from './helpers.mjs';

let seen;
before(async () => { seen = await scene({ pieces: OVER_PIECES, held: true }); }, LONG);
after(() => seen?.box.cleanup());

const sizeOf = (line) => [...line.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(?:GB|GiB|G)\b/g)].map(([, number]) => Number(number.replaceAll(',', '')));

test('#6200.03143836 a due tick that finds its checkout\'s target/ over 100 GB starts its lanes with the old build output gone, and says what it cleared', LONG, () => {
  const { box, second, secondNotes, old, sizes, after: left, target } = seen;
  const all = () => dump(box, second);
  assert.ok(sizes.used > LIMIT && sizes.apparent > LIMIT, `the fixture's target/ isn't over 100 GB: ${sizes.used / GB} GB by the sandbox's du, ${sizes.apparent / GB} GB apparent`);
  assert.deepEqual(lanesOf(secondNotes), ['lint', 'unit'], `the due tick didn't run the unit and lint lanes once each\n${all()}`);
  const stale = old.filter((path) => path !== HELD);
  for (const { lane, files } of secondNotes) {
    const still = stale.filter((path) => files.includes(path));
    assert.deepEqual(still.slice(0, 5), [], `the ${lane} lane started with ${still.length} of the ${stale.length} old build files still under target/ (${(sizes.used / GB).toFixed(1)} GB)\n${all()}`);
  }
  const kept = stale.filter((path) => left.includes(path));
  assert.deepEqual(kept.slice(0, 5), [], `after the tick, ${kept.length} of the ${stale.length} old build files are still under target/\n${all()}`);
  const says = second.stdout.split('\n').filter((line) => line.includes('target') && sizeOf(line).some((size) => size >= 100));
  assert.ok(says.length > 0, `no line of the tick's output names target/ and the size it cleared (100 GB or more)\n${all()}`);
});

test('#6200.63c523e9 that tick leaves a file under target/ that a running process has open', LONG, () => {
  const { box, second, secondNotes, old, after: left, heldAfter, holderAlive } = seen;
  const all = () => dump(box, second);
  const stale = old.filter((path) => path !== HELD);
  const cleared = secondNotes.length > 0 && secondNotes.every(({ files }) => !stale.some((path) => files.includes(path)));
  assert.ok(cleared, `the tick didn't clear target/ before its lanes (it left ${stale.filter((path) => left.includes(path)).length} of ${stale.length} old build files), so no clearing tick was seen\n${all()}`);
  assert.ok(holderAlive, `the process holding ${HELD} open didn't run through the tick`);
  for (const { lane, files } of secondNotes) assert.ok(files.includes(HELD), `the ${lane} lane started without ${HELD}, which a running process had open\n${all()}`);
  assert.equal(heldAfter, HELD_TEXT, `after the tick, ${HELD}, which a running process had open, is ${heldAfter === null ? 'gone' : 'changed'}\n${all()}`);
});
