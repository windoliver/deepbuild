function distance(a: string, b: string): number {
  const [x, y] = [[...a], [...b]];
  const d = Array.from({ length: x.length + 1 }, (_, i) => Array.from({ length: y.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= x.length; i++) {
    for (let j = 1; j <= y.length; j++) {
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (x[i - 1] === y[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && x[i - 1] === y[j - 2] && x[i - 2] === y[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
    }
  }
  return d[x.length]![y.length]!;
}

export function nearest(wrong: string, listed: readonly string[]): string | undefined {
  const reach = Math.max(1, Math.floor([...wrong].length / 3));
  return listed
    .filter((name) => name !== wrong)
    .map((name) => [distance(wrong, name), name] as const)
    .filter(([d]) => d <= reach)
    .sort(([d1, a], [d2, b]) => d1 - d2 || (a < b ? -1 : a > b ? 1 : 0))[0]?.[1];
}
