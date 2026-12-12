import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';

const load = Number(process.env.PIN_267_LOAD);
if (!Number.isFinite(load) || load <= os.cpus().length) throw Error(`pin-load.mjs needs PIN_267_LOAD above the ${os.cpus().length} cores, got ${process.env.PIN_267_LOAD}`);
os.loadavg = () => [load, load, load];
syncBuiltinESMExports();
