import os from 'node:os';
import { syncBuiltinESMExports } from 'node:module';

export const PLANTED_LOAD = Math.max(4 * os.cpus().length, 64) + 0.5;

os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();
