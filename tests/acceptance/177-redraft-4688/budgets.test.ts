import { describe, expect, it } from 'vitest';
import {
  ID, type Obj, type Ran, type Report, type Row, type Timed, judge, look, machineFit, median, runApp, sceneDoc, timedRun, useApp,
} from './helpers.ts';

const app = useApp();

const GPU_LIMIT_MS = 0.2;
const CPU_LIMIT_MS = 0.05;
const FRAMES_LIMIT = 2;
const DEVICE: [number, number] = [3024, 1964];
const POINTS: [number, number] = [1512, 982];
const FRAMES = 240;
const STEADY = 40;
const RUNS = 5;

const BUDGET_LOOK = look('hdr-agx-177r', 'agx');
const PEAK_LOOK = look('hdr-none-177r', 'none');
const DOC = sceneDoc('hdr-lamp-177r');

type Pair = { gpu: number; cpu: number; reads: string | null; shown: string };
type Measured = { gpu: Timed<number>[]; cpu: Timed<number>[]; reads: string[]; shown: string[] } | { inconclusive: string };

function noHdr(r: Report): string | null {
  return r.potential > 1 ? null : `the main display reports a potential EDR headroom of ${r.potential}, not above 1: HDR output never turns on here`;
}

function pairOnce(bin: string, onFirst: boolean): Pair | { inconclusive: string } {
  const run = (hdr: 'auto' | 'off'): Ran => runApp(bin, { look: BUDGET_LOOK, doc: DOC, window: POINTS, hdr, frames: FRAMES });
  const [a, b] = onFirst ? [run('auto'), run('off')] : [run('off'), run('auto')];
  const [on, off] = onFirst ? [a, b] : [b, a];
  if ('inconclusive' in on) return on;
  if ('inconclusive' in off) return off;
  const none = noHdr(on.report);
  if (none) return { inconclusive: none };
  const steady = (r: Report): Row[] => r.rows.filter((row) => row.frame >= STEADY);
  const onRows = steady(on.report);
  const offRows = steady(off.report);
  expect(onRows.length, 'the hdr: auto run draws its steady frames').toBe(FRAMES - STEADY);
  expect(offRows.length, 'the hdr: off run draws its steady frames').toBe(FRAMES - STEADY);
  const device = onRows[0]!.size.map((v) => Math.round(v * on.report.scale));
  if (device[0] !== DEVICE[0] || device[1] !== DEVICE[1]) return { inconclusive: `the view reached ${device.join(' × ')} device px at scale ${on.report.scale}, not ${DEVICE.join(' × ')}: this display can't hold the criterion's frame` };
  expect(onRows.filter((row) => row.state !== 'on').map((row) => row.frame), 'with hdr: auto on an EDR display every steady frame presents HDR').toEqual([]);
  expect(offRows.filter((row) => row.state !== 'off').map((row) => row.frame), 'with hdr: off every steady frame presents SDR').toEqual([]);
  const gpuOn = median(onRows.map((row) => row.gpu_ms));
  const gpuOff = median(offRows.map((row) => row.gpu_ms));
  const cpuOn = median(onRows.map((row) => row.cpu_ms));
  const cpuOff = median(offRows.map((row) => row.cpu_ms));
  const reads = on.report.reads <= 1 + on.report.posts ? null : `the hdr: auto run read the headroom ${on.report.reads} times over ${FRAMES} frames with ${on.report.posts} display posts`;
  return {
    gpu: Math.max(0, gpuOn - gpuOff),
    cpu: Math.max(0, cpuOn - cpuOff),
    reads,
    shown: `GPU median ${gpuOn.toFixed(4)} ms on vs ${gpuOff.toFixed(4)} ms off; UI-thread CPU median ${cpuOn.toFixed(4)} ms on vs ${cpuOff.toFixed(4)} ms off`,
  };
}

let measured: Promise<Measured> | undefined;
function pairs(bin: string): Promise<Measured> {
  measured ??= (async (): Promise<Measured> => {
    const warm = pairOnce(bin, true);
    if ('inconclusive' in warm) return warm;
    const gpu: Timed<number>[] = [];
    const cpu: Timed<number>[] = [];
    const reads: string[] = [];
    const shown: string[] = [];
    for (let k = 0; k < RUNS; k++) {
      const t = await timedRun(() => pairOnce(bin, k % 2 === 1));
      if ('inconclusive' in t.value) return t.value;
      const p = t.value;
      gpu.push({ ...t, value: p.gpu });
      cpu.push({ ...t, value: p.cpu });
      if (p.reads) reads.push(`run ${k + 1}: ${p.reads}`);
      shown.push(`run ${k + 1}: ${p.shown}`);
    }
    return { gpu, cpu, reads, shown };
  })();
  return measured;
}

function lagOf(r: Report, at: number, to: number, frames: number): number {
  const hit = r.rows.filter((row) => row.frame >= at).sort((x, y) => x.frame - y.frame)
    .find((row) => row.peak !== undefined && Math.abs(row.peak - to) <= 0.01);
  return (hit ? hit.frame : frames) - at + 1;
}

async function fitOrSkip(skip: (note: string) => void): Promise<Obj | null> {
  if (process.platform !== 'darwin') { skip('INCONCLUSIVE: the HDR surface is macOS only (deep-app --hdr is a Metal layer beneath GPUI\'s)'); return null; }
  const m = await machineFit();
  if (!m.fit) { skip(`INCONCLUSIVE: ${m.why}`); return null; }
  return m.fingerprint;
}

