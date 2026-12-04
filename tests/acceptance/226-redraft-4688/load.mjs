import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';

export const PLANTED_LOAD = 4 * os.cpus().length + 0.5;
os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();
