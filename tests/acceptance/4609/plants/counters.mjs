import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';

const counters = process.env.PLANT_4609_COUNTERS ?? 'planted';
const load = Number(process.env.PLANT_4609_LOAD);
if (!Number.isFinite(load) || load < 0) throw Error(`counters.mjs needs PLANT_4609_LOAD, got ${process.env.PLANT_4609_LOAD}`);

if (counters !== 'real') {
  const cores = Number(process.env.PLANT_4609_CORES);
  const idle = Number(process.env.PLANT_4609_IDLE ?? 0);
  if (!Number.isSafeInteger(cores) || cores < 1 || !(idle >= 0 && idle <= cores)) {
    throw Error(`counters.mjs needs PLANT_4609_CORES and PLANT_4609_IDLE from 0 to the cores, got ${cores} and ${idle}`);
  }
  const share = idle / cores;
  const { model, speed } = os.cpus()[0] ?? { model: 'planted', speed: 0 };
  const times = () => {
    const k = Math.floor(performance.now() * 1000);
    return { user: Math.round((1 - share) * k), nice: 0, sys: 0, idle: Math.round(share * k), irq: 0 };
  };
  os.cpus = counters === 'unreadable' ? () => [] : () => Array.from({ length: cores }, () => ({ model, speed, times: times() }));
  os.availableParallelism = () => cores;
}
os.loadavg = () => [load, load, load];
syncBuiltinESMExports();
