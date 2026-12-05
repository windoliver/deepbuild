import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';

export const CORES = os.cpus().length;
export const PINNED_LOAD = 2 * CORES + 1;

os.loadavg = () => [PINNED_LOAD, PINNED_LOAD, PINNED_LOAD];
syncBuiltinESMExports();
