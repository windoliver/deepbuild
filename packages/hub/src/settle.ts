// Each thread's start-up leaves garbage V8 keeps while the thread idles: one collection once the thread is
// warm returns it, so an idle hub holds only what it uses.
export const COLLECTOR = '--expose-gc';

export const HUB_COLLECTION = ['--memory-reducer-gc-count=0', '--no-incremental-marking'];

export const SPACE_EFFICIENT_MALLOC = { MallocSpaceEfficient: '1' };

export function leaveSpaceEfficientMallocToTheHub(): void {
  delete process.env.MallocSpaceEfficient;
}

export function relaunchWithHubCollection(): void {
  const missing = HUB_COLLECTION.filter((flag) => !process.execArgv.includes(flag));
  if (process.platform === 'win32' || !missing.length || !process.execve) return;
  process.execve(process.execPath, [process.execPath, ...process.execArgv, ...missing, ...process.argv.slice(1)], process.env);
}

type Collect = (options: { type: 'major'; execution: 'sync'; flavor: 'last-resort' }) => void;
export const collects = (): boolean => typeof (globalThis as { gc?: unknown }).gc === 'function';

const NO_JIT = '--jitless';

export function relaunchCollectingWithoutJit(): void {
  if (process.platform === 'win32' || collects() || !process.execve) return;
  process.execve(process.execPath, [process.execPath, ...process.execArgv, COLLECTOR, NO_JIT, ...process.argv.slice(1)], process.env);
}

export function shedStartup(): void {
  if (collects()) (globalThis as unknown as { gc: Collect }).gc({ type: 'major', execution: 'sync', flavor: 'last-resort' });
}

const FIRST_READS_MS = 10_000;

export function shedFirstReads(): void {
  setTimeout(shedStartup, FIRST_READS_MS).unref();
}

/**
 * Each worker's young generation held at 2 MB: V8 lets it grow to about 17 MB a thread while hooks arrive and gives
 * it back only after the hub has idled a while.
 */
export const YOUNG = { maxYoungGenerationSizeMb: 2 };
