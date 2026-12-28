import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = fileURLToPath(new URL('../../../../', import.meta.url));

type Row = Record<string, unknown>;
interface Side { name: string; bin: string; planted?: string; out: string; calls: Row[] }
interface Input { rounds: number; warmup: boolean; sides: Side[] }
interface Bench { fingerprint: () => Row; idleMark: () => unknown; idleSince: (mark: unknown) => number | null }
interface Throttle { gpuMark: () => unknown; gpuOthersSince: (mark: unknown) => Row }

function kept(reply: Row): Row {
  if (!Array.isArray(reply['frames'])) return reply;
  return { code: reply['code'] ?? null, surface: reply['surface'] ?? null, gpu_ms: (reply['frames'] as Row[]).map((f) => f['gpu_ms'] ?? null) };
}

function once(side: Side): { replies: Row[] | null; bad: string | null } {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  const args = ['run', ...(side.planted ? ['--planted', side.planted] : [])];
  const r = spawnSync(side.bin, args, { cwd: REPO, input: `${JSON.stringify({ out: side.out, calls: side.calls })}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 3_000_000, killSignal: 'SIGKILL', env });
  let answer: { ok?: boolean; replies?: Row[] } | undefined;
  try { answer = JSON.parse((r.stdout ?? '').split('\n').find((l) => l.trim() !== '') ?? '') as typeof answer; } catch { answer = undefined; }
  if (r.status !== 0 || answer?.ok !== true || !Array.isArray(answer.replies)) return { replies: null, bad: `${side.name}: deep-gpu ${args.join(' ')} exited ${String(r.status)}: ${(r.stdout ?? '').slice(0, 800)} ${(r.stderr ?? '').slice(-800)}` };
  return { replies: answer.replies.map(kept), bad: null };
}

const input = JSON.parse(readFileSync(process.argv[2]!, 'utf8')) as Input;
const bench = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Bench;
const throttle = (await import(pathToFileURL(join(REPO, 'scripts', 'throttle.mjs')).href)) as Throttle;
if (input.warmup) for (const side of input.sides) once(side);
const rounds: Record<string, Row>[] = [];
for (let round = 1; round <= input.rounds; round++) {
  const taken: Record<string, Row> = {};
  for (const side of round % 2 ? input.sides : [...input.sides].reverse()) {
    const start = loadavg()[0]!; const idle = bench.idleMark(); const gpu = throttle.gpuMark();
    const r = once(side);
    taken[side.name] = { ...r, idle: bench.idleSince(idle), others: throttle.gpuOthersSince(gpu), load: { start, end: loadavg()[0]! } };
  }
  rounds.push(taken);
}
process.stdout.write(`${JSON.stringify({ fingerprint: bench.fingerprint(), rounds })}\n`);
