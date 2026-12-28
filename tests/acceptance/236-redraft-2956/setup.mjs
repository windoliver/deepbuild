import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openAsks } from '../../../packages/asks/dist/index.js';
import { openRecord } from '../../../packages/record/dist/index.js';
import { openSupervisor } from '../../../packages/supervisor/dist/index.js';

const [, , rounds, plant] = process.argv;
const p95 = (xs) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1];
const spin = (ms) => {
  const until = performance.now() + ms;
  while (performance.now() < until);
};
const bare = () => new Promise((resolve, reject) => {
  const t0 = performance.now();
  const child = spawn('/usr/bin/true', [], { stdio: 'ignore' });
  child.on('error', reject);
  child.on('exit', (code) => (code === 0 ? resolve(performance.now() - t0) : reject(Error(`a bare /usr/bin/true exited ${code}`))));
});

const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dh236r-')));
const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 172_800_000 } } } });
let n = 0;
const check = async (argv) => {
  const run = `run:01K74FKZVK8Q2X5R7S${String(n).padStart(8, '0')}`;
  const cwd = join(dir, String(n++));
  mkdirSync(cwd);
  const t0 = performance.now();
  if (plant === 'slow-setup') spin(450);
  const started = await sup.start({ run, cwd, argv });
  if (started.status !== 'started') throw Error(`${run} did not start: ${JSON.stringify(started)}`);
  const exit = await sup.wait(run);
  const ms = performance.now() - t0;
  await sup.cleanup(run);
  return { ms, exit };
};
try {
  const outside = join(dir, 'outside');
  const escape = await check(['/usr/bin/touch', outside]);
  if (escape.exit.code === 0 || existsSync(outside)) throw Error(`a supervised check wrote ${outside}, outside its folder: its start set up no sandbox, so its time is not sandbox setup's`);
  for (let i = 0; i < 3; i++) {
    await check(['/usr/bin/true']);
    await bare();
  }
  const supervised = [];
  const direct = [];
  for (let i = 0; i < Number(rounds); i++) {
    const { ms, exit } = await check(['/usr/bin/true']);
    if (exit.code !== 0) throw Error(`a supervised /usr/bin/true exited ${exit.code} ${exit.signal}`);
    supervised.push(ms);
    direct.push(await bare());
  }
  console.log(JSON.stringify({ rounds: supervised.length, supervisedP95Ms: p95(supervised), bareP95Ms: p95(direct), addedMs: p95(supervised) - p95(direct) }));
} finally {
  await sup.close();
  await record.close();
  rmSync(dir, { recursive: true, force: true });
}