describe(`${ID} budgets on the reference Mac, HDR output on against hdr: off`, () => {
  it(`${ID} HDR output adds under ${GPU_LIMIT_MS} ms of GPU per frame at ${DEVICE.join(' × ')}`, async (ctx) => {
    if (!(await fitOrSkip((n) => ctx.skip(n)))) return;
    const bin = app();
    const m = await pairs(bin);
    if ('inconclusive' in m) return ctx.skip(`INCONCLUSIVE: ${m.inconclusive}`);
    const after = await machineFit();
    if (!after.fit) return ctx.skip(`INCONCLUSIVE: ${after.why}; ${m.shown.join('; ')}`);
    const { verdict, idleOk, shown } = await judge(GPU_LIMIT_MS, m.gpu, after.fingerprint);
    if (verdict.status === 'INCONCLUSIVE' && !idleOk) return ctx.skip(`INCONCLUSIVE: ${verdict.reason}; ${shown}; ${m.shown.join('; ')}`);
    expect(verdict.status, `HDR output adds under ${GPU_LIMIT_MS} ms of GPU per frame in each of five runs: ${verdict.reason ?? ''}; ${shown}; ${m.shown.join('; ')}`).toBe('PASS');
  // deadline: twelve windows of 240 frames each, the build being in beforeAll
  }, 600_000);

  it(`${ID} HDR output adds nothing on the CPU per frame (under ${CPU_LIMIT_MS} ms of UI-thread CPU)`, async (ctx) => {
    if (!(await fitOrSkip((n) => ctx.skip(n)))) return;
    const bin = app();
    const m = await pairs(bin);
    if ('inconclusive' in m) return ctx.skip(`INCONCLUSIVE: ${m.inconclusive}`);
    const after = await machineFit();
    if (!after.fit) return ctx.skip(`INCONCLUSIVE: ${after.why}; ${m.shown.join('; ')}`);
    const { verdict, idleOk, shown } = await judge(CPU_LIMIT_MS, m.cpu, after.fingerprint);
    if (verdict.status === 'INCONCLUSIVE' && !idleOk) return ctx.skip(`INCONCLUSIVE: ${verdict.reason}; ${shown}; ${m.shown.join('; ')}`);
    expect(verdict.status, `HDR output adds nothing measurable to the UI thread's CPU per frame in each of five runs: ${verdict.reason ?? ''}; ${shown}; ${m.shown.join('; ')}`).toBe('PASS');
    expect(m.reads, 'the headroom is read once the surface shows and at each display post, never per frame').toEqual([]);
  // deadline: shares the GPU test's windows, or makes them when run alone
  }, 600_000);

  it(`${ID} a changed headroom takes effect within ${FRAMES_LIMIT} frames`, async (ctx) => {
    if (!(await fitOrSkip((n) => ctx.skip(n)))) return;
    const bin = app();
    const frames = 80;
    const up = 20;
    const down = 50;
    const once = (): Ran => runApp(bin, {
      look: PEAK_LOOK, doc: DOC, window: [800, 500], hdr: 'auto', frames, readPeak: true,
      posts: [{ frame: up, headroom: 4 }, { frame: down, headroom: 1.5 }],
    });
    const warm = once();
    if ('inconclusive' in warm) return ctx.skip(`INCONCLUSIVE: ${warm.inconclusive}`);
    const none = noHdr(warm.report);
    if (none) return ctx.skip(`INCONCLUSIVE: ${none}`);
    const runs: Timed<number>[] = [];
    const notes: string[] = [];
    for (let k = 0; k < 5; k++) {
      const t = await timedRun(() => once());
      if ('inconclusive' in t.value) return ctx.skip(`INCONCLUSIVE: ${t.value.inconclusive}`);
      const r = t.value.report;
      const before = r.rows.find((row) => row.frame === down - 1);
      expect(before?.peak, `run ${k + 1}: before the change the lamp at 8 times paper white reads the posted headroom 4 in the surface's linear values (frame ${down - 1}: ${JSON.stringify(before)})`).toBeDefined();
      expect(Math.abs(before!.peak! - 4), `run ${k + 1}: frame ${down - 1}'s peak ${before!.peak} is the headroom 4`).toBeLessThanOrEqual(0.02);
      const lag = lagOf(r, down, 1.5, frames);
      notes.push(`run ${k + 1}: peaks ${r.rows.filter((row) => row.frame >= down - 1 && row.frame <= down + 3).map((row) => `${row.frame}:${row.peak}`).join(' ')}`);
      runs.push({ ...t, value: lag });
    }
    const after = await machineFit();
    if (!after.fit) return ctx.skip(`INCONCLUSIVE: ${after.why}; ${notes.join('; ')}`);
    const { verdict, idleOk, shown } = await judge(FRAMES_LIMIT, runs, after.fingerprint);
    if (verdict.status === 'INCONCLUSIVE' && !idleOk) return ctx.skip(`INCONCLUSIVE: ${verdict.reason}; ${shown}; ${notes.join('; ')}`);
    expect(verdict.status, `the headroom posted down from 4 to 1.5 at frame ${down} reaches the surface within ${FRAMES_LIMIT} frames in each of five runs: ${verdict.reason ?? ''}; ${shown}; ${notes.join('; ')}`).toBe('PASS');
  // deadline: six windows of 80 frames each, the build being in beforeAll
  }, 600_000);
});
