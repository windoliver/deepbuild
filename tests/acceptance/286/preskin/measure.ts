import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
const ROUNDS = 5;
const KEPT = 100;

interface Bench { fingerprint: () => unknown; idleMark: () => unknown; idleSince: (mark: unknown) => number | null }
interface Input { change: string; base: string; out: string; changeCall: Record<string, unknown>; baseCall: Record<string, unknown> }
type Row = Record<string, unknown>;

const median = (v: number[]): number => { const s = [...v].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };

function frameGpuMs(bin: string, out: string, call: Record<string, unknown>): { ms: number; bad: string | null } {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ out, calls: [call] })}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_200_000, killSignal: 'SIGKILL', env });
  let answer: { ok?: boolean; replies?: Row[] } | undefined;
  try { answer = JSON.parse((r.stdout ?? '').split('\n').find((l) => l.trim() !== '') ?? '') as typeof answer; } catch { answer = undefined; }
  if (r.status !== 0 || answer?.ok !== true) return { ms: Number.NaN, bad: `${bin} run exited ${String(r.status)}: ${(r.stdout ?? '').slice(0, 800)} ${(r.stderr ?? '').slice(-800)}` };
  const reply = answer.replies?.[0] ?? {};
  if (typeof reply['code'] === 'string') return { ms: Number.NaN, bad: `${bin} refused the call: ${JSON.stringify(reply).slice(0, 800)}` };
  const frames = Array.isArray(reply['frames']) ? (reply['frames'] as Row[]) : [];
  const ms = frames.slice(-KEPT).map((f) => f['gpu_ms']);
  if (ms.length !== KEPT || !ms.every((x): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0)) return { ms: Number.NaN, bad: `the last ${KEPT} frames don't each report gpu_ms: ${JSON.stringify(ms.slice(0, 3))}` };
  return { ms: median(ms), bad: null };
}

const input = JSON.parse(readFileSync(process.argv[2]!, 'utf8')) as Input;
const bench = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Bench;
const out = { added: [] as number[], change: [] as number[], base: [] as number[], idle: [] as (number | null)[], loads: [] as { start: number; end: number }[], fingerprint: undefined as unknown, bad: null as string | null };
out.bad = frameGpuMs(input.base, input.out, input.baseCall).bad ?? frameGpuMs(input.change, input.out, input.changeCall).bad;
for (let round = 1; round <= ROUNDS && out.bad === null; round++) {
  const start = loadavg()[0]!; const mark = bench.idleMark();
  const sides = round % 2 ? (['base', 'change'] as const) : (['change', 'base'] as const);
  const read = Object.fromEntries(sides.map((side) => [side, side === 'base' ? frameGpuMs(input.base, input.out, input.baseCall) : frameGpuMs(input.change, input.out, input.changeCall)])) as Record<'base' | 'change', ReturnType<typeof frameGpuMs>>;
  out.idle.push(bench.idleSince(mark)); out.loads.push({ start, end: loadavg()[0]! });
  out.bad = read.base.bad ?? read.change.bad;
  out.base.push(read.base.ms); out.change.push(read.change.ms); out.added.push(Math.max(0, read.change.ms - read.base.ms));
}
out.fingerprint = bench.fingerprint();
process.stdout.write(`${JSON.stringify(out)}\n`);
