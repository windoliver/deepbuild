import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';

const mode = process.env.PLANT_4689_COUNTERS ?? 'planted';
const cores = Number(process.env.PLANT_4689_CORES);
const load = Number(process.env.PLANT_4689_LOAD);
const planted = Number(process.env.PLANT_4689_IDLE);
if (!Number.isSafeInteger(cores) || cores < 1) throw Error(`counters.mjs needs PLANT_4689_CORES, got ${process.env.PLANT_4689_CORES}`);
if (!Number.isFinite(load) || load < 0) throw Error(`counters.mjs needs PLANT_4689_LOAD, got ${process.env.PLANT_4689_LOAD}`);
if (!['planted', 'from-load'].includes(mode)) throw Error(`counters.mjs knows PLANT_4689_COUNTERS planted or from-load, got ${mode}`);
const idle = mode === 'from-load' ? Math.min(cores, Math.max(0, cores - load)) : planted;
if (!(idle >= 0 && idle <= cores)) throw Error(`counters.mjs needs PLANT_4689_IDLE from 0 to the cores, got ${process.env.PLANT_4689_IDLE}`);

const share = idle / cores;
const { model, speed } = os.cpus()[0] ?? { model: 'planted', speed: 0 };
const times = () => {
  const k = Math.floor(performance.now() * 1000);
  return { user: Math.round((1 - share) * k), nice: 0, sys: 0, idle: Math.round(share * k), irq: 0 };
};
os.cpus = () => Array.from({ length: cores }, () => ({ model, speed, times: times() }));
os.availableParallelism = () => cores;
os.loadavg = () => [load, load, load];
syncBuiltinESMExports();

for (const name of Object.keys(process.env)) if (name === 'NODE_OPTIONS' || name.startsWith('PLANT_4689_')) delete process.env[name];
