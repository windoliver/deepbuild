import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const RUNS = 5;
const KEPT = 100;

interface Bench { fingerprint: () => unknown; idleMark: () => unknown; idleSince: (mark: unknown) => number | null }
interface Input { gpu: string; out: string; characters: number; pose: Record<string, unknown>; drivers: Record<string, unknown> }
type Path = 'pose' | 'drivers';
type Row = Record<string, unknown>;

const median = (v: number[]): number => { const s = [...v].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));

function perCharacterUs(input: Input, path: Path): number | string {
  const r = spawnSync(input.gpu, ['run'], { cwd: REPO, input: `${JSON.stringify({ out: input.out, calls: [input[path]] })}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_200_000, killSignal: 'SIGKILL', env });
  let answer: { ok?: boolean; replies?: Row[] } | undefined;
  try { answer = JSON.parse((r.stdout ?? '').split('\n').find((l) => l.trim() !== '') ?? '') as typeof answer; } catch { answer = undefined; }
  if (r.status !== 0 || answer?.ok !== true) return `deep-gpu run exited ${String(r.status)}: ${(r.stdout ?? '').slice(0, 600)} ${(r.stderr ?? '').slice(-600)}`;
  const reply = answer.replies?.[0] ?? {};
  if (reply['code'] !== undefined) return `refused: ${JSON.stringify(reply).slice(0, 600)}`;
  const frames = Array.isArray(reply['frames']) ? (reply['frames'] as Row[]) : [];
  const cpu = frames.slice(-KEPT).map((f) => (f['skinning'] as Row | undefined)?.['cpu_us']);
  if (cpu.length !== KEPT || !cpu.every((x): x is number => typeof x === 'number' && Number.isFinite(x) && x > 0)) return `the last ${KEPT} frames don't each report a skinning.cpu_us above 0: ${JSON.stringify(cpu.slice(0, 5))}`;
  return median(cpu) / input.characters;
}

const input = JSON.parse(readFileSync(process.argv[2]!, 'utf8')) as Input;
const bench = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Bench;
const out = { pose: [] as (number | string)[], drivers: [] as (number | string)[], idle: [] as (number | null)[], loads: [] as { start: number; end: number }[], fingerprint: undefined as unknown };
perCharacterUs(input, 'pose');
perCharacterUs(input, 'drivers');
for (let round = 0; round < RUNS; round++) {
  for (const path of (round % 2 ? ['drivers', 'pose'] : ['pose', 'drivers']) as Path[]) {
    if (path === 'drivers') { out.drivers.push(perCharacterUs(input, path)); continue; }
    const start = loadavg()[0]!;
    const mark = bench.idleMark();
    out.pose.push(perCharacterUs(input, path));
    out.idle.push(bench.idleSince(mark));
    out.loads.push({ start, end: loadavg()[0]! });
  }
}
out.fingerprint = bench.fingerprint();
process.stdout.write(`${JSON.stringify(out)}\n`);
