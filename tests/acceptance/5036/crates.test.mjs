import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { cleanup, crateRow, LIB, reached, recorded, show, T, TEST } from './helpers.mjs';

after(cleanup);

test('#5036.d651c7fe a test file that starts cargo build -p deep-hook has a row whose crates are deep-hook and its workspace dependency deep-wire, and compare counts it for deep-hook and not for deep-show', TEST, async () => {
  const shared = await recorded();
  const showChange = await reached(shared, LIB('deep-show'), [T.hook]);
  assert.ok(!showChange.reaches(T.hook), `${T.hook} built deep-hook and deep-wire only, and compare ${LIB('deep-show')} counts it as reaching the change (no NOT REACHED line names it)\n${showChange.said}`);
  const hook = await reached(shared, LIB('deep-hook'), [T.hook]);
  assert.ok(hook.reaches(T.hook), `${T.hook} built deep-hook, and compare ${LIB('deep-hook')} prints it NOT REACHED\n${hook.said}`);
  const { row, crates } = crateRow(shared, T.hook);
  assert.deepEqual(crates, ['deep-hook', 'deep-wire'], `${T.hook} started cargo build -p deep-hook, and deep-hook depends on deep-wire alone; its row's crates are ${show(crates)}: ${show(row)}`);
});

test('#5036.54fcdb92 a change to deep-wire, which deep-hook depends on, counts the cargo build -p deep-hook file as reaching it, while a change to deep-show does not', TEST, async () => {
  const shared = await recorded();
  const showChange = await reached(shared, LIB('deep-show'), [T.hook]);
  assert.ok(!showChange.reaches(T.hook), `the record doesn't narrow cargo at all: ${T.hook} built deep-hook only, and compare ${LIB('deep-show')} counts it as reaching the change\n${showChange.said}`);
  const wire = await reached(shared, LIB('deep-wire'), [T.hook]);
  assert.ok(wire.reaches(T.hook), `${T.hook} built deep-hook, which depends on deep-wire, and compare ${LIB('deep-wire')} prints it NOT REACHED\n${wire.said}`);
  const { row, crates } = crateRow(shared, T.hook);
  assert.ok(crates.includes('deep-wire'), `${T.hook} built deep-hook, which depends on deep-wire, and its row's crates leave deep-wire out: ${show(row)}`);
});

test('#5036.496d6234 a test file that starts cargo test with no package selection reads every crate, while the same record does not count cargo build -p deep-hook for an unrelated crate', TEST, async () => {
  const shared = await recorded();
  const tally = await reached(shared, LIB('deep-tally'), [T.open, T.hook]);
  assert.ok(!tally.reaches(T.hook), `the record doesn't narrow cargo at all: ${T.hook} built deep-hook and deep-wire only, and compare ${LIB('deep-tally')} counts it as reaching the change\n${tally.said}`);
  assert.ok(tally.reaches(T.open), `${T.open} started cargo test with no selection, which builds every crate, and compare ${LIB('deep-tally')} prints it NOT REACHED\n${tally.said}`);
  for (const crate of ['deep-hook', 'deep-show', 'deep-wire']) {
    const one = await reached(shared, LIB(crate), [T.open]);
    assert.ok(one.reaches(T.open), `${T.open} started cargo test with no selection, which builds every crate, and compare ${LIB(crate)} prints it NOT REACHED\n${one.said}`);
  }
});

test('#5036.4fc82bb7 a test file that starts cargo build -p deep-hook, then cargo build -p deep-show, names both crates and deep-wire, and not deep-tally', TEST, async () => {
  const shared = await recorded();
  const { row, crates } = crateRow(shared, T.both);
  assert.deepEqual(crates, ['deep-hook', 'deep-show', 'deep-wire'], `${T.both} started cargo build -p deep-hook, then cargo build -p deep-show; its row's crates are ${show(crates)}: ${show(row)}`);
  for (const crate of ['deep-hook', 'deep-show']) {
    const one = await reached(shared, LIB(crate), [T.both]);
    assert.ok(one.reaches(T.both), `${T.both} built ${crate}, and compare ${LIB(crate)} prints it NOT REACHED\n${one.said}`);
  }
  const tally = await reached(shared, LIB('deep-tally'), [T.both]);
  assert.ok(!tally.reaches(T.both), `${T.both} built deep-hook, deep-wire and deep-show only, and compare ${LIB('deep-tally')} counts it as reaching the change\n${tally.said}`);
});
