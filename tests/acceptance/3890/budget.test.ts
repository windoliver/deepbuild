import { loadavg } from 'node:os';
import { describe, expect, it } from 'vitest';
import { fingerprint, idleMark, idleSince, judgeLimit, judgeMachine } from '../../../scripts/benchmark.mjs';
import {
  AC, type Box, type JsonObject, type Planted, baseReleaseDeepGpu, boxShows, doc2d, film2d, flatLook, frameAt, framesOf, fromHex, inconclusive, median,
  multiply, none, readFinal, rect, releaseDeepGpu, requireGpu, runGpu, solid, useDeepGpu, useOut,
} from './helpers.ts';

const bin = useDeepGpu();
const out = useOut();
const SIZE: [number, number] = [1920, 1080];
const LIMIT_MS = 0.5;
const FPS = 30;
const WARM = 30;
const TIMED = 300;
const RUNS = 5;
const PAPER_HEX = '#ffffff';
const PAPER = fromHex(PAPER_HEX);
const INKS: Record<string, string> = { cyan: '#28aae6', rose: '#e65a96', yellow: '#f2c94c', key: '#3a3f4b' };
const ROLES = Object.keys(INKS);
const LOOK = flatLook('four-inks-3890', { ground: PAPER_HEX, ...INKS }, { separations: ROLES.map((role, k) => solid(role, k)) });

const quadrant = (k: number): [number, number] => [(k % 2) * 960, Math.floor(k / 2) * 540];
const inkBox = (k: number): Box => { const [qx, qy] = quadrant(k); return [qx + 40, qy + 40, 880, 460]; };
const paperBox = (k: number, i: number, j: number): Box => { const [qx, qy] = quadrant(k); return [qx + 80 + i * 200, qy + 80 + j * 140, 120, 80]; };
const PAPERS: [number, number][] = [0, 1, 2, 3].flatMap((i) => [0, 1, 2].map((j): [number, number] => [i, j]));

function fourInks(): JsonObject {
  const items: JsonObject[] = [];
  ROLES.forEach((role, k) => {
    items.push(rect(`ink-${role}`, `a${k}0`, inkBox(k), role));
    for (const [i, j] of PAPERS) items.push({ ...rect(`paper-${role}-${i}-${j}`, `a${k}1${i}${j}`, paperBox(k, i, j), 'ground'), at: { pos: [0, 0, 0] } });
  });
  return doc2d('four-inks-3890', SIZE, items, {
    channels: { drift: { target: 'items/paper-cyan-0-0/at/pos/0', type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: '11s', value: 40, interp: 'linear' } } } },
  });
}

function knockedOut(planted?: Planted): string[] {
  const [r] = runGpu(bin(), out(), [film2d(fourInks(), LOOK, { fps: FPS, frames: 1, capture: [0] })], planted);
  const img = readFinal(out(), frameAt(r!, 0, 'the four-ink frame'), 'the four-ink frame');
  return ROLES.flatMap((role, k) => [
    ...PAPERS.flatMap(([i, j]) => boxShows(img, paperBox(k, i, j), 4, PAPER, `the paper-colored rect ${i}, ${j} over the ${role} ink (the paper)`)),
    ...boxShows(img, [inkBox(k)[0], inkBox(k)[1], 30, 30], 4, multiply(fromHex(INKS[role]!), PAPER), `the ${role} ink's bare corner (the ink on the paper)`),
  ]);
}

let built: { change: string; base: { sha: string; bin: string } } | null = null;
const releases = (): { change: string; base: { sha: string; bin: string } } => (built ??= { change: releaseDeepGpu(), base: baseReleaseDeepGpu() });

