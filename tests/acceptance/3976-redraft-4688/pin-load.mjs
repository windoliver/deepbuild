import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';

const pinned = Number(process.env.PIN_3976_LOAD);
const cores = os.cpus().length;
if (!(Number.isFinite(pinned) && pinned > cores)) throw Error(`pin-load.mjs needs PIN_3976_LOAD above this machine's ${cores} cores, got ${process.env.PIN_3976_LOAD}`);
os.loadavg = () => [pinned, pinned, pinned];
syncBuiltinESMExports();
