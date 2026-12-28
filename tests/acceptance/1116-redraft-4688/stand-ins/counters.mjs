import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';

const cores = Number(process.env.PLANT_1116_CORES);
const idle = Number(process.env.PLANT_1116_IDLE);
const load = Number(process.env.PLANT_1116_LOAD);

if (process.env.PLANT_1116_CORES !== undefined) {
  if (!Number.isSafeInteger(cores) || cores < 1 || !(idle >= 0 && idle <= cores) || !(load >= 0)) {
    throw Error(`counters.mjs needs PLANT_1116_CORES, PLANT_1116_IDLE from 0 to the cores and PLANT_1116_LOAD, got ${cores}, ${idle} and ${load}`);
  }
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
}
