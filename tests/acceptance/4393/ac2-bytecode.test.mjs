import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';
import { judgeLimit } from '../../../scripts/benchmark.mjs';
import { CASES, ID, builtProbe, measured, ran, scratch, seededCases, threadEnv, writtenLines } from './helpers.mjs';

const TIMEOUT = 6 * 3_600_000;
const SCALAR_SHARE = 1 / 4;
const BATCH_SHARE = 1 / 10;

function answersOf(probe, cases, extra = {}) {
  return String(ran(probe, ['cases', cases], { env: threadEnv(1, extra) }).stdout).trim().split('\n');
}

const parts = (line) => {
  const [, rest = ''] = /^\d+ (.*)$/.exec(line) ?? [];
  if (rest.startsWith('refused')) return { refused: rest };
  const m = /^P (.*) B (.*) Q (.*)$/.exec(rest);
  return m ? { points: m[1], bounds: m[2], batch: m[3] } : { unread: line };
};

function equivalenceProblems(baseLines, changeLines) {
  if (baseLines.length !== CASES || changeLines.length !== CASES) return [`${CASES} cases each: the merge base answered ${baseLines.length}, the change ${changeLines.length}`];
  const out = [];
  for (let i = 0; i < CASES; i++) {
    const was = parts(baseLines[i]), now = parts(changeLines[i]);
    if (was.refused || now.refused) { if (was.refused !== now.refused) out.push(`case ${i}: the merge base ${was.refused ?? 'compiled'}, the change ${now.refused ?? 'compiled'}`); continue; }
    if (now.points !== was.points) out.push(`case ${i}: scalar point values ${now.points} differ from the AST walker's ${was.points}`);
    if (now.bounds !== was.bounds) out.push(`case ${i}: interval bounds ${now.bounds} differ from the AST walker's ${was.bounds}`);
    if (now.batch !== was.points) out.push(`case ${i}: eval_batch values ${now.batch} differ from the AST walker's ${was.points}`);
  }
  return out;
}

function judged(name, reading, limit) {
  const verdict = judgeLimit({ limit, runs: reading.runs, fingerprint: reading.fingerprint, idle: reading.idle });
  const shown = `${name}: ${reading.runs.map((r) => r.toFixed(4)).join(', ')} against ${limit.toFixed(4)}; idle ${JSON.stringify(reading.idle)}; machine ${reading.fingerprint?.model} ${reading.fingerprint?.chip}`;
  console.log(`${verdict.status} ${shown}${verdict.reason ? `: ${verdict.reason}` : ''}`);
  return { verdict, shown };
}

describe(`${ID[2]} compiled bytecode expr against the merge base's Box<Node> AST walker`, () => {
  let baseProbe, changeProbe, dir, cases;
  before(() => {
    baseProbe = builtProbe('base');
    changeProbe = builtProbe('change');
    dir = scratch('cases');
    cases = writtenLines(dir, 'cases.txt', seededCases());
  }, { timeout: TIMEOUT });
  after(() => dir && rmSync(dir, { recursive: true, force: true }));

  test(`${ID[2]} all ${CASES} seeded expression cases give the AST walker's libm point values, scalar and through eval_batch, and its interval bounds, bit for bit`, () => {
    const problems = equivalenceProblems(answersOf(baseProbe, cases), answersOf(changeProbe, cases));
    assert.deepEqual(problems.slice(0, 40), [], `${problems.length} differences:\n${problems.slice(0, 40).join('\n')}`);
  }, { timeout: TIMEOUT });

  test(`${ID[2]} a planted interval form rounding to nearest (deep_canvas::expr Planted rounds_to_nearest) fails the 10,000-case equivalence test`, () => {
    const problems = equivalenceProblems(answersOf(baseProbe, cases), answersOf(changeProbe, cases, { DEEP_4393_PROBE_PLANT: 'rounds_to_nearest' }));
    assert.ok(problems.some((p) => /interval bounds/.test(p)), 'the planted bounds differ from the AST walker\'s in some case');
  }, { timeout: TIMEOUT });

  test(`${ID[2]} scalar bytecode is at least 4x and eval_batch at least 10x faster than the AST walker over 100,000 vertices`, () => {
    const reading = measured(['expr', baseProbe, changeProbe]);
    const scalar = judged('scalar bytecode time ÷ AST walker time', { ...reading.scalar, fingerprint: reading.fingerprint }, SCALAR_SHARE);
    const batch = judged('eval_batch time ÷ AST walker time', { ...reading.batch, fingerprint: reading.fingerprint }, BATCH_SHARE);
    const failed = [scalar, batch].filter((j) => j.verdict.status !== 'PASS');
    assert.deepEqual(failed.map((j) => `${j.verdict.status}: ${j.shown}${j.verdict.reason ? `: ${j.verdict.reason}` : ''}`), []);
  }, { timeout: TIMEOUT });

  test(`${ID[2]} the merge base's AST walker timed against itself misses the 4x and 10x speedups in all five runs`, () => {
    const reading = measured(['expr', baseProbe, baseProbe]);
    assert.ok(reading.scalar.runs.every((r) => r > SCALAR_SHARE) && reading.batch.runs.every((r) => r > BATCH_SHARE), `the walker against itself reads ${JSON.stringify({ scalar: reading.scalar.runs, batch: reading.batch.runs })}`);
  }, { timeout: TIMEOUT });
});
