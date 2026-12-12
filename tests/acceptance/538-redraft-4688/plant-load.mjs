import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';

const load = Number(process.env.PLANT_538_LOAD);
const cores = os.cpus().length;
if (!Number.isFinite(load) || load <= cores) throw Error(`plant-load.mjs needs PLANT_538_LOAD above the machine's ${cores} cores, got ${process.env.PLANT_538_LOAD}`);
os.loadavg = () => [load, load, load];
syncBuiltinESMExports();
