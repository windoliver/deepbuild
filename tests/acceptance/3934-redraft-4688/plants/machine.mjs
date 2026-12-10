import { readFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';

const file = process.env.PLANT_3934_MACHINE;
if (!file) throw Error('machine.mjs needs PLANT_3934_MACHINE, the file holding {"cores", "idle", "load"}');
const { model, speed } = os.cpus()[0] ?? { model: 'planted', speed: 0 };
let given = null;
const read = () => {
  try {
    const next = JSON.parse(readFileSync(file, 'utf8'));
    if (Number.isSafeInteger(next.cores) && next.cores >= 1 && next.idle >= 0 && next.idle <= next.cores && next.load >= 0) given = next;
  } catch {}
  if (!given) throw Error(`machine.mjs can't read ${file}`);
  return given;
};
let counted = null;
const counters = () => {
  const { cores, idle } = read();
  const now = Math.floor(performance.now());
  const idleMilli = Math.round(idle * 1000);
  if (!counted || counted.cores !== cores) counted = { cores, at: now, busy: 0, idle: 0 };
  const ms = now - counted.at;
  counted.busy += ms * (cores * 1000 - idleMilli);
  counted.idle += ms * idleMilli;
  counted.at = now;
  return Array.from({ length: cores }, () => ({ model, speed, times: { user: counted.busy, nice: 0, sys: 0, idle: counted.idle, irq: 0 } }));
};
os.cpus = counters;
os.availableParallelism = () => read().cores;
os.loadavg = () => { const { load } = read(); return [load, load, load]; };
syncBuiltinESMExports();
