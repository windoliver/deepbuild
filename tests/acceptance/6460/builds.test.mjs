import assert from 'node:assert/strict';
import test from 'node:test';
import { FIRST, SECOND, beforeLaneOnTwoWrongPrograms, buildsOf, provenLine } from './helpers.mjs';

const LIMIT = { timeout: 600_000 };
const FAILS_ON_BOTH = [
  { name: 'two at 100 and one at 50 total 250', items: [{ cents: 100, count: 2 }, { cents: 50, count: 1 }], cents: 250 },
  { name: 'three at 10 and one at 20 total 50', items: [{ cents: 10, count: 3 }, { cents: 20, count: 1 }], cents: 50 },
];
const FAILS_ON_FIRST_ONLY = { name: 'two at 250 total 500', items: [{ cents: 250, count: 2 }], cents: 500 };
const FAILS_ON_SECOND_ONLY = { name: 'one at 100 and one at 50 total 150', items: [{ cents: 100, count: 1 }, { cents: 50, count: 1 }], cents: 150 };

let provenByFirst;
const runProvenByFirst = (t) => (provenByFirst ??= beforeLaneOnTwoWrongPrograms(t, FAILS_ON_BOTH));

test('#6460.15b25658 of two wrong programs that each fail every test of their criterion, the before lane builds and runs only the first listed', LIMIT, (t) => {
  const result = runProvenByFirst(t);
  for (const each of FAILS_ON_BOTH) assert.ok(result.lines.includes(provenLine(each, FIRST)), `missing: ${provenLine(each, FIRST)}\n${result.shown}`);
  assert.equal(buildsOf(result, FIRST), 1, `workspace builds of the first wrong program\n${result.shown}`);
  assert.equal(buildsOf(result, SECOND), 0, `workspace builds of the second wrong program\n${result.shown}`);
  assert.deepEqual(result.twinSides, [`twin:${FIRST.name}`], `the wrong programs with a REPORT line\n${result.shown}`);
});

test('#6460.1e15e531 a second wrong program that a still unproven test names is built and run after the first proved another test, and each test is proven on the one it failed on', LIMIT, (t) => {
  const result = beforeLaneOnTwoWrongPrograms(t, [FAILS_ON_FIRST_ONLY, FAILS_ON_SECOND_ONLY]);
  for (const line of [provenLine(FAILS_ON_FIRST_ONLY, FIRST), provenLine(FAILS_ON_SECOND_ONLY, SECOND)]) assert.ok(result.lines.includes(line), `missing: ${line}\n${result.shown}`);
  assert.deepEqual([buildsOf(result, FIRST), buildsOf(result, SECOND)], [1, 1], `workspace builds of the first and the second wrong program\n${result.shown}`);
  assert.deepEqual(result.twinSides, [`twin:${FIRST.name}`, `twin:${SECOND.name}`], `the wrong programs with a REPORT line\n${result.shown}`);
  assert.deepEqual(result.lines.filter((line) => line.includes('not built')), [], `lines that say a wrong program was not built\n${result.shown}`);
});

test('#6460.124266e8 a wrong program left unbuilt gets exactly one line that says so, no state line names its folder, and the run whose state lines are all PASS exits 0', LIMIT, (t) => {
  const result = runProvenByFirst(t);
  assert.deepEqual(result.lines.filter((line) => line.includes('not built')), [`before: ${SECOND.folder}: not built, each test that names it was already proven, so it proves nothing here`], `lines that say a wrong program was not built\n${result.shown}`);
  assert.deepEqual(result.stateLines.filter((line) => line.includes(SECOND.folder)), [], `state lines that name the unbuilt wrong program\n${result.shown}`);
  assert.deepEqual(result.stateLines, FAILS_ON_BOTH.map((each) => provenLine(each, FIRST)), `the state lines\n${result.shown}`);
  assert.equal(result.status, 0, result.shown);
});
