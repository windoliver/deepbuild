import { createRequire, syncBuiltinESMExports } from 'node:module';

const os = createRequire(import.meta.url)('node:os');

export const cores = os.cpus().length;
export const plantedLoad = 2 * cores;

os.loadavg = () => [plantedLoad, plantedLoad, plantedLoad];
syncBuiltinESMExports();

export const loadNow = () => os.loadavg()[0];
