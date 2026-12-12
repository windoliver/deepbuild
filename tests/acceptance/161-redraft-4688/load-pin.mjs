import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';

const planted = os.cpus().length * 4 + 8;
os.loadavg = () => [planted, planted, planted];
syncBuiltinESMExports();
