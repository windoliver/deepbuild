import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';

const planted = 2 * Math.max(os.cpus().length, os.availableParallelism()) + 1;
os.loadavg = () => [planted, planted, planted];
syncBuiltinESMExports();
