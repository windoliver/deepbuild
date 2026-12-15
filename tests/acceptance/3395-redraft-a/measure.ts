import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

interface Bench { fingerprint: () => unknown; idleMark: () => unknown; idleSince: (mark: unknown) => number | null }
interface Plan { now: string; base: string; out: string; calls: unknown[]; frames: number }
interface Side { p95: number[]; bad: string | null }
interface Reply { frames?: { gpu_ms?: unknown }[] }

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const RUNS = 5;

const p95 = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(0.95 * sorted.length) - 1)]!;
};

function side(bin: string, plan: Plan): Side {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ out: plan.out, calls: plan.calls })}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_200_000, killSignal: 'SIGKILL' });
  const stdout = r.stdout ?? '';
  const answer = ((): { ok?: boolean; replies?: Reply[] } | undefined => { try { return JSON.parse(stdout.split('\n').find((l) => l.trim() !== '') ?? ''); } catch { return undefined; } })();
  if (r.status !== 0 || answer?.ok !== true) return { p95: [], bad: `${bin} run exited ${String(r.status)}: ${stdout.slice(0, 800)} ${(r.stderr ?? '').slice(-800)}` };
  const replies = answer.replies ?? [];
  if (replies.length !== plan.calls.length) return { p95: [], bad: `${bin} answered ${replies.length} calls, not ${plan.calls.length}` };
  const out: number[] = [];
  for (const [i, reply] of replies.entries()) {
    const ms = (reply.frames ?? []).map((f) => f.gpu_ms);
    if (ms.length !== plan.frames || ms.some((v) => typeof v !== 'number' || !(v > 0))) return { p95: [], bad: `${bin}, call ${i}: ${ms.length} frames, not ${plan.frames} each with gpu_ms above 0: ${JSON.stringify(reply).slice(0, 800)}` };
    out.push(p95(ms as number[]));
  }
  return { p95: out, bad: null };
}

const plan = JSON.parse(readFileSync(process.argv[2]!, 'utf8')) as Plan;
const bench = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Bench;
const readings = {
  ratios: plan.calls.map(() => [] as number[]), sides: [] as { now: number[]; base: number[] }[], idle: [] as (number | null)[],
  loads: [] as { start: number; end: number }[], fingerprint: null as unknown, bad: null as string | null,
};
for (let k = 0; k <= RUNS && readings.bad === null; k++) {
  const start = loadavg()[0]!;
  const mark = bench.idleMark();
  const got: Record<'now' | 'base', Side> = { now: { p95: [], bad: 'not run' }, base: { p95: [], bad: 'not run' } };
  for (const which of k % 2 ? (['base', 'now'] as const) : (['now', 'base'] as const)) got[which] = side(plan[which], plan);
  const idle = bench.idleSince(mark);
  const end = loadavg()[0]!;
  readings.bad = got.now.bad ?? got.base.bad;
  if (k === 0 || readings.bad !== null) continue;
  readings.sides.push({ now: got.now.p95, base: got.base.p95 });
  plan.calls.forEach((_, i) => readings.ratios[i]!.push(got.now.p95[i]! / got.base.p95[i]!));
  readings.idle.push(idle);
  readings.loads.push({ start, end });
}
readings.fingerprint = bench.fingerprint();
process.stdout.write(`${JSON.stringify(readings)}\n`);
