import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { CALLS, LIMIT_MS, RUNS, SIZE, buildShow, reading, tilde } from './reading.mjs';

const ID = '#3017.c9b75e03';

const CORES = os.cpus().length;
const PINNED = CORES * 4 + 8;
os.loadavg = () => [PINNED, PINNED, PINNED];
syncBuiltinESMExports();
const bench = await import('../../../scripts/benchmark.mjs');

const show = (value) => JSON.stringify(value);

async function anotherGpuJob(home) {
  const job = spawn(process.execPath, ['-e', "process.stdin.resume(); process.stdin.on('end', () => process.exit(0));"], { stdio: ['pipe', 'ignore', 'ignore'] });
  await once(job, 'spawn');
  const dir = join(home, '.cache', 'deepbuild-gpu');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'lease'), String(job.pid));
  return {
    pid: job.pid,
    file: join(dir, 'lease'),
    stop: async () => {
      if (job.exitCode !== null || job.signalCode !== null) return;
      const exited = once(job, 'exit');
      job.stdin.end();
      await exited;
    },
  };
}

test(
  `${ID} the visible table adds under 5 ms to a render-back at 1936 x 1584, judged on five runs after a warm-up, and a reading taken while another GPU job holds the GPU lease reads INCONCLUSIVE, never a number`,
  // deadline: the release build is bounded at 14 minutes and the six runs take about a minute; the folder ends inside 18
  { timeout: 1_080_000 },
  async (t) => {
    assert.ok(os.loadavg()[0] > CORES, `the one-minute load is pinned above the ${CORES} cores, at ${os.loadavg()[0]}`);
    if (process.platform !== 'darwin') {
      t.skip(`INCONCLUSIVE: render-back draws a 3D revision and its object-ID pass on macOS's Metal device; this is ${process.platform}`);
      return;
    }
    const built = buildShow();
    assert.equal(built.error, undefined, `deep-show builds for release: ${built.error}`);
    const childHome = mkdtempSync(join(os.tmpdir(), 'deep-3017r-home-'));
    const plantHome = mkdtempSync(join(os.tmpdir(), 'deep-3017r-held-'));
    try {
      const job = await anotherGpuJob(plantHome);
      let held;
      try {
        held = await reading({ home: plantHome, bin: built.bin, childHome, bench, loadavg: os.loadavg });
        assert.equal(readFileSync(job.file, 'utf8'), String(job.pid), 'the other GPU job still holds its lease after the reading');
      } finally {
        await job.stop();
      }
      console.log(`PROOF ${ID} a reading while process ${job.pid} holds the GPU lease: ${show(held)}`);
      assert.equal(held.status, 'INCONCLUSIVE', `a reading taken while another GPU job holds the lease reads INCONCLUSIVE: ${show(held)}`);
      assert.match(held.reason, new RegExp(`process ${job.pid}\\b`), `its reason names the job holding the lease: ${held.reason}`);
      assert.equal(held.runs, undefined, `it gives no number: ${show(held)}`);
      assert.equal(held.renders, 0, `no render-back was timed while the lease was held: ${show(held)}`);

      const read = await reading({ home: os.homedir(), bin: built.bin, childHome, bench, loadavg: os.loadavg });
      if (read.status === 'INCONCLUSIVE') {
        console.log(`PROOF ${ID} the reading: INCONCLUSIVE, ${tilde(read.reason)}`);
        t.skip(`INCONCLUSIVE: ${tilde(read.reason)}`);
        return;
      }
      const machine = bench.fingerprint();
      const { runs, loads, idle } = read;
      const verdict = bench.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
      console.log(`PROOF ${ID} ${RUNS} runs of ${CALLS} render-backs at ${SIZE.join(' x ')} with the table and ${CALLS} planted visible_table_as_boxes, ms added a render-back ${runs.map((r) => r.toFixed(3)).join(', ')} against ${LIMIT_MS}; walls ${read.spans.map((s) => `${s.tableMs.toFixed(0)}/${s.boxesMs.toFixed(0)}`).join(', ')} ms; cores idle ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}; 1-minute loads (pinned) ${loads.map((l) => `${l.start}-${l.end}`).join(', ')}; lease ${read.lease}; tables ${show(read.tables)}; machine ${show(machine)}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`);
      assert.notEqual(verdict.status, 'FAIL', `the table adds more than ${LIMIT_MS} ms to a render-back at ${SIZE.join(' x ')}: ${verdict.reason}; runs ${runs.join(', ')}`);
      assert.notEqual(verdict.status, 'BLOCKED', `the judge refused the runs: ${verdict.reason}`);
      if (verdict.status === 'PASS') return;
      const fit = bench.judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine, loads: runs.map(() => ({ start: 0, end: 0 })), idle: runs.map(() => 1000) }).status !== 'INCONCLUSIVE';
      const spare = idle.every((cores) => Number.isFinite(cores) && cores >= 1000);
      if (fit && spare) {
        assert.notEqual(verdict.status, 'INCONCLUSIVE', `on a fit reference Mac with at least one core idle over every run (${idle.join(', ')} thousandths) the judge read INCONCLUSIVE beside a pinned load of ${PINNED} on ${CORES} cores: ${verdict.reason}`);
        return;
      }
      t.skip(`INCONCLUSIVE: ${verdict.reason}`);
    } finally {
      rmSync(childHome, { recursive: true, force: true });
      rmSync(plantHome, { recursive: true, force: true });
      rmSync(built.dir, { recursive: true, force: true });
    }
  },
);
