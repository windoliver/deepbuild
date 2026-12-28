import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { ID, WARM_FRAMES, built, holdsLimit, measured } from './helpers.mjs';

const TIMEOUT = 8 * 3_600_000;

describe(`${ID[2]} the 10,000-item heavy.scene authoring and undo benchmark: 200 value patches and their 200 undos`, () => {
  let reading;
  let unread = '';
  before(() => {
    try {
      built(['--bin', 'deep-show', '--bin', 'deep-canvas']);
      reading = measured('heavy');
      console.log(`heavy.scene: ${reading.items} items; ${reading.unapplied.length} patches or undos not applied; machine ${JSON.stringify(reading.fingerprint)}`);
    } catch (error) {
      unread = error.message;
    }
  }, { timeout: TIMEOUT });

  const read = () => {
    if (unread) assert.fail(unread);
    assert.deepEqual(reading.unapplied, [], `every patch and undo applies:\n${reading.unapplied.slice(0, 10).join('\n')}`);
    assert.ok(reading.items >= 10_000, `heavy.scene holds 10,000 placed items, got ${reading.items}`);
    return reading;
  };

  test(`${ID[2]} each patch's apply, read from its reply's timing.apply_ms, holds 0.5 ms at p95 in each of five runs on the reference Mac`, () => {
    const r = read();
    assert.equal(r.patch_timing_missing, 0, `every patch reply carries timing.apply_ms when its call includes "timing"; ${r.patch_timing_missing} did not`);
    holdsLimit('heavy.scene patch apply p95 (ms)', { ...r.patch_p95_ms, fingerprint: r.fingerprint }, 0.5);
  });

  test(`${ID[2]} merging two writers' revisions of the 10,000-item heavy.scene takes under 25 ms in each of five runs on the reference Mac`, () => {
    const r = read();
    holdsLimit('heavy.scene merge (ms)', { ...r.merge_ms, fingerprint: r.fingerprint }, 25);
  });

  test(`${ID[2]} live heap bytes grow by at most 4 MiB over the 200 patches and their 200 undos in each of five runs on the reference Mac`, () => {
    const r = read();
    assert.ok(r.heap_growth_mib.runs.every(Number.isFinite), `INCONCLUSIVE: the footprint call read no heap: ${JSON.stringify(r.heap_growth_mib.runs)}`);
    holdsLimit('heavy.scene live heap growth (MiB)', { ...r.heap_growth_mib, fingerprint: r.fingerprint }, 4);
  });

  test(`${ID[2]} after ${WARM_FRAMES} warm-up frames, every frame's evaluation of heavy.scene makes zero heap allocations by the counting allocator, its channel evaluated every frame`, () => {
    const r = read();
    assert.ok(r.frames.every((run) => run.length > WARM_FRAMES), `each run reports its frames: ${r.frames_reply ?? r.frames.map((run) => run.length).join(', ')}`);
    for (const [k, run] of r.frames.entries()) {
      const after = run.slice(WARM_FRAMES);
      assert.ok(after.every((f) => Number.isInteger(f.allocs)), `run ${k + 1}: every frame reports the counting allocator's count`);
      assert.ok(after.every((f) => f.ran > 0), `run ${k + 1}: every frame after warm-up evaluates something (its channel moves a box): ran ${after.map((f) => f.ran).join(', ')}`);
      const allocating = after.filter((f) => f.allocs !== 0).map((f) => `frame ${f.frame}: ${f.allocs} heap allocations`);
      assert.deepEqual(allocating, [], `run ${k + 1}: no frame after warm-up allocates:\n${allocating.slice(0, 10).join('\n')}`);
    }
  });
});
