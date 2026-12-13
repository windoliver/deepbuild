import { createRequire, syncBuiltinESMExports } from 'node:module';

const require = createRequire(import.meta.url);
const os = require('node:os');
const pinned = 2 * os.cpus().length + 1;
os.loadavg = () => [pinned, pinned, pinned];
syncBuiltinESMExports();
