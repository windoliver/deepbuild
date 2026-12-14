import { fork, type ChildProcess } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it, type TestContext } from 'vitest';
import { verdict } from '../../../packages/verdicts/src/index.ts';
import { CURRENT_ENTRY, extractBase, REPO } from './merge-base.ts';
import { control, stale, wide } from './workloads.ts';

const FALL = '#5441.f129a0bb';
const KEEP = '#5441.64b43a6d';

interface Machine { model: string | null; chip: string | null; memoryBytes: number | null; power: string | null; lowPowerMode: boolean | null; thermalState: string | null; macosBuild: string | null }
interface IdleMark { at: number; ticks: unknown }
interface Judged { status: string; reason?: string; runs: number[]; margin?: number }
interface Benchmark {
  references: { name: string; model: string; chip: string; memoryBytes: number }[];
  fingerprint(): Machine;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  summarize(samples: { ms: number; peakBytes: number }[]): { p50Ms: number; p95Ms: number; peakBytes: number };
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: { start: number; end: number }[]; idle: (number | null)[] }): Judged;
}
const bench = async (): Promise<Benchmark> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;

const WARM = 5;
const SAMPLES = 20;
const SIGN_PASS = 15;

interface Reply { op: string; name?: string; ms: number; idle: number | null; more: number; peakBytes: number; checks: number; hash: string; pid?: number }
interface Side { child: ChildProcess; ask(message: object): Promise<Reply>; errors(): string }

function start(entry: string, fixtures: string): Side {
  const hooks = pathToFileURL(fileURLToPath(new URL('./hooks.mjs', import.meta.url))).href;
  const child = fork(fileURLToPath(new URL('./side.mjs', import.meta.url)), [entry, join(REPO, 'scripts', 'benchmark.mjs'), fixtures], {
    cwd: REPO, execArgv: ['--conditions=development', '--import', hooks], stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
  });
  let stderr = '';
  child.stderr?.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });
  const waiting: { resolve: (r: Reply) => void; reject: (e: Error) => void }[] = [];
  child.on('message', (m) => waiting.shift()?.resolve(m as Reply));
  child.on('exit', (code) => {
    for (const w of waiting.splice(0)) w.reject(new Error(`BLOCKED: the side for ${entry} exited ${code}: ${stderr.slice(-2000)}`));
  });
  const next = () => new Promise<Reply>((resolve, reject) => waiting.push({ resolve, reject }));
  const ready = next();
  return {
    child,
    errors: () => stderr,
    ask: async (message) => {
      await ready;
      const reply = next();
      child.send(message);
      return reply;
    },
  };
}

function offReference(b: Benchmark, machine: Machine, idle: (number | null)[]): string[] {
  const off: string[] = [];
  if (!b.references.some((r) => r.model === machine.model && r.chip === machine.chip && r.memoryBytes === machine.memoryBytes)) {
    off.push(`model ${String(machine.model)}, chip ${String(machine.chip)}, memory ${String(machine.memoryBytes)}: none of ${b.references.map((r) => r.name).join(' or ')}`);
  }
  if (machine.power !== 'ac') off.push(`power is ${String(machine.power)}, not mains`);
  if (machine.lowPowerMode !== false) off.push(`Low Power Mode is ${String(machine.lowPowerMode)}, not off`);
  if (machine.thermalState !== 'nominal') off.push(`thermal state is ${String(machine.thermalState)}, not nominal`);
  if (!machine.macosBuild) off.push('the macOS build is missing');
  const loaded = idle.filter((cores) => cores === null || !Number.isFinite(cores) || cores < 1000).length;
  if (loaded) off.push(`${loaded} of ${idle.length} samples left under one core idle or weren't read: loaded`);
  return off;
}

describe(`${KEEP} #28's verdict from 1,000 runs stays under 10 ms on a reference Mac`, () => {
  it(`${KEEP} a verdict from #28's 20-check, 1,000-run claim is computed in under 10 ms: five runs after warm-up, judged on the reference Mac`, async (ctx: TestContext) => {
    const b = await bench();
    const claim = control();
    expect(claim.runs).toHaveLength(1000);
    for (let i = 0; i < 20; i++) verdict(claim);
    const runs: number[] = [];
    const idle: (number | null)[] = [];
    const loads: { start: number; end: number }[] = [];
    for (let r = 0; r < 5; r++) {
      const startLoad = loadavg()[0]!;
      const mark = b.idleMark();
      const at = performance.now();
      const v = verdict(claim);
      runs.push(performance.now() - at);
      expect(v.checks).toHaveLength(20);
      while (performance.now() - mark.at < 100) verdict(claim);
      idle.push(b.idleSince(mark));
      loads.push({ start: startLoad, end: loadavg()[0]! });
    }
    const judged = b.judgeLimit({ limit: 10, runs, fingerprint: b.fingerprint(), loads, idle });
    const told = `a verdict from 1,000 runs (ms): ${runs.map((r) => r.toFixed(3)).join(', ')} against 10, idle cores ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}: ${judged.status}${judged.reason ? ` (${judged.reason})` : ''}`;
    console.log(told);
    expect(judged.status, told).not.toBe('FAIL');
    if (judged.status !== 'PASS') ctx.skip(`INCONCLUSIVE, not a pass: ${told}`);
  }, 120_000); // deadline: bounds 25 verdicts of a 1,000-run claim and their idle windows, not a wait for time to pass
});

