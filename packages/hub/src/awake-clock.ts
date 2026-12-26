import { cpus } from 'node:os';

const coreTicks = (): number[] => cpus().map(({ times }) => Object.values(times).reduce((sum, ms) => sum + ms, 0));

export function awakeClock(ticks = process.platform === 'darwin' ? coreTicks : (): number[] => [performance.now()]): () => number {
  let before = ticks();
  let awake = 0;
  return () => {
    const now = ticks();
    awake += Math.max(0, ...now.map((ms, core) => ms - (before[core] ?? ms)));
    before = now;
    return awake;
  };
}
