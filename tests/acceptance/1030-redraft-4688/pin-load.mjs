import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';

const above = Math.max(1, os.cpus().length) * 2 + 1;
os.loadavg = () => [above, above, above];
syncBuiltinESMExports();
