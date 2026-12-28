import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';
import { AC, REPO, TIMEOUT, deepOracle, failsNaming, lastJson, none, sharmaPairs, type Lab, type PublishedPair } from './helpers.ts';

function deltaE2000(bin: string, pairs: [Lab, Lab][], planted?: string): number[] {
  const r = spawnSync(bin, ['delta-e2000', ...(planted ? ['--planted', planted] : [])], { cwd: REPO, input: JSON.stringify({ pairs }), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const values = lastJson(r, `deep-oracle delta-e2000${planted ? ` --planted ${planted}` : ''}`)['values'];
  expect(Array.isArray(values) && values.length === pairs.length && values.every((v) => typeof v === 'number'), `one ΔE2000 per pair: ${JSON.stringify(values)?.slice(0, 600)}`).toBe(true);
  return values as number[];
}

function publishedProblems(published: PublishedPair[], values: number[]): string[] {
  const problems: string[] = [];
  published.forEach((p, i) => {
    const [there, back] = [values[i]!, values[published.length + i]!];
    if (!(Math.abs(there - p.delta_e) <= 1e-3)) problems.push(`pair ${i + 1} (${p.first.join(' ')} against ${p.second.join(' ')}): ΔE2000 ${there}, published ${p.delta_e}`);
    if (!(Math.abs(there - back) <= 1e-9)) problems.push(`pair ${i + 1} isn't symmetric: ${there} one way, ${back} the other`);
  });
  return problems;
}

async function sharmaRun(planted?: string): Promise<string[]> {
  const bin = deepOracle();
  const published = await sharmaPairs();
  const pairs: [Lab, Lab][] = [...published.map((p): [Lab, Lab] => [p.first, p.second]), ...published.map((p): [Lab, Lab] => [p.second, p.first])];
  return publishedProblems(published, deltaE2000(bin, pairs, planted));
}

it(`${AC[17]} ΔE2000 reproduces Sharma's 34 published test pairs within 1e-3 and is symmetric`, async () => {
  none(await sharmaRun(), 'ΔE2000 against the published pairs');
}, TIMEOUT);

it(`${AC[17]} planted delta_e76: a ΔE76 misses the published pairs and fails, naming a pair`, async () => {
  failsNaming(await sharmaRun('delta_e76'), 'pair ', 'the planted ΔE76');
}, TIMEOUT);
