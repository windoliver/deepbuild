import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';

const pinned = 2 * os.cpus().length + 1;
os.loadavg = () => [pinned, pinned, pinned];
syncBuiltinESMExports();
