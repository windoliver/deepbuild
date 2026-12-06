import { createRequire, syncBuiltinESMExports } from 'node:module';

const os = createRequire(import.meta.url)('node:os') as { cpus(): unknown[]; loadavg(): number[] };

export const CORES = os.cpus().length;
export const PINNED_LOAD = 2 * CORES + 1;

os.loadavg = (): number[] => [PINNED_LOAD, PINNED_LOAD, PINNED_LOAD];
syncBuiltinESMExports();

export const oneMinuteLoad = (): number => os.loadavg()[0]!;