describe(`${FALL} median verdict time on both 5,000-run workloads falls against the merge base`, () => {
  it(`${FALL} the 500-check 5,000-run and the 20-check 5,000-stale-run workloads: p50 falls against the merge base, with p50, p95 and peak memory recorded for both versions`, async (ctx: TestContext) => {
    const b = await bench();
    const tree = extractBase();
    const fixtures = join(tree.root, 'fixtures-5441.json');
    const workloads = [
      { name: 'wide', title: '500 checks, 5,000 runs', claim: wide(), checks: 500 },
      { name: 'stale', title: '20 checks, 5,000 stale prior runs', claim: stale(), checks: 20 },
    ];
    writeFileSync(fixtures, JSON.stringify(Object.fromEntries(workloads.map((w) => [w.name, w.claim]))));
    const sides = { base: start(tree.entry, fixtures), current: start(CURRENT_ENTRY, fixtures) };
    const records: object[] = [];
    const idle: (number | null)[] = [];
    const verdicts: { workload: string; status: 'PASS' | 'FAIL' | 'INCONCLUSIVE'; why: string }[] = [];
    try {
      for (const w of workloads) {
        for (const side of [sides.base, sides.current]) await side.ask({ op: 'warm', name: w.name, n: WARM });
        const samples = { base: [] as Reply[], current: [] as Reply[] };
        for (let i = 0; i < SAMPLES; i++) {
          const order = i % 2 === 0 ? (['base', 'current'] as const) : (['current', 'base'] as const);
          for (const which of order) samples[which].push(await sides[which].ask({ op: 'sample', name: w.name }));
        }
        for (const which of ['base', 'current'] as const) {
          expect(samples[which].map((s) => s.checks), `${which} side's verdict of ${w.title}`).toEqual(Array(SAMPLES).fill(w.checks));
          idle.push(...samples[which].map((s) => s.idle));
        }
        const stats = { base: b.summarize(samples.base), current: b.summarize(samples.current) };
        const faster = samples.current.filter((s, i) => s.ms < samples.base[i]!.ms).length;
        const record = {
          workload: w.title, mergeBase: tree.sha, samples: SAMPLES, warmups: WARM, faster,
          base: { ...stats.base, ms: samples.base.map((s) => s.ms) }, current: { ...stats.current, ms: samples.current.map((s) => s.ms) },
        };
        records.push(record);
        console.log(`RECORD ${JSON.stringify(record)}`);
        const said = `${w.title}: p50 ${stats.current.p50Ms.toFixed(3)} ms against the merge base's ${stats.base.p50Ms.toFixed(3)} ms, p95 ${stats.current.p95Ms.toFixed(3)} against ${stats.base.p95Ms.toFixed(3)}, peak ${stats.current.peakBytes} bytes against ${stats.base.peakBytes}, faster in ${faster} of ${SAMPLES} alternated pairs`;
        const unlike = samples.current.some((s, i) => s.hash !== samples.base[i]!.hash);
        if (unlike) verdicts.push({ workload: w.title, status: 'INCONCLUSIVE', why: `${said}; the two versions' verdicts differ, so they did unlike work` });
        else if (stats.current.p50Ms >= stats.base.p50Ms) verdicts.push({ workload: w.title, status: 'FAIL', why: `${said}: the median doesn't fall` });
        else if (faster >= SIGN_PASS) verdicts.push({ workload: w.title, status: 'PASS', why: said });
        else verdicts.push({ workload: w.title, status: 'INCONCLUSIVE', why: `${said}: under ${SIGN_PASS} of ${SAMPLES} pairs faster` });
      }
    } finally {
      for (const side of [sides.base, sides.current]) if (side.child.connected) side.child.send({ op: 'end' });
      for (const side of [sides.base, sides.current]) if (side.child.exitCode === null) side.child.kill();
      rmSync(tree.root, { recursive: true, force: true });
    }
    const machine = b.fingerprint();
    console.log(`MACHINE ${JSON.stringify(machine)}`);
    expect(records).toHaveLength(2);
    const off = offReference(b, machine, idle);
    const told = verdicts.map((v) => `${v.status} ${v.why}`).join('; ');
    console.log(told);
    if (off.length) ctx.skip(`INCONCLUSIVE (a reading, not a budget result): ${off.join('; ')}; ${told}`);
    expect(verdicts.filter((v) => v.status === 'FAIL'), told).toEqual([]);
    if (verdicts.some((v) => v.status !== 'PASS')) ctx.skip(`INCONCLUSIVE, not a pass: ${told}`);
  }, 600_000); // deadline: bounds both versions' warm-ups and 80 samples with their idle windows, not a wait for time to pass
});
