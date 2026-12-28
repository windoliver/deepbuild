// Planted counters for #1830 AC2 under #4609, loaded with `--import` through NODE_OPTIONS: os.loadavg answers PLANT_LOAD;
// with PLANT_IDLE set, os.cpus answers this machine's count of cores, whose ticks show PLANT_IDLE cores idle and the rest
// busy, ticking with the clock. Every module the process imports reads them, so a redraft's idle, from the kernel's
// per-core counters as os.cpus gives them, reads PLANT_IDLE cores whatever the machine is doing. Without PLANT_IDLE the
// counters stay the machine's.
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';

const load = Number(process.env.PLANT_LOAD);
if (!Number.isFinite(load) || load < 0) throw Error(`counters.mjs needs PLANT_LOAD, got ${process.env.PLANT_LOAD}`);
if (process.env.PLANT_IDLE !== undefined) {
  const cores = os.availableParallelism();
  const idle = Number(process.env.PLANT_IDLE);
  if (!(idle >= 0 && idle <= cores)) throw Error(`counters.mjs needs PLANT_IDLE from 0 to ${cores}, got ${process.env.PLANT_IDLE}`);
  const share = idle / cores;
  const { model, speed } = os.cpus()[0] ?? { model: 'planted', speed: 0 };
  const times = () => {
    const k = Math.floor(performance.now() * 1000);
    return { user: Math.round((1 - share) * k), nice: 0, sys: 0, idle: Math.round(share * k), irq: 0 };
  };
  os.cpus = () => Array.from({ length: cores }, () => ({ model, speed, times: times() }));
}
os.loadavg = () => [load, load, load];
syncBuiltinESMExports();
