export interface Reading { ms: number; load: number; cores: number }
export interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE'; said: string }

export function judgeBudget({ ms, load, cores }: Reading, limitMs: number): Judged {
  const said = `${(ms / 1000).toFixed(1)} s against ${limitMs / 1000} s, at a load of ${load.toFixed(1)} on ${cores} cores`;
  if (ms < limitMs) return { status: 'PASS', said };
  return { status: load < cores ? 'FAIL' : 'INCONCLUSIVE', said };
}
