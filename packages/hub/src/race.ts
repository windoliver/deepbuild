export function bestPass<T extends { score: number; passed_at: number }>(passes: readonly T[], better: 'lower' | 'higher'): T | undefined {
  let best: T | undefined;
  for (const p of passes) {
    const ahead = best === undefined || (better === 'lower' ? p.score < best.score : p.score > best.score) || (p.score === best.score && p.passed_at < best.passed_at);
    if (ahead) best = p;
  }
  return best;
}
