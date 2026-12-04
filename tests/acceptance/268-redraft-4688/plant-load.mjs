import { createRequire, syncBuiltinESMExports } from 'node:module';

const os = createRequire(import.meta.url)('node:os');
const planted = 3 * os.cpus().length + 8;
os.loadavg = () => [planted, planted, planted];
syncBuiltinESMExports();