interface Run { ms: number; idle: number | null; load: { start: number; end: number } }
function timed(release: string, planted: Planted | undefined, what: string): Run {
  const start = loadavg()[0]!;
  const mark = idleMark();
  const [r] = runGpu(release, out(), [{ call: 'film2d', doc: fourInks(), look: LOOK, fps: FPS, frames: WARM + TIMED }], planted);
  const idle = idleSince(mark);
  const frames = framesOf(r!, what).slice(WARM);
  expect(frames.length, `${what}: ${TIMED} timed frames`).toBe(TIMED);
  const gpu = frames.map((f, i) => { expect(typeof f.gpu_ms === 'number' && Number.isFinite(f.gpu_ms), `${what}: frame ${WARM + i} carries its gpu_ms`).toBe(true); return f.gpu_ms as number; });
  return { ms: median(gpu), idle, load: { start, end: loadavg()[0]! } };
}

function judged(planted?: Planted): { status: string; reason?: string; shown: string } {
  const machine = judgeMachine(fingerprint());
  if (machine.status !== 'PASS') inconclusive(`no budget reading counts here: ${machine.reason ?? 'off the reference Macs'}`);
  const { change, base } = releases();
  const side = (which: 'change' | 'base', k: number): Run => (which === 'change'
    ? timed(change, planted, `the change${planted ? ` planted ${planted}` : ''}, run ${k}`)
    : timed(base.bin, undefined, `the merge base ${base.sha.slice(0, 12)}, run ${k}`));
  side('change', 0); side('base', 0);
  const now: Run[] = []; const then: Run[] = [];
  for (let k = 1; k <= RUNS; k++) {
    const order: ('change' | 'base')[] = k % 2 ? ['change', 'base'] : ['base', 'change'];
    for (const which of order) (which === 'change' ? now : then).push(side(which, k));
  }
  const limit = median(then.map((r) => r.ms)) + LIMIT_MS;
  const verdict = judgeLimit({ limit, runs: now.map((r) => r.ms), fingerprint: fingerprint(), loads: now.map((r) => r.load), idle: now.map((r) => r.idle) });
  const shownRuns = `the change's median frame GPU ms ${now.map((r) => r.ms.toFixed(3)).join(', ')}; the merge base ${base.sha.slice(0, 12)}'s ${then.map((r) => r.ms.toFixed(3)).join(', ')}; limit ${limit.toFixed(3)} ms; loads ${now.map((r) => `${r.load.start.toFixed(1)}-${r.load.end.toFixed(1)}`).join(', ')}`;
  console.log(`${AC[4]}${planted ? ` planted ${planted}` : ''}: ${verdict.status}: ${shownRuns}`);
  return { status: verdict.status, ...(verdict.reason ? { reason: verdict.reason } : {}), shown: shownRuns };
}

describe(`${AC[4]} a 1080p frame with four separations costs at most 0.5 ms more GPU time than at the merge base`, () => {
  it(`${AC[4]} a 1080p frame with four separations, each knocked out by paper-colored rects drawn over it, costs at most 0.5 ms more GPU time than at the merge base on a reference Mac`, () => {
    requireGpu();
    none(knockedOut(), `${AC[4]} the timed frame knocks out each of its four inks`);
    const v = judged();
    if (v.status === 'INCONCLUSIVE') inconclusive(`${v.reason ?? ''}; ${v.shown}`);
    expect(v.status, `${AC[4]} the four-ink frame's GPU time within ${LIMIT_MS} ms of the merge base's: ${v.reason ?? ''}; ${v.shown}`).toBe('PASS');
  });

  it(`${AC[4]} the budget fails a renderer planted to draw the knockout as a full-frame pass per covering rect`, () => {
    requireGpu();
    none(knockedOut('knockout_pass_per_mark'), `${AC[4]} the planted renderer still knocks out each of the four inks`);
    const v = judged('knockout_pass_per_mark');
    if (v.status === 'INCONCLUSIVE') inconclusive(`${v.reason ?? ''}; ${v.shown}`);
    expect(v.status, `${AC[4]} the budget fails --planted knockout_pass_per_mark: ${v.reason ?? ''}; ${v.shown}`).toBe('FAIL');
  });
});
