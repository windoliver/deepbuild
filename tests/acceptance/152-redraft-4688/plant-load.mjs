import os from 'node:os';
import { syncBuiltinESMExports } from 'node:module';

const planted = 4 * os.cpus().length + 1;
os.loadavg = () => [planted, planted, planted];
syncBuiltinESMExports();
