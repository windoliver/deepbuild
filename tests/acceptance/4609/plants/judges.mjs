import { availableParallelism } from 'node:os';
import { judgeLimit } from '../../../../scripts/benchmark.mjs';

export const judgeReadingTheLoad = (args) => judgeLimit({
  ...args,
  idle: args.loads.map(({ start, end }) => Math.max(0, Math.round(1000 * (availableParallelism() - Math.max(start, end))))),
});

export const readingTakenOnceAfterTheRun = (run) => ({ ...run, idle: Math.max(0, Math.round(1000 * (availableParallelism() - run.loadEnd))) });

export const readerAnsweringEveryCoreIdle = (run) => ({ ...run, idle: Number.isFinite(run.idle) && run.idle >= 0 ? run.idle : 1000 * availableParallelism() });
