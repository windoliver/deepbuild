import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import {
  MERGE_LIMIT_MS, TARGET, cargoBuild, fiveReadingsAfterWarmUp, heavyMergeLine, judgeReadings, mergeMsOf, placementCount, runLine,
} from './helpers.mjs';

const REFERENCE_MAC = { model: 'Mac17,10', chip: 'Apple M5 Max', memoryBytes: 64 * 2 ** 30, power: 'ac', lowPowerMode: false, thermalState: 'nominal', macosBuild: '25A1' };

test('#4372.b49eb497 a 10,000-item heavy.scene merge reads timing.merge_ms under 25 ms in five runs after a warm-up, the checks in timing.check_ms not counted', (t) => {
  assert.equal(cargoBuild(['-p', 'deep-canvas', '--bin', 'deep-canvas']), '', 'deep-canvas builds');
  const line = heavyMergeLine();
  assert.equal(placementCount(line.base), 10_000, 'heavy.scene places 10,000 items: 8 meshes and 9,992 boxes');
  const answers = [];
  const readings = fiveReadingsAfterWarmUp(() => {
    const answer = runLine(join(TARGET, 'debug', 'deep-canvas'), ['merge'], line);
    answers.push(answer);
    assert.equal(answer.outcome, 'merged', `the merge is clean: ${JSON.stringify(answer).slice(0, 600)}`);
    assert.equal(Object.keys(answer.doc.items).length, Object.keys(line.base.items).length, 'the merged document keeps every item');
    assert.equal(typeof answer.timing?.check_ms, 'number', `an answer to a line with "include": ["timing"] carries timing.check_ms: ${JSON.stringify(answer.timing ?? null)}`);
    assert.equal(typeof mergeMsOf(answer), 'number', `an answer to a line with "include": ["timing"] carries timing.merge_ms: ${JSON.stringify(answer.timing ?? null)}`);
    return mergeMsOf(answer);
  });
  t.diagnostic(JSON.stringify({ readings: readings.map((reading, k) => ({ ...reading, check_ms: answers[k + 1].timing.check_ms })) }));
  const verdict = judgeReadings(MERGE_LIMIT_MS, readings);
  t.diagnostic(JSON.stringify(verdict));
  assert.equal(verdict.status, 'PASS', JSON.stringify(verdict));
});

test('#4372.b49eb497 planted twin: answers whose timing.merge_ms counts the checks read FAIL and answers with no timing read BLOCKED, where the same merges with checks apart read PASS', () => {
  const at = (value) => ({ value, idle: 4000, loads: { start: 2, end: 2 }, fingerprint: REFERENCE_MAC });
  const apart = [14, 15, 13, 16, 14].map((merge) => ({ outcome: 'merged', timing: { merge_ms: merge, check_ms: 30 } }));
  const counted = apart.map(({ timing }) => ({ outcome: 'merged', timing: { merge_ms: timing.merge_ms + timing.check_ms, check_ms: timing.check_ms } }));
  const untimed = apart.map(() => ({ outcome: 'merged' }));
  assert.equal(judgeReadings(MERGE_LIMIT_MS, apart.map((answer) => at(mergeMsOf(answer)))).status, 'PASS');
  assert.equal(judgeReadings(MERGE_LIMIT_MS, counted.map((answer) => at(mergeMsOf(answer)))).status, 'FAIL');
  assert.equal(judgeReadings(MERGE_LIMIT_MS, untimed.map((answer) => at(mergeMsOf(answer)))).status, 'BLOCKED');
});
