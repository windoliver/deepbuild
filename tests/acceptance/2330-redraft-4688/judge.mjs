import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { CHECKOUT, assert } from './helpers.mjs';

export const PINNED_LOAD = os.cpus().length * 2 + 1;
os.loadavg = () => [PINNED_LOAD, PINNED_LOAD, PINNED_LOAD];
syncBuiltinESMExports();

const { fingerprint, idleMark, idleSince, judgeLimit } = await import(pathToFileURL(join(CHECKOUT, 'scripts', 'benchmark.mjs')).href);

const RUNS = 5;
const cores = (idle) => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

export async function judged(t, name, limit, run) {
  await run();
  const runs = [];
  const loads = [];
  const idle = [];
  for (let k = 0; k < RUNS; k++) {
    const start = os.loadavg()[0];
    const mark = idleMark();
    runs.push(await run());
    idle.push(idleSince(mark));
    loads.push({ start, end: os.loadavg()[0] });
  }
  const machine = fingerprint();
  const verdict = judgeLimit({ limit, runs, fingerprint: machine, loads, idle });
  const zeros = runs.map(() => 0);
  const fit = judgeLimit({ limit: 1, runs: zeros, fingerprint: machine, loads: runs.map(() => ({ start: 0, end: 0 })), idle: runs.map(() => 1000) }).status === 'PASS';
  const unloaded = idle.every((c) => c !== null && c >= 1000);
  const readable = judgeLimit({ limit: 1, runs: zeros, fingerprint: machine, loads, idle });
  const told = `${name}: five runs ${runs.map((x) => x.toFixed(1)).join(', ')} ms against ${limit} ms, cores idle over each ${cores(idle)}, one-minute load pinned at ${PINNED_LOAD} on ${os.cpus().length} cores: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  t.diagnostic(told);
  assert.notEqual(verdict.status, 'FAIL', told);
  if (verdict.status === 'PASS') return;
  assert.equal(verdict.status, 'INCONCLUSIVE', told);
  if (fit && unloaded) assert.equal(readable.status, 'PASS', `on a fit reference Mac with a core or more idle over every run, the judge must read these runs by their idle cores: ${readable.reason ?? readable.status}; ${told}`);
  t.skip(`INCONCLUSIVE ${told}`);
}
