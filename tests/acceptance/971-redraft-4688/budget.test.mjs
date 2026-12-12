import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { CORES, PLANTED_LOAD, fingerprint, idleMark, idleSince, judgeLimit, loadNow, short, unfit } from './timing.mjs';
import { LOCAL, buildGpu, draw, framesOf, gpuMs, look, median, pngSize, remove, scratch, temple, unsupported, writeJson } from './gpu.mjs';

const ID = '#971.ae60e422';
const FPS = 60;
const FRAMES = 120;
const zero = (frames) => {
  const frame = frames.find((f) => f.frame === 0);
  assert.ok(frame, `frame 0 is among the frames drawn: ${frames.slice(0, 5).map((f) => f.frame).join(', ')}`);
  return frame;
};
const BUDGETS = [
  { size: [1920, 1080], limit: 0.6 },
  { size: [3840, 2160], limit: 2 },
];

let built = null;
before(() => { if (process.platform === 'darwin') built = buildGpu(); });
after(() => remove(built?.dir));

function budget(t, { size, limit }) {
  const at = `${size[0]} × ${size[1]}`;
  if (process.platform !== 'darwin') { t.skip(`INCONCLUSIVE: the GPU layer draws on macOS's Metal device; ${process.platform} times nothing, and this is not a pass`); return null; }
  assert.equal(built?.error, '', `deep-gpu builds: ${built?.error}`);
  const out = scratch();
  t.after(() => remove(out));

  const film = { call: 'view3d', doc: writeJson(out, 'temple.json', temple(size)), size, fps: FPS, from: 0, frames: FRAMES };
  const sides = { with: { ...film, look: look(LOCAL) }, without: { ...film, look: look(null) } };
  const shown = draw(built.bin, out, [{ ...sides.with, capture: [0], targets: ['final'] }, { ...sides.without, capture: [0], targets: ['final'] }]);
  if (unsupported(shown)) { t.skip('INCONCLUSIVE: deep-gpu answers unsupported_platform on this Mac; nothing was timed, and this is not a pass'); return null; }
  const pictured = { with: framesOf(shown[0], `the temple with local at ${at}`), without: framesOf(shown[1], `the temple without local at ${at}`) };
  assert.equal(pictured.with.length, FRAMES, `the temple with local at ${at} draws ${FRAMES} frames`);
  assert.equal(pictured.without.length, FRAMES, `the temple without local at ${at} draws ${FRAMES} frames`);
  assert.deepEqual(pngSize(out, zero(pictured.with).final, `the temple with local at ${at}`), size, `the frame with local is ${at}`);
  assert.deepEqual(pngSize(out, zero(pictured.without).final, `the temple without local at ${at}`), size, `the frame without local is ${at}`);
  const hashes = { with: zero(pictured.with).pixel_hash, without: zero(pictured.without).pixel_hash };
  assert.notEqual(hashes.with, hashes.without, `local ${JSON.stringify(LOCAL)} changes the temple's frame at ${at}: what is timed is local at work, not a pass left out`);

  const early = unfit(fingerprint());
  if (early.length) { t.skip(`INCONCLUSIVE: local's GPU time counts only on a reference Mac on mains, Low Power Mode off, thermal state nominal: ${early.join('; ')}; nothing was timed`); return null; }

  const once = (k) => {
    const order = k % 2 ? ['without', 'with'] : ['with', 'without'];
    const mark = idleMark();
    const start = loadNow();
    const replies = draw(built.bin, out, order.map((side) => ({ ...sides[side], timings: true })));
    const idle = idleSince(mark);
    const end = loadNow();
    const frames = Object.fromEntries(order.map((side, j) => [side, framesOf(replies[j], `run ${k}: the temple ${side} local at ${at}`)]));
    for (const side of order) {
      assert.equal(frames[side].length, FRAMES, `run ${k}: the temple ${side} local at ${at} draws ${FRAMES} frames`);
      assert.equal(zero(frames[side]).pixel_hash, hashes[side], `run ${k}: the timed temple ${side} local draws the frame checked above`);
    }
    const withMs = median(gpuMs(frames.with, `run ${k}: the temple with local at ${at}`));
    const withoutMs = median(gpuMs(frames.without, `run ${k}: the temple without local at ${at}`));
    return { added: Math.max(0, withMs - withoutMs), withMs, withoutMs, idle, load: { start, end } };
  };
  once(0);
  const runs = [1, 2, 3, 4, 5].map(once);
  const loads = runs.map((run) => run.load);
  const idle = runs.map((run) => run.idle);
  assert.ok(loads.every((load) => load.start > CORES && load.end > CORES), `the one-minute load the judge reads is planted at ${PLANTED_LOAD}, above the ${CORES} cores, at each run's start and end: ${JSON.stringify(loads)}`);

  const machine = fingerprint();
  const verdict = judgeLimit({ limit, runs: runs.map((run) => run.added), fingerprint: machine, loads, idle });
  t.diagnostic(`${ID} at ${at}: median gpu_ms with and without local, run by run: ${runs.map((run) => `${run.withMs.toFixed(4)} and ${run.withoutMs.toFixed(4)}, ${run.idle} thousandths idle`).join('; ')}`);
  t.diagnostic(`${ID} at ${at}: ${verdict.status} against ${limit} ms${verdict.reason ? `: ${verdict.reason}` : ''}`);
  const excused = [...unfit(machine), ...short(idle)];
  if (verdict.status === 'INCONCLUSIVE' && excused.length) { t.skip(`INCONCLUSIVE: ${excused.join('; ')}; the judge: ${verdict.reason}`); return null; }
  return { verdict, message: `${ID}: local adds ${runs.map((run) => run.added.toFixed(4)).join(', ')} ms of GPU a frame at ${at} over five runs, each with a core or more idle on a fit reference Mac; the budget is ${limit} ms: ${verdict.status}${verdict.reason ? `: ${verdict.reason}` : ''}` };
}

test('#971.ae60e422 local adds under 0.6 ms of GPU a frame at 1920 × 1080 to the same frame without it, in five runs after a warm-up', (t) => {
  const judged = budget(t, BUDGETS[0]);
  if (judged) assert.equal(judged.verdict.status, 'PASS', judged.message);
});

test('#971.ae60e422 local adds under 2 ms of GPU a frame at 3840 × 2160 to the same frame without it, in five runs after a warm-up', (t) => {
  const judged = budget(t, BUDGETS[1]);
  if (judged) assert.equal(judged.verdict.status, 'PASS', judged.message);
});
