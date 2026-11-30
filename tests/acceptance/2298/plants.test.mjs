import assert from 'node:assert/strict';
import test from 'node:test';
import { judgeGeneratedExpressions, judgeGeneratedVersions } from './generated.mjs';
import { plantedReader } from './helpers.mjs';
import { judgeDevelopmentOnly, judgeExpressions, judgeMatches, judgeSnapshots, judgeTransitive, plantedStep, shown } from './judges.mjs';

const failedCases = (problems) => [...new Set(problems.map(({ case: name }) => name))];

test('the planted reader that passes any expression containing an allowed name passes the AND case, and there alone the expressions judge fails it', () => {
  const problems = judgeExpressions(plantedReader('any-allowed-name'));
  assert.deepEqual(failedCases(problems), ['MIT AND GPL-3.0-only'], shown(problems));
  assert.ok(problems.some(({ problem }) => problem.includes('PASS licenses: ')), shown(problems));
  assert.notEqual(judgeGeneratedExpressions(plantedReader('any-allowed-name')).length, 0, 'the generated expressions pass the planted reader');
});

test('the planted reader that reads only the direct rows of deps passes the fixture workspace, and the transitive judge fails it', () => {
  const { reading, problems } = judgeTransitive(plantedReader('direct-rows-only'));
  assert.equal(reading.lines.pass.length, 1, shown(problems));
  assert.deepEqual(failedCases(problems), ['two levels below a listed crate'], shown(problems));
});

test('the planted reader that applies dev_allow to every package passes the normal case, and the development-only judge fails it there and never on the dev-dependency', () => {
  const problems = judgeDevelopmentOnly(plantedReader('dev-allow-for-all'));
  const failed = failedCases(problems);
  assert.ok(failed.includes('a normal dependency') && failed.includes('a build dependency') && failed.includes('a dependency on another target only'), shown(problems));
  assert.ok(!failed.includes('a dev-dependency') && !failed.includes('the row after the lock moves'), shown(problems));
  assert.ok(problems.some(({ case: name, problem }) => name === 'a normal dependency' && problem.includes('PASS licenses: ')), shown(problems));
});

test('the planted matcher that compares versions as text reads 1.10.0 as below 1.2.0, and there alone the matches judge fails it', () => {
  const problems = judgeMatches(plantedStep('versions-as-text'));
  assert.deepEqual(failedCases(problems), ['a lock at 1.10.0'], shown(problems));
  assert.notEqual(judgeGeneratedVersions(plantedStep('versions-as-text')).length, 0, 'the generated versions pass the planted matcher');
});

test('the planted step that reads PASS with no snapshot fails the snapshots judge where a snapshot is absent, and nowhere else', () => {
  const problems = judgeSnapshots(plantedStep('pass-with-no-snapshot'));
  assert.deepEqual(failedCases(problems), ['the Rust snapshot absent from the cache', 'the npm snapshot absent from the cache'], shown(problems));
  assert.ok(problems.some(({ problem }) => problem.includes('PASS advisories: ')), shown(problems));
});
