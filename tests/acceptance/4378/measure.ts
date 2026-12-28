import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { distinctFormula, paramsOfParts, quantile } from './formula.ts';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const RUNS = 5;

interface Bench { fingerprint: () => unknown; idleMark: () => unknown; idleSince: (mark: unknown) => number | null }
interface Readings { runs: number[]; idle: (number | null)[]; loads: { start: number; end: number }[]; counts: number[]; fingerprint?: unknown; bad: string | null }

async function fiveRuns(once: () => { value: number; count: number; bad: string | null }): Promise<Readings> {
  const bench = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Bench;
  const warm = once();
  const out: Readings = { runs: [], idle: [], loads: [], counts: [], bad: warm.bad };
  for (let k = 0; k < RUNS && out.bad === null; k++) {
    const start = loadavg()[0]!;
    const mark = bench.idleMark();
    const run = once();
    out.idle.push(bench.idleSince(mark));
    out.loads.push({ start, end: loadavg()[0]! });
    out.runs.push(run.value);
    out.counts.push(run.count);
    out.bad = run.bad;
  }
  out.fingerprint = bench.fingerprint();
  return out;
}

function typesetBad(answer: { svg?: unknown; probe?: unknown; failed?: unknown }, source: string): string | null {
  if (typeof answer.svg !== 'string' || answer.svg.length === 0 || typeof answer.probe !== 'string') return `${source} was not typeset: ${JSON.stringify(answer).slice(0, 600)}`;
  const probe = JSON.parse(answer.probe) as { glyphs?: unknown; issues?: unknown[] };
  if (!(typeof probe.glyphs === 'number' && probe.glyphs > 0) || (probe.issues ?? []).length > 0) return `${source}: the probe counts no glyphs or names issues: ${answer.probe.slice(0, 600)}`;
  return null;
}

async function layout(entry: string): Promise<Readings> {
  const mod = (await import(pathToFileURL(entry).href)) as { typeset?: (params: unknown) => { svg?: unknown; probe?: unknown } };
  if (typeof mod.typeset !== 'function') return { runs: [], idle: [], loads: [], counts: [], bad: `${entry} exports no typeset(params)` };
  const typeset = mod.typeset;
  let next = 0;
  return fiveRuns(() => {
    const times: number[] = [];
    const began = performance.now();
    let bad: string | null = null;
    while (bad === null && (times.length < 300 || performance.now() - began < 250)) {
      const source = distinctFormula(next++);
      const params = paramsOfParts([source]);
      const at = performance.now();
      const answer = typeset(params);
      times.push(performance.now() - at);
      bad = typesetBad(answer, source);
    }
    return { value: quantile(times, 0.95), count: times.length, bad };
  });
}

async function frames(bin: string, scenarioFile: string): Promise<Readings> {
  const input = readFileSync(scenarioFile, 'utf8');
  return fiveRuns(() => {
    const r = spawnSync(bin, ['run'], { cwd: REPO, input, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_200_000, killSignal: 'SIGKILL' });
    const out = (() => { try { return JSON.parse((r.stdout ?? '').split('\n').find((l) => l.trim() !== '') ?? '') as { ok?: boolean; replies?: { outcome?: string; frames?: { frame_ms?: unknown }[] }[] }; } catch { return undefined; } })();
    const replies = out?.replies ?? [];
    if (r.status !== 0 || out?.ok !== true) return { value: NaN, count: 0, bad: `deep-show run exited ${String(r.status)}: ${(r.stdout ?? '').slice(0, 800)} ${(r.stderr ?? '').slice(-800)}` };
    if (replies[0]?.outcome !== 'presented') return { value: NaN, count: 0, bad: `the film is not presented: ${JSON.stringify(replies[0]).slice(0, 1500)}` };
    const ms = (replies[1]?.frames ?? []).map((f) => f.frame_ms);
    if (ms.length === 0 || ms.some((v) => typeof v !== 'number' || !Number.isFinite(v))) return { value: NaN, count: ms.length, bad: `the frames reply holds no frame_ms for each frame: ${JSON.stringify(replies[1]).slice(0, 800)}` };
    return { value: quantile(ms as number[], 0.99), count: ms.length, bad: null };
  });
}

const [mode, a, b] = process.argv.slice(2);
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const readings = mode === 'layout' ? await layout(a!) : mode === 'frames' ? await frames(a!, b!) : { runs: [], idle: [], loads: [], counts: [], bad: `unknown mode ${String(mode)}` };
  process.stdout.write(`${JSON.stringify(readings)}\n`);
}
