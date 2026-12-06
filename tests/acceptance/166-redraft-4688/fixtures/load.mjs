import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';

const load = Number(process.env.PLANT_166_LOAD);
if (!Number.isFinite(load) || load <= 0) throw Error(`load.mjs needs PLANT_166_LOAD above 0, got ${process.env.PLANT_166_LOAD}`);
os.loadavg = () => [load, load, load];
syncBuiltinESMExports();
