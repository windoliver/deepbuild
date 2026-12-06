import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { FRAMES, STEP_FLICKS } from './step.ts';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const RUNS = 5;

interface Bench { fingerprint: () => unknown; idleMark: () => unknown; idleSince: (mark: unknown) => number | null }
interface Frame { t?: unknown; frame_ms?: unknown }
interface Once { value: number; count: number; bad: string | null }

const quantile = (values: readonly number[], q: number): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(q * sorted.length) - 1)]!;
};

function framesOnce(bin: string, input: string): Once {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_200_000, killSignal: 'SIGKILL' });
  const out = (() => { try { return JSON.parse((r.stdout ?? '').split('\n').find((l) => l.trim() !== '') ?? '') as { ok?: boolean; replies?: { outcome?: string; frames?: Frame[] }[] }; } catch { return undefined; } })();
  const replies = out?.replies ?? [];
  if (r.status !== 0 || out?.ok !== true) return { value: NaN, count: 0, bad: `deep-show run exited ${String(r.status)}: ${(r.stdout ?? '').slice(0, 800)} ${(r.stderr ?? '').slice(-800)}` };
  if (replies[0]?.outcome !== 'presented') return { value: NaN, count: 0, bad: `the film with the live formulas is not presented: ${JSON.stringify(replies[0]).slice(0, 1500)}` };
  const frames = replies[1]?.frames ?? [];
  const offGrid = frames.findIndex((f, k) => f.t !== k * STEP_FLICKS);
  if (frames.length !== FRAMES || offGrid >= 0) return { value: NaN, count: frames.length, bad: `the frames reply is not ${FRAMES} frames at k × ${STEP_FLICKS} flicks (frame ${offGrid}): ${JSON.stringify(replies[1]).slice(0, 800)}` };
  const ms = frames.map((f) => f.frame_ms);
  if (ms.some((v) => typeof v !== 'number' || !Number.isFinite(v))) return { value: NaN, count: ms.length, bad: `a frame holds no frame_ms: ${JSON.stringify(replies[1]).slice(0, 800)}` };
  return { value: quantile(ms as number[], 0.99), count: ms.length, bad: null };
}

async function fiveRuns(bin: string, scenarioFile: string) {
  const bench = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Bench;
  const input = readFileSync(scenarioFile, 'utf8');
  const warm = framesOnce(bin, input);
  const out = { runs: [] as number[], idle: [] as (number | null)[], loads: [] as { start: number; end: number }[], counts: [] as number[], fingerprint: undefined as unknown, bad: warm.bad };
  for (let k = 0; k < RUNS && out.bad === null; k++) {
    const start = loadavg()[0]!;
    const mark = bench.idleMark();
    const run = framesOnce(bin, input);
    out.idle.push(bench.idleSince(mark));
    out.loads.push({ start, end: loadavg()[0]! });
    out.runs.push(run.value);
    out.counts.push(run.count);
    out.bad = run.bad;
  }
  out.fingerprint = bench.fingerprint();
  return out;
}

const [bin, scenarioFile] = process.argv.slice(2);
process.stdout.write(`${JSON.stringify(await fiveRuns(bin!, scenarioFile!))}\n`);
