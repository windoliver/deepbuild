import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';

const load = Number(process.env.DEEP_194_PINNED_LOAD);
const cores = os.cpus().length;
if (!Number.isFinite(load) || load <= cores) throw Error(`pin-load.mjs needs DEEP_194_PINNED_LOAD above this machine's ${cores} cores, got ${process.env.DEEP_194_PINNED_LOAD}`);
os.loadavg = () => [load, load, load];
syncBuiltinESMExports();
