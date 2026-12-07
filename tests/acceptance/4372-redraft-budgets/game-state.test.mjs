import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  ABOVE_FLOOR_LIMIT_MB, TARGET, assembleGameStateGpuPrograms, cargoBuild, fiveReadingsAfterWarmUp, gameStateGpuDocuments, gameStateGpuLine,
  gameStateLook, judgeReadings, megabytesAboveFloor, refusalsBesidesTheMissingCamera, runLineForPeakResident, withNoItems,
} from './helpers.mjs';

const REFERENCE_MAC = { model: 'Mac17,10', chip: 'Apple M5 Max', memoryBytes: 64 * 2 ** 30, power: 'ac', lowPowerMode: false, thermalState: 'nominal', macosBuild: '25A1' };

test('#4372.7fb08c63 canvas-game-state\'s deep-gpu run of the fed 100,000-slot instancer peaks under 200 MB resident above deep-gpu\'s floor in five runs after a warm-up', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'acceptance-4372-game-state-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const assembled = assembleGameStateGpuPrograms(dir);
  assert.equal(assembled.refused, undefined, assembled.refused);
  assert.equal(cargoBuild(['--release', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu']), '', 'deep-gpu builds');
  const deepGpu = join(TARGET, 'release', 'deep-gpu');
  const look = gameStateLook();
  const documents = gameStateGpuDocuments(assembled.programs);
  const empty = { swarm: withNoItems(documents.swarm), field: withNoItems(documents.field) };
  let n = 0;
  const drawn = (docs, refusals) => {
    const out = join(dir, `out-${n++}`);
    mkdirSync(out);
    const { answer, peakBytes } = runLineForPeakResident(deepGpu, ['run'], gameStateGpuLine(out, docs, look, assembled.programs));
    assert.equal(answer.ok, true, `deep-gpu answered ${JSON.stringify(answer).slice(0, 1500)}`);
    assert.deepEqual(refusals(answer), [], `no view3d call is refused but as allowed: ${JSON.stringify(answer).slice(0, 1500)}`);
    rmSync(out, { recursive: true, force: true });
    return peakBytes;
  };
  const anyRefusal = (answer) => answer.replies.filter((reply) => reply.code);
  const peaks = [];
  const readings = fiveReadingsAfterWarmUp(() => {
    const pair = { runPeakBytes: drawn(documents, anyRefusal), floorPeakBytes: drawn(empty, refusalsBesidesTheMissingCamera) };
    peaks.push(pair);
    return megabytesAboveFloor(pair);
  });
  t.diagnostic(JSON.stringify({ readings: readings.map((reading, k) => ({ ...reading, ...peaks[k + 1] })) }));
  const verdict = judgeReadings(ABOVE_FLOOR_LIMIT_MB, readings);
  t.diagnostic(JSON.stringify(verdict));
  assert.equal(verdict.status, 'PASS', JSON.stringify(verdict));
});

test('#4372.7fb08c63 planted twin: a run that holds its fed columns as JSON reads FAIL, and a floor left unsubtracted would fail a run that is under 200 MB above it', () => {
  const at = (value) => ({ value, idle: 4000, loads: { start: 2, end: 2 }, fingerprint: REFERENCE_MAC });
  const floor = 260e6;
  const typed = [380e6, 385e6, 379e6, 390e6, 382e6].map((runPeakBytes) => ({ runPeakBytes, floorPeakBytes: floor }));
  const asJson = typed.map(({ runPeakBytes }) => ({ runPeakBytes: runPeakBytes + 2.8e9, floorPeakBytes: floor }));
  assert.equal(judgeReadings(ABOVE_FLOOR_LIMIT_MB, typed.map((pair) => at(megabytesAboveFloor(pair)))).status, 'PASS');
  assert.equal(judgeReadings(ABOVE_FLOOR_LIMIT_MB, typed.map(({ runPeakBytes }) => at(runPeakBytes / 1e6))).status, 'FAIL');
  assert.equal(judgeReadings(ABOVE_FLOOR_LIMIT_MB, asJson.map((pair) => at(megabytesAboveFloor(pair)))).status, 'FAIL');
});
