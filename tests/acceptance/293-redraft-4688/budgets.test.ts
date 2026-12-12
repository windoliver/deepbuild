import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, expect, test } from 'vitest';

const ID = '#293.bf4f3590';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const SEC = 705_600_000;
const RATE = 48_000;
const BLOCK = 128;
const AIR_SECONDS = 20;
const LIMIT = 20;
const VOICES = 48;
const BUILD_MS = 3_600_000;
const RUN_MS = 600_000;
const TEST_MS = 3_600_000;

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Obj = { [key: string]: Json };
interface Machine { model?: unknown; chip?: unknown; memoryBytes?: unknown; power?: unknown; lowPowerMode?: unknown; thermalState?: unknown; macosBuild?: unknown }
interface Verdict { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string }
interface Measured { cpuMs: number; status: number | null; stdout: string; output: string }
interface Benchmark {
  fingerprint(): Machine;
  references: { model: string; chip: string; memoryBytes: number }[];
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  measureOnce(command: string[], cwd: string, stream: boolean, timeoutMs: number, follow: boolean): Measured;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: { start: number; end: number }[]; idle: (number | null)[] }): Verdict;
}
const benchmark = () => import(join(REPO, 'scripts', 'benchmark.mjs')) as Promise<Benchmark>;

let dir = '';
let bin = '';
let built = '';
beforeAll(() => {
  dir = mkdtempSync(join(os.tmpdir(), 'deep-293-budgets-'));
  const args = ['build', '--locked', '--release', '-p', 'deep-show', '--bin', 'deep-show'];
  const run = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: BUILD_MS }); // deadline: a release build of deep-show on a shared Mac
  if (run.status !== 0) { built = `cargo ${args.join(' ')} exited ${run.status ?? run.signal}: ${(run.stderr ?? '').slice(-3000)}`; return; }
  bin = join(dir, 'deep-show');
  copyFileSync(join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'release', 'deep-show'), bin);
}, BUILD_MS); // deadline: a release build of deep-show on a shared Mac
afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

function toneWav(hertz: number, seconds: number): Buffer {
  const frames = Math.round(seconds * RATE);
  const wav = Buffer.alloc(44 + 2 * frames);
  wav.write('RIFF', 0, 'ascii');
  wav.writeUInt32LE(36 + 2 * frames, 4);
  wav.write('WAVEfmt ', 8, 'ascii');
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(RATE, 24);
  wav.writeUInt32LE(2 * RATE, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36, 'ascii');
  wav.writeUInt32LE(2 * frames, 40);
  for (let i = 0; i < frames; i++) wav.writeInt16LE(Math.round(8192 * Math.sin((2 * Math.PI * hertz * i) / RATE)), 44 + 2 * i);
  return wav;
}

