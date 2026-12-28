import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import {
  FIRST_FRAME_LIMIT_MS, FRAME_LIMIT_MS, LAB, PLAYER_LIMIT_BYTES, PROBE, RUNS, TEST_MS, bench, exportWeb, judge, labDoc, labTrack, openChrome,
  playerSize, ready, scratch, serve, show, timed,
} from './helpers.mjs';

const work = scratch('lab');
after(() => work.remove());
let lab = null;
function labBundle() {
  if (lab) return lab;
  const evidence = join(work.dir, 'evidence');
  mkdirSync(evidence, { recursive: true });
  const out = join(work.dir, 'bundle');
  lab = { out, receipt: exportWeb(evidence, labDoc(evidence), out, labTrack()) };
  return lab;
}

const PASS = `(async () => { const p = document.querySelector('deep-player'); const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
  p.pause(); p.currentTime = 0; await frame();
  const before = (await p.probe()).frames; const t0 = performance.now();
  for (let k = 1; k <= ${LAB.steps}; k++) { p.currentTime = k / 60; await frame(); }
  const ms = performance.now() - t0; const r = await p.probe();
  return { ms, frames: r.frames - before, step: r.step, stopped: r.stopped }; })()`;

// deadline: one cold cargo build of deep-show and deep-logic, then six loads of the lab in Chrome; an hour is a hang
test("#172.1e1f958d the lab's player is under 12 MB compressed without fonts and assets, and the lab reaches its first frame in Chrome in under 3 s", { timeout: TEST_MS }, async (t) => {
  const { out } = labBundle();
  const size = playerSize(out);
  console.log(`the lab's player, Brotli 11: ${JSON.stringify(size)}`);
  assert.ok(size.total < PLAYER_LIMIT_BYTES, `FAIL: the lab's player is ${size.total} B at Brotli 11 (its WebAssembly ${size.wasm.brotli} B, its page glue ${size.glue.brotli} B), not under ${PLAYER_LIMIT_BYTES} B`);
  const server = await serve(out);
  const chrome = await openChrome();
  try {
    const runs = [];
    for (let k = 0; k <= RUNS; k++) {
      const run = await timed(async () => {
        const page = await chrome.page(`${server.origin}/index.html`, LAB.size);
        try {
          await ready(page, `the lab, load ${k}`);
          const p = await page.evaluate(PROBE);
          assert.ok(Number.isFinite(p.first_frame_ms), `FAIL: the lab's player was ready with no first frame drawn (first_frame_ms ${p.first_frame_ms})`);
          return { reading: p.first_frame_ms, note: `backend ${p.backend}, ready at ${p.ready_ms} ms` };
        } finally {
          await page.close();
        }
      })();
      show("the lab's first frame", k, run);
      if (k > 0) runs.push(run);
    }
    judge(t, "the lab's first frame in Chrome, under 3 s", FIRST_FRAME_LIMIT_MS, runs, bench.fingerprint());
  } finally {
    await chrome.close();
    server.stop();
  }
});

// deadline: one cold cargo build, the lab's export, then six passes of its 600 steps at 1080p in Chrome; an hour is a hang
test("#172.1e1f958d the lab steps and draws at 60 fps at 1080p in Chrome", { timeout: TEST_MS }, async (t) => {
  const { out } = labBundle();
  const server = await serve(out);
  const chrome = await openChrome();
  try {
    const page = await chrome.page(`${server.origin}/index.html`, LAB.size);
    await ready(page, 'the lab at 1080p');
    const runs = [];
    for (let k = 0; k <= RUNS; k++) {
      const run = await timed(async () => {
        const pass = await page.evaluate(PASS);
        assert.equal(pass.stopped ?? null, null, `FAIL: the lab stopped in pass ${k}: ${JSON.stringify(pass.stopped)}`);
        assert.equal(pass.step, LAB.steps, `FAIL: the lab's pass ${k} ended at step ${pass.step}, not ${LAB.steps}`);
        assert.equal(pass.frames, LAB.steps, `FAIL: the lab's pass ${k} drew ${pass.frames} frames for its ${LAB.steps} steps`);
        return { reading: pass.ms / LAB.steps, note: `${pass.frames} frames in ${pass.ms.toFixed(0)} ms, ${((1000 * pass.frames) / pass.ms).toFixed(1)} fps` };
      })();
      show("the lab's frame time at 1080p", k, run);
      if (k > 0) runs.push(run);
    }
    await page.close();
    judge(t, `the lab's step and draw at 1080p, within ${FRAME_LIMIT_MS.toFixed(3)} ms a frame (60 fps)`, FRAME_LIMIT_MS, runs, bench.fingerprint());
  } finally {
    await chrome.close();
    server.stop();
  }
});
