import assert from 'node:assert/strict';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { test } from 'node:test';
import { AC, CASE, CORPUS, PLAYER, inconclusive, load, manifest, removeTemp, requireBuilt, requireReferenceMac, shortTemp } from './helpers.mjs';

const WINDOW_MS = 20_000;
const HALF_MS = WINDOW_MS / 2;

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

function gone(pid) {
  try { process.kill(pid, 0); return false; } catch (error) { return error.code !== 'EPERM'; }
}

async function exitOf(hub, ms) {
  const deadline = performance.now() + ms;
  let ended = false;
  hub.exit.then(() => { ended = true; });
  while (!ended && !gone(hub.pid) && performance.now() < deadline) await pause(10);
  return ended || gone(hub.pid);
}

async function runInFlight(play, hub, ms) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    const all = await play.events(hub);
    const open = all.find((e) => e.kind === 'run.started' && !all.some((f) => f.kind === 'run.finished' && f.data.run === e.data.run));
    if (open) return open;
    await pause(100);
  }
  return undefined;
}

test(`${AC[2]} the hub's SIGTERM stop with one check run of mode-hub-killed's claim in flight ends in under 10 s, half its 20 s window`, { timeout: 15 * 60_000 }, async () => {
  const model = requireReferenceMac();
  requireBuilt();
  const play = await import(PLAYER);
  const c = manifest().cases.find((one) => one.id === CASE);
  const tmp = shortTemp('a4877-');
  const before = process.env.TMPDIR;
  process.env.TMPDIR = tmp;
  const owned = new play.Owned();
  try {
    const w = play.makeWorld(owned, join(CORPUS, c.dir, 'base'), { drafts: c.drafts, readings: c.readings, installs: c.setup?.installs });
    const hub = await play.startHub(owned, w);
    const s = new play.Session(owned, w);
    await s.start();
    await s.typed(c.prompt);
    await play.commitTree(w, s, play.filesOf(join(CORPUS, c.dir, 'head')), `${CASE} claim 1`);
    const stopping = s.stop(c.stop);
    const run = await runInFlight(play, hub, 120_000);
    if (!run) inconclusive(`no check run of the claim started within 120 s, so the hub could not be stopped with one in flight (load ${load()})`);
    const loadAtStop = load();
    const sent = performance.now();
    process.kill(hub.pid, 'SIGTERM');
    const ended = await exitOf(hub, 90_000);
    const ms = Math.round(performance.now() - sent);
    await Promise.race([stopping, pause(30_000)]);
    const reading = `${model}, load ${loadAtStop} at the SIGTERM, run ${run.data.run} in flight: the hub ${ended ? `exited ${ms} ms after its SIGTERM` : `had not exited ${ms} ms after its SIGTERM`}; hub stderr tail: ${hub.stderr().slice(-600)}`;
    console.log(`reading: ${reading}`);
    assert.ok(ended, `the hub exits after its SIGTERM: ${reading}`);
    assert.ok(ms < HALF_MS, `the stop takes under ${HALF_MS} ms, half the hub's ${WINDOW_MS} ms window: ${reading}`);
  } finally {
    await owned.stop();
    process.env.TMPDIR = before;
    if (before === undefined) delete process.env.TMPDIR;
    removeTemp(tmp);
  }
});
