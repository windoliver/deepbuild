import { spawnSync } from 'node:child_process';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const RUNS = 5;
const TWIN_ROUNDTRIPS = '3';

interface Bench { fingerprint: () => unknown; idleMark: () => unknown; idleSince: (mark: unknown) => number | null }
interface Side { runs: number[]; idle: (number | null)[]; loads: { start: number; end: number }[] }

function roundtripMs(bin: string, times: string): number {
  const r = spawnSync(bin, ['time', times], { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 600_000, killSignal: 'SIGKILL' });
  if (r.status !== 0) throw Error(`${bin} time ${times} exited ${String(r.status)}: ${(r.stderr ?? '').slice(-1500)}`);
  const out = JSON.parse((r.stdout ?? '').trim().split('\n').reverse().find((l) => l.startsWith('{')) ?? '{}') as { median_ms?: unknown };
  if (typeof out.median_ms !== 'number' || !Number.isFinite(out.median_ms)) throw Error(`${bin} time ${times} reads no median_ms: ${r.stdout.slice(0, 800)}`);
  return out.median_ms;
}

const [mergeBaseBin, headBin] = process.argv.slice(2) as [string, string];
const bench = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Bench;
const sides: [string, string, string][] = [
  ['mergebase', mergeBaseBin, '1'],
  ['head', headBin, '1'],
  ['twin', mergeBaseBin, TWIN_ROUNDTRIPS],
];
const out: Record<string, Side> = Object.fromEntries(sides.map(([name]) => [name, { runs: [], idle: [], loads: [] }]));
for (const [, bin, times] of sides) roundtripMs(bin, times);
for (let k = 0; k < RUNS; k++) {
  for (let i = 0; i < sides.length; i++) {
    const [name, bin, times] = sides[(i + k) % sides.length]!;
    const start = loadavg()[0]!;
    const mark = bench.idleMark();
    const ms = roundtripMs(bin, times);
    out[name]!.idle.push(bench.idleSince(mark));
    out[name]!.loads.push({ start, end: loadavg()[0]! });
    out[name]!.runs.push(ms);
  }
}
process.stdout.write(`${JSON.stringify({ ...out, fingerprint: bench.fingerprint() })}\n`);
