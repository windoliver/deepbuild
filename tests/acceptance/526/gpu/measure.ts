import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
const ROUNDS = 5;
const KEPT = 100;

interface Bench { fingerprint: () => unknown; idleMark: () => unknown; idleSince: (mark: unknown) => number | null }
interface Input { change: string; base: string; out: string; call: Record<string, unknown> }
type Row = Record<string, unknown>;

const median = (v: number[]): number => { const s = [...v].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };

function framesOnce(bin: string, input: Input): { frames: Row[]; refused: string | null; bad: string | null } {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ out: input.out, calls: [input.call] })}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_200_000, killSignal: 'SIGKILL', env });
  let answer: { ok?: boolean; replies?: Row[] } | undefined;
  try { answer = JSON.parse((r.stdout ?? '').split('\n').find((l) => l.trim() !== '') ?? '') as typeof answer; } catch { answer = undefined; }
  if (r.status !== 0 || answer?.ok !== true) return { frames: [], refused: null, bad: `deep-gpu run exited ${String(r.status)}: ${(r.stdout ?? '').slice(0, 800)} ${(r.stderr ?? '').slice(-800)}` };
  const reply = answer.replies?.[0] ?? {};
  if (typeof reply['code'] === 'string') return { frames: [], refused: reply['code'], bad: null };
  return { frames: Array.isArray(reply['frames']) ? (reply['frames'] as Row[]) : [], refused: null, bad: null };
}

function changeReading(frames: Row[]): { cpu_us: number; gpu_ms: number; bad: string | null } {
  const kept = frames.slice(-KEPT).map((f) => f['skinning'] as Row | undefined);
  const cpu = kept.map((s) => s?.['cpu_us']); const gpu = kept.map((s) => s?.['gpu_ms']);
  const ok = (v: unknown[]): v is number[] => v.length === KEPT && v.every((x) => typeof x === 'number' && Number.isFinite(x) && x >= 0);
  if (!ok(cpu) || !ok(gpu)) return { cpu_us: NaN, gpu_ms: NaN, bad: `the last ${KEPT} frames don't each report skinning {cpu_us, gpu_ms}: ${JSON.stringify(kept.slice(0, 3))}` };
  return { cpu_us: median(cpu), gpu_ms: median(gpu), bad: null };
}

function baseReading(once: ReturnType<typeof framesOnce>): number | string {
  if (once.refused) return `refused ${once.refused}`;
  const ms = once.frames.slice(-KEPT).map((f) => f['gpu_ms']).filter((x): x is number => typeof x === 'number');
  return ms.length ? median(ms) : 'no frame gpu_ms';
}

const input = JSON.parse(readFileSync(process.argv[2]!, 'utf8')) as Input;
const bench = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Bench;
const out = { change: { cpu_us: [] as number[], gpu_ms: [] as number[] }, base: [] as (number | string)[], idle: [] as (number | null)[], loads: [] as { start: number; end: number }[], fingerprint: undefined as unknown, bad: null as string | null };
framesOnce(input.base, input);
out.bad = framesOnce(input.change, input).bad;
for (let round = 1; round <= ROUNDS && out.bad === null; round++) {
  for (const side of round % 2 ? ['base', 'change'] : ['change', 'base']) {
    if (side === 'base') { out.base.push(baseReading(framesOnce(input.base, input))); continue; }
    const start = loadavg()[0]!; const mark = bench.idleMark();
    const once = framesOnce(input.change, input);
    out.idle.push(bench.idleSince(mark)); out.loads.push({ start, end: loadavg()[0]! });
    const reading = once.bad ? { cpu_us: NaN, gpu_ms: NaN, bad: once.bad } : changeReading(once.frames);
    out.change.cpu_us.push(reading.cpu_us); out.change.gpu_ms.push(reading.gpu_ms); out.bad = reading.bad;
  }
}
out.fingerprint = bench.fingerprint();
process.stdout.write(`${JSON.stringify(out)}\n`);
