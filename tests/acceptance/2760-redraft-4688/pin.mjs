import os from 'node:os';
import { syncBuiltinESMExports } from 'node:module';

const planted = os.cpus().length * 8 + 64;
os.loadavg = () => [planted, planted, planted];
syncBuiltinESMExports();
