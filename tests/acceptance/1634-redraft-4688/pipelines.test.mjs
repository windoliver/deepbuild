import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LAMPS, LOOK, PASS, SIZE, SWITCH_FPS, SWITCH_FRAMES, countKinds, fingerprint, framesOf, isReferenceModel, litAt, nightCity, repliesOf,
  runGpu, unsupported, useOut, useRelease, writeJson,
} from './helpers.mjs';

const SWITCHING = '#1634.919ee285';
const release = useRelease();
const SECOND = SWITCH_FPS;

function switchingCall(out, timings) {
  const doc = nightCity({ id: 'night-city-switching-1634', orbit: false, switching: true });
  assert.equal(countKinds(doc).point + countKinds(doc).spot, LAMPS, 'the switched city holds 2,048 fill lamps');
  assert.equal(litAt(0), 0, 'no lamp is on at the first frame');
  assert.equal(litAt(10_000), LAMPS, 'every lamp is on at 10 s');
  assert.equal(litAt((1000 * (SWITCH_FRAMES - 1)) / SWITCH_FPS), 0, 'every lamp is off again at 20 s');
  return { call: 'view3d', doc: writeJson(out, 'switching', doc), look: LOOK, size: SIZE, frames: SWITCH_FRAMES, fps: SWITCH_FPS, capture: [], targets: [], counts: true, timings };
}

function compiledAfterFirst(frames, what) {
  const problems = [];
  frames.forEach((frame, k) => {
    assert.ok(Array.isArray(frame?.compiled), `${what}: frame ${frame?.frame ?? k} reports the pipelines it compiled (counts: compiled), got ${JSON.stringify(frame?.compiled)}`);
    if (k > 0 && frame.compiled.length > 0) {
      const ms = (1000 * frame.frame) / SWITCH_FPS;
      problems.push(`frame ${frame.frame} (t = ${ms / 1000} s, ${litAt(ms)} lamps on) compiled ${frame.compiled.join(', ')}`);
    }
  });
  return problems;
}

test(`${SWITCHING} switching fill lamps on one at a time from 0 to 2,048 over 10 s, and back, creates no pipeline after the first frame, counted on the noop lane`, {
  // deadline: 1,201 frames on the noop backend, past which a hung process fails the test
  timeout: 1_800_000,
}, (t) => {
  const bin = release();
  const out = useOut(t);
  const [reply] = repliesOf(runGpu(bin, out, [switchingCall(out, false)], 'noop'), 1, 'the switched city on the noop lane');
  const frames = framesOf(reply, SWITCH_FRAMES, 'the switched city on the noop lane');
  assert.equal(frames[0]?.frame, 0, 'the noop lane draws from the first frame');
  const problems = compiledAfterFirst(frames, 'the noop lane');
  console.log(`${SWITCHING} noop lane: frame 0 compiled ${JSON.stringify(frames[0].compiled)}; later frames that compiled: ${problems.length}`);
  assert.deepEqual(problems, [], 'on the noop lane, no frame after the first compiles a pipeline while the lamps switch on and off');
});

test(`${SWITCHING} switching fill lamps on one at a time from 0 to 2,048 over 10 s, and back, creates no pipeline after the first frame, counted on the reference Mac`, {
  // deadline: 1,201 frames at 1080p on the GPU, past which a hung process fails the test
  timeout: 1_800_000,
}, (t) => {
  if (process.platform !== 'darwin') {
    t.skip(`INCONCLUSIVE: the reference Mac's count is taken on its GPU; this is ${process.platform}`);
    return;
  }
  const machine = fingerprint();
  if (!isReferenceModel(machine)) {
    t.skip(`INCONCLUSIVE: this Mac is not a reference Mac: ${JSON.stringify({ model: machine.model, chip: machine.chip, memoryBytes: machine.memoryBytes })}`);
    return;
  }
  const bin = release();
  const out = useOut(t);
  const [reply] = repliesOf(runGpu(bin, out, [switchingCall(out, true)]), 1, 'the switched city on the reference Mac');
  if (unsupported([reply])) {
    t.skip('INCONCLUSIVE: deep-gpu reports unsupported_platform for the switched city');
    return;
  }
  const frames = framesOf(reply, SWITCH_FRAMES, 'the switched city on the reference Mac');
  assert.equal(frames[0]?.frame, 0, 'the reference Mac draws from the first frame');
  const ranIn = (s) => frames.filter((f) => f?.frame > s * SECOND && f?.frame <= (s + 1) * SECOND).map((f) => f?.declared_ms?.[PASS]).filter((ms) => typeof ms === 'number' && ms > 0);
  const seconds = Array.from({ length: (SWITCH_FRAMES - 1) / SECOND }, (_, s) => ranIn(s));
  assert.deepEqual(seconds.flatMap((ran, s) => (ran.length > 0 ? [] : [`${s} s to ${s + 1} s`])), [], 'in every second of the switching, some frame runs the cluster pass over the lamps that changed (declared_ms["scene3d.light_clusters"])');
  const [first, last] = [Math.max(...seconds[0]), Math.max(...seconds[9])];
  assert.ok(last > first, `the cluster pass walks more lamps with nearly all ${LAMPS} on (9 s to 10 s, ${litAt(9500)} lamps on at 9.5 s: declared ${last} ms) than with the first few on (0 s to 1 s: declared ${first} ms)`);
  const problems = compiledAfterFirst(frames, 'the reference Mac');
  console.log(`${SWITCHING} reference Mac: frame 0 compiled ${JSON.stringify(frames[0].compiled)}; later frames that compiled: ${problems.length}`);
  assert.deepEqual(problems, [], 'on the reference Mac, no frame after the first compiles a pipeline while the lamps switch on and off');
});