function kept(evidence: string, bytes: Buffer): string {
  const sha = createHash('sha256').update(bytes).digest('hex');
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

function mixOf(stdout: string, what: string): Obj {
  const line = stdout.trim().split('\n').pop() ?? '';
  let answer: Json = null;
  try { answer = JSON.parse(line) as Json; } catch { answer = null; }
  const replies = answer && typeof answer === 'object' && !Array.isArray(answer) ? answer['replies'] : null;
  const reply = Array.isArray(replies) ? replies[0] : null;
  const mix = reply && typeof reply === 'object' && !Array.isArray(reply) ? reply['mix'] : null;
  expect(mix && typeof mix === 'object' && !Array.isArray(mix), `${what}: deep-show run answers media_mix with a mix: ${stdout.slice(0, 1500)}`).toBe(true);
  return mix as Obj;
}

function voicesOf(mix: Obj, spawn: string): number {
  const voices = Array.isArray(mix['voices']) ? mix['voices'] : [];
  return voices.filter((v) => v && typeof v === 'object' && !Array.isArray(v) && v['spawn'] === spawn).length;
}

function gridLines(mix: Obj, spawn: string, what: string): number {
  const spawns = mix['spawns'];
  const entry = spawns && typeof spawns === 'object' && !Array.isArray(spawns) ? spawns[spawn] : null;
  const lines = entry && typeof entry === 'object' && !Array.isArray(entry) ? entry['grid_lines'] : null;
  expect(Number.isSafeInteger(lines), `${what}: mix.spawns.${spawn}.grid_lines is a count, got ${JSON.stringify(spawns)}`).toBe(true);
  return lines as number;
}

function shaOf(mix: Obj, what: string): string {
  const segments = Array.isArray(mix['segments']) ? mix['segments'] : [];
  const first = segments[0];
  const sha = first && typeof first === 'object' && !Array.isArray(first) ? first['sha256'] : null;
  expect(typeof sha === 'string' && /^[0-9a-f]{64}$/.test(sha), `${what}: the segment has its PCM's sha256`).toBe(true);
  return sha as string;
}

function mixed(scenario: Obj, what: string): Obj {
  const run = spawnSync(bin, ['run'], { cwd: dir, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: RUN_MS }); // deadline: one deep-show run of a few seconds of audio
  expect(run.status, `${what}: deep-show run exits 0 (${run.error?.message ?? run.signal ?? ''}): ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  return mixOf(run.stdout, what);
}

function quantizedDoc(evidence: string): Obj {
  const hits = [0.3, 1.1, 2.6, 4.2].map((s, k) => ({ t: Math.round(s * SEC), kind: 'hit', a: k + 1, b: 0 }));
  return {
    transport: { sample_rate: RATE, span: 8 * SEC },
    strips: {},
    buses: { master: { gain: -12 } },
    occurrences: { cues: hits },
    spawns: { sting: { on: { list: 'cues', kinds: ['hit'] }, play: { src: { asset: kept(evidence, toneWav(330, 0.5)) }, in: 0, out: SEC / 2 }, quantize: { tempo: 120, grid: 'beat' } } },
  };
}

function perBlockWork(spawn: string, voices: number, seven: number, eight: number): string[] {
  return seven === voices && eight === voices ? []
    : [`spawn ${spawn} computed ${seven} grid lines playing 7 s (${(7 * RATE) / BLOCK} blocks) and ${eight} playing 8 s (${(8 * RATE) / BLOCK} blocks) for its ${voices} voices: work per block`];
}

function workOf(evidence: string, planted: string | null): string[] {
  const doc = quantizedDoc(evidence);
  const what = planted ? `the quantized Spawn (planted ${planted})` : 'the quantized Spawn';
  const counts = [7, 8].map((s) => {
    const mix = mixed({ evidence, ...(planted ? { planted } : {}), calls: [{ call: 'media_mix', doc, segments: [{ from: 0, to: s * SEC }] }] }, `${what} played for ${s} s`);
    expect(voicesOf(mix, 'sting'), `${what} played for ${s} s starts one voice for each of its 4 occurrences`).toBe(4);
    return gridLines(mix, 'sting', `${what} played for ${s} s`);
  });
  return perBlockWork('sting', 4, counts[0]!, counts[1]!);
}

function airScenario(evidence: string, air: boolean): Obj {
  const asset = kept(evidence, toneWav(440, AIR_SECONDS));
  const shots = Array.from({ length: VOICES }, (_, k) => ({ t: k * (SEC / 100), kind: 'shot', a: k + 1, b: 0, point: [0, 0, -(5 + 1.25 * k)] }));
  const spawn: Obj = {
    on: { list: 'shots', kinds: ['shot'] }, play: { src: { asset }, in: 0, out: AIR_SECONDS * SEC }, at: 'point', max_voices: VOICES, steal: 'none',
    distance: { model: 'inverse' }, ...(air ? { air: { send: { bus: 'room' } } } : {}),
  };
  const doc: Obj = {
    transport: { sample_rate: RATE, span: (AIR_SECONDS + 1) * SEC },
    strips: {},
    buses: { room: {}, master: { gain: -12 } },
    occurrences: { shots },
    spawns: { shot: spawn },
    scene: { camera: { position: [0, 0, 0], forward: [0, 0, -1] }, items: {} },
  };
  return { evidence, calls: [{ call: 'media_mix', doc, segments: [{ from: 0, to: AIR_SECONDS * SEC }] }] };
}

function fit(machine: Machine, references: Benchmark['references']): boolean {
  return references.some((r) => machine.model === r.model && machine.chip === r.chip && machine.memoryBytes === r.memoryBytes)
    && machine.power === 'ac' && machine.lowPowerMode === false && machine.thermalState === 'nominal' && typeof machine.macosBuild === 'string' && machine.macosBuild !== '';
}

function decisive(runs: number[], limit: number): boolean {
  const margin = Math.max(0.05, (Math.max(...runs) - Math.min(...runs)) / limit);
  return runs.every((r) => r <= limit) || runs.every((r) => r > limit * (1 + margin));
}

test(`${ID} budgets on the reference Mac: quantized planning adds no grid-line work per block, where a Spawn that recomputes its grid line each block fails naming it, and 48 voices with air add under 2% of one core at 48 kHz (a reading against the estimate, five runs after a warm-up)`, async (ctx) => {
  expect(built, 'the release build of deep-show').toBe('');
  const evidence = join(dir, 'evidence');

  expect(workOf(evidence, null), 'quantized planning computes one grid line per voice, however many blocks it plays').toEqual([]);
  const planted = workOf(evidence, 'spawn_requantizes_each_block');
  expect(planted.some((f) => f.startsWith('spawn sting ')), `a planted Spawn that recomputes its grid line each block adds work and fails, naming the Spawn: ${JSON.stringify(planted)}`).toBe(true);

  const { fingerprint, references, idleMark, idleSince, measureOnce, judgeLimit } = await benchmark();
  const files = [false, true].map((air) => {
    const file = join(dir, air ? 'air.json' : 'plain.json');
    writeFileSync(file, `${JSON.stringify(airScenario(evidence, air))}\n`);
    return file;
  });
  const timed = (file: string, what: string): { cpuMs: number; sha: string } => {
    const m = measureOnce(['/bin/sh', '-c', 'exec "$0" run < "$1"', bin, file], dir, false, RUN_MS, false); // deadline: one deep-show run of 20 s of 48 voices
    expect(m.status, `${what}: deep-show run exits 0: ${m.output.slice(-1500)}`).toBe(0);
    const mix = mixOf(m.stdout, what);
    expect(voicesOf(mix, 'shot'), `${what}: the Spawn plays its ${VOICES} voices`).toBe(VOICES);
    return { cpuMs: m.cpuMs, sha: shaOf(mix, what) };
  };

  const cores = os.cpus().length;
  const realLoadavg = os.loadavg;
  os.loadavg = () => [2 * cores + 1, 2 * cores + 1, 2 * cores + 1];
  syncBuiltinESMExports();
  const runs: number[] = [];
  const loads: { start: number; end: number }[] = [];
  const idle: (number | null)[] = [];
  const shown: string[] = [];
  try {
    for (let r = 0; r < 6; r++) {
      const start = os.loadavg()[0]!;
      const mark = idleMark();
      const order = r % 2 ? [true, false] : [false, true];
      const got = new Map(order.map((air) => [air, timed(files[air ? 1 : 0]!, `48 voices ${air ? 'with' : 'without'} air, round ${r}`)] as const));
      const left = idleSince(mark);
      const end = os.loadavg()[0]!;
      const withAir = got.get(true)!;
      const without = got.get(false)!;
      expect(withAir.sha, 'air changes what the 48 voices sound like, so it ran').not.toBe(without.sha);
      if (r === 0) continue;
      runs.push(Math.max(0, (withAir.cpuMs - without.cpuMs) / AIR_SECONDS));
      loads.push({ start, end });
      idle.push(left);
      shown.push(`${withAir.cpuMs} vs ${without.cpuMs} ms CPU, ${left === null ? 'idle unread' : `${left / 1000} cores idle`}`);
    }
  } finally {
    os.loadavg = realLoadavg;
    syncBuiltinESMExports();
  }
  expect(loads.every((l) => l.start > cores && l.end > cores), `the planted one-minute load reads above the ${cores} cores at every run: ${JSON.stringify(loads)}`).toBe(true);

  const machine = fingerprint();
  const result = judgeLimit({ limit: LIMIT, runs, fingerprint: machine, loads, idle });
  const reading = `${ID} reading: the CPU time 48 voices with air add at 48 kHz, ${runs.map((x) => x.toFixed(2)).join(', ')} ms a second of audio (${shown.join('; ')}) against ${LIMIT} ms, 2% of one core (estimate), on ${String(machine.model)} macOS ${String(machine.macosBuild)}: ${result.status}${result.reason ? ` (${result.reason})` : ''}`;
  console.log(reading);
  expect(result.status, reading).not.toBe('BLOCKED');
  if (result.status === 'INCONCLUSIVE') {
    const idleOk = idle.every((x) => x !== null && x >= 1000);
    expect(!(fit(machine, references) && idleOk && decisive(runs, LIMIT)), `the judge read the load: on a fit reference Mac whose five runs each left a core or more idle, it read INCONCLUSIVE beside a one-minute load planted at ${2 * cores + 1} on ${cores} cores; ${reading}`).toBe(true);
    ctx.skip(`INCONCLUSIVE: ${result.reason ?? ''}; ${reading}`);
  }
  expect(result.status, `FAIL: 48 voices with air add over 2% of one core at 48 kHz; ${reading}`).not.toBe('FAIL');
  expect(result.status, reading).toBe('PASS');
}, TEST_MS); // deadline: four short mixes and twelve runs of 20 s of 48 voices
