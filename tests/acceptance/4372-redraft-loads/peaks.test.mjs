import assert from 'node:assert/strict';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { dropScene } from '../../../benchmarks/drop.mjs';
import { fingerprint, judgeLimit } from '../../../scripts/benchmark.mjs';
import { assembledCrowd, measuredRuns, peakResidentMiB, plainLook, releaseBinary, scratch, swarmScenes } from './fixtures.mjs';

const PEAK_LIMIT_MB = 200;
const SUITE_MS = 4 * 60 * 60 * 1000;

function judged(t, name, measured) {
  const result = judgeLimit({ limit: PEAK_LIMIT_MB, runs: measured.readings, fingerprint: fingerprint(), loads: measured.loads, idle: measured.idle });
  const line = `${name}: ${result.status} at ${PEAK_LIMIT_MB} MB, runs ${JSON.stringify(result.runs)}${result.reason ? `: ${result.reason}` : ''}`;
  t.diagnostic(`${line} | loads ${JSON.stringify(measured.loads)} | idle ${JSON.stringify(measured.idle)}`);
  assert.ok(!['FAIL', 'BLOCKED'].includes(result.status), line);
  if (result.status !== 'PASS') t.skip(`INCONCLUSIVE, not a pass: ${line}`);
}

// deadline: six release deep-gpu runs of each document, after the builds, end or fail
test('AC3 #4372.7fb08c63: #3903, canvas-game-state\'s fed 100,000-slot instancer drawn by view3d, peaks under 200 MB of resident memory above deep-gpu\'s floor, judged on the reference Mac', { timeout: SUITE_MS }, (t) => {
  if (process.platform !== 'darwin') return t.skip(`INCONCLUSIVE, not a pass: peak resident memory is read by macOS's /usr/bin/time -l, and this is ${process.platform}`);
  const deepGpu = releaseBinary('deep-gpu-layer', 'deep-gpu');
  const dir = scratch('swarm');
  try {
    const crowd = assembledCrowd(dir);
    const { swarm, floor } = swarmScenes(crowd);
    const look = plainLook();
    const out = join(dir, 'out');
    mkdirSync(out);
    const input = (name, doc) => {
      const file = join(dir, `${name}.json`);
      writeFileSync(file, JSON.stringify(doc));
      return `${JSON.stringify({ out, calls: [{ call: 'view3d', doc: file, look, size: [640, 400], fps: 60, frames: 30, assets: { [crowd.sha]: crowd.path } }] })}\n`;
    };
    const [swarmInput, floorInput] = [input('swarm', swarm), input('floor', floor)];
    const peakOf = (text) => {
      const { mib, stdout } = peakResidentMiB(deepGpu, ['run'], text);
      const answer = JSON.parse(stdout.trim().split('\n').at(-1));
      assert.ok(answer.ok === true && !answer.replies.some((r) => r.code), `deep-gpu answered ${JSON.stringify(answer).slice(0, 1500)}`);
      return mib;
    };
    judged(t, '#3903 peak above the floor', measuredRuns(() => peakOf(swarmInput) - peakOf(floorInput)));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// deadline: six release play bakes of 1,200 steps, after the build, end or fail
test('AC3 #4372.7fb08c63: #4305, the 800-body drop baked for 1,200 steps as play bakes it, peaks under 200 MB of resident memory, judged on the reference Mac', { timeout: SUITE_MS }, (t) => {
  if (process.platform !== 'darwin') return t.skip(`INCONCLUSIVE, not a pass: peak resident memory is read by macOS's /usr/bin/time -l, and this is ${process.platform}`);
  const playBake = releaseBinary('deep-play', 'play_bake', 'example');
  const scene = dropScene();
  scene.transport = { ...scene.transport, span: '10s' };
  const input = JSON.stringify(scene);
  const peakOf = () => {
    const { mib, stdout } = peakResidentMiB(playBake, ['play'], input);
    assert.ok(stdout.includes('"ok":true'), `play_bake answered ${stdout.slice(0, 800)}`);
    return mib;
  };
  judged(t, '#4305 play bake peak', measuredRuns(peakOf));
});
