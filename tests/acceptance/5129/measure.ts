import { spawnSync } from 'node:child_process';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const RUNS = 5;

interface Bench { fingerprint: () => unknown; idleMark: () => unknown; idleSince: (mark: unknown) => number | null }
interface Side { runs: number[]; idle: (number | null)[]; loads: { start: number; end: number }[] }

function roundtripMs(bin: string, args: string[]): number {
  const r = spawnSync(bin, ['time', ...args], { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 600_000, killSignal: 'SIGKILL' });
  if (r.status !== 0) throw Error(`${bin} time ${args.join(' ')} exited ${String(r.status)}: ${(r.stderr ?? '').slice(-1500)}`);
  const out = JSON.parse((r.stdout ?? '').trim().split('\n').reverse().find((l) => l.startsWith('{')) ?? '{}') as { median_ms?: unknown };
  if (typeof out.median_ms !== 'number' || !Number.isFinite(out.median_ms)) throw Error(`${bin} time ${args.join(' ')} reads no median_ms: ${r.stdout.slice(0, 800)}`);
  return out.median_ms;
}

const [mergeBaseBin, headBin] = process.argv.slice(2) as [string, string];
const bench = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Bench;
const sides: [string, string, string[]][] = [
  ['mergebase_pile', mergeBaseBin, ['pile', '1']],
  ['head_pile', headBin, ['pile', '1']],
  ['mergebase_moving', mergeBaseBin, ['moving', '1']],
  ['head_moving', headBin, ['moving', '1']],
  ['twin_moving', mergeBaseBin, ['moving', '4']],
];
const out: Record<string, Side> = Object.fromEntries(sides.map(([name]) => [name, { runs: [], idle: [], loads: [] }]));
for (const [, bin, args] of sides) roundtripMs(bin, args);
for (let k = 0; k < RUNS; k++) {
  for (let i = 0; i < sides.length; i++) {
    const [name, bin, args] = sides[(i + k) % sides.length]!;
    const start = loadavg()[0]!;
    const mark = bench.idleMark();
    const ms = roundtripMs(bin, args);
    out[name]!.idle.push(bench.idleSince(mark));
    out[name]!.loads.push({ start, end: loadavg()[0]! });
    out[name]!.runs.push(ms);
  }
}
process.stdout.write(`${JSON.stringify({ ...out, fingerprint: bench.fingerprint() })}\n`);
