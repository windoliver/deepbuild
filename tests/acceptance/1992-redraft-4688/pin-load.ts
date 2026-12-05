import { createRequire, syncBuiltinESMExports } from 'node:module';

interface OsModule { loadavg: () => number[]; cpus: () => unknown[] }

const os = createRequire(import.meta.url)('node:os') as OsModule;

export const CORES = os.cpus().length;
export const PINNED_LOAD = CORES + 8;

os.loadavg = () => [PINNED_LOAD, PINNED_LOAD, PINNED_LOAD];
syncBuiltinESMExports();

export const oneMinuteLoad = (): number => os.loadavg()[0] ?? Number.NaN;
