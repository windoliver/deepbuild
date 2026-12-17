import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';

const cores = Math.max(os.cpus().length, os.availableParallelism());
const pinned = 2 * cores + 1;
os.loadavg = () => [pinned, pinned, pinned];
syncBuiltinESMExports();
