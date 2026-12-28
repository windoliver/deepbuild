import { describe, expect, it } from 'vitest';
import {
  TIMEOUT, angleDiff, angleOf, arr, bezier, dist, failsNaming, figure, flatten, hausdorff, none, num, obj, pathAt,
  pathItem, useRenderBinary, type JsonObject, type PathFrame, type Pt,
} from '../160/helpers.ts';

useRenderBinary();

function derivative(seg: Pt[], u: number): Pt {
  const n = seg.length - 1;
  const d = seg.slice(1).map((p, i) => [n * (p[0] - seg[i]![0]), n * (p[1] - seg[i]![1])] as Pt);
  return d.length === 1 ? d[0]! : bezier(d, u);
}
const GAUSS_LEGENDRE_5: [number, number][] = [
  [0, 0.5688888888888889], [-0.5384693101056831, 0.4786286704993665], [0.5384693101056831, 0.4786286704993665],
  [-0.9061798459386640, 0.2369268850561891], [0.9061798459386640, 0.2369268850561891],
];
function arcLengthTo(seg: Pt[], u: number): number {
  const panels = 200; let s = 0;
  for (let q = 0; q < panels; q++) {
    const a = (u * q) / panels; const b = (u * (q + 1)) / panels;
    for (const [x, w] of GAUSS_LEGENDRE_5) { const d = derivative(seg, (a + b) / 2 + ((b - a) / 2) * x); s += ((b - a) / 2) * w * Math.hypot(d[0], d[1]); }
  }
  return s;
}
function parameterAtArcLength(seg: Pt[], s: number): number {
  let lo = 0; let hi = 1;
  for (let q = 0; q < 60; q++) { const m = (lo + hi) / 2; if (arcLengthTo(seg, m) < s) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
function pointAndAngleAtArcFraction(seg: Pt[], f: number): { point: Pt; angle: number } {
  const u = parameterAtArcLength(seg, f * arcLengthTo(seg, 1));
  const d = derivative(seg, u);
  return { point: bezier(seg, u), angle: angleOf(d[0], d[1]) };
}

const formatPoint = (p: Pt): string => `(${p[0].toFixed(4)}, ${p[1].toFixed(4)})`;
const lengthAnchorOf = (f: PathFrame, what: string): number => num(obj(f.anchors, `${what}: anchors`)['#length'], `${what}: #length`);
function atAnchorOf(f: PathFrame, name: string, what: string): { point: Pt; angle: number } {
  const a = obj(obj(f.anchors, `${what}: anchors`)[name], `${what}: ${name}`);
  const p = arr(a['point'], `${what}: ${name}.point`).map((v) => num(v, 'point'));
  return { point: [p[0]!, p[1]!], angle: num(a['angle'], `${what}: ${name}.angle`) };
}
const atAnchorName = (f: number): string => `#at:${f}`;
function atAnchorFailures(f: PathFrame, cases: { f: number; point: Pt; angle?: number }[], what: string): string[] {
  return cases.flatMap((c) => {
    const got = atAnchorOf(f, atAnchorName(c.f), what); const out: string[] = [];
    const d = dist(got.point, c.point);
    if (!(d <= 0.1)) out.push(`${what} ${atAnchorName(c.f)} at ${formatPoint(got.point)}, ${d.toFixed(4)} u from ${formatPoint(c.point)}`);
    if (c.angle !== undefined && !(Math.abs(angleDiff(got.angle, c.angle)) <= 1)) out.push(`${what} ${atAnchorName(c.f)} points ${got.angle.toFixed(3)}°, not ${c.angle.toFixed(3)}° ± 1°`);
    return out;
  });
}

const scaledBy100MovedTo50 = (pts: Pt[]): Pt[] => pts.map((p) => [p[0] * 100 + 50, p[1] * 100 + 50] as Pt);
const PARABOLA_LENGTH = 100 * (0.5 * Math.sqrt(5) + 0.25 * Math.log(2 + Math.sqrt(5)));
const CURVES: Record<string, { seg: Pt[]; length: number; label: string }> = {
  cubic: { seg: scaledBy100MovedTo50([[0, 0], [1 / 3, 0], [2 / 3, 1 / 3], [1, 1]]), length: PARABOLA_LENGTH, label: 'the parabola y = x² as a cubic' },
  quad: { seg: scaledBy100MovedTo50([[0, 0], [0, 0.5], [1, 1]]), length: PARABOLA_LENGTH, label: 'the parabola y = x² as a quadratic' },
  arch: { seg: scaledBy100MovedTo50([[0.2, 0.73], [0.35, 1.08], [0.85, 1.08], [1.0, 0.73]]), length: Number.NaN, label: 'the asymmetric arch cubic' },
  line: { seg: scaledBy100MovedTo50([[0, 0], [1, 1]]), length: 100 * Math.SQRT2, label: 'the diagonal line' },
  overshoot: { seg: [[0, 50], [203, 50], [200, 50]], length: 100 * 2.0008737864167325, label: 'the quadratic that runs past its end and back' },
};
CURVES['arch']!.length = arcLengthTo(CURVES['arch']!.seg, 1);
const pathDataOf = (seg: Pt[]): string => `M ${seg[0]!.join(' ')} ${seg.length === 2 ? 'L' : seg.length === 3 ? 'Q' : 'C'} ${seg.slice(1).map((p) => p.join(' ')).join(' ')}`;
const curvesDoc = figure('oracle-arc-length-curves', [300, 300], Object.entries(CURVES).map(([id, c], i) => pathItem(id, `a${i}`, pathDataOf(c.seg))));

describe('AC13 #160.1ee10a32 arc lengths and points by arc length on curves, through #length and #at', () => {
  it('AC13 #160.1ee10a32 #length of a cubic parabola, the same parabola as a quadratic, an asymmetric arch cubic, a diagonal line and a quadratic that runs past its end and back is each one\'s true arc length within 0.01 u', () => {
    expect(Math.abs(arcLengthTo(CURVES['cubic']!.seg, 1) - CURVES['cubic']!.length), 'the quadrature here agrees with the parabola\'s closed-form length').toBeLessThan(1e-9);
    expect(Math.abs(arcLengthTo(CURVES['overshoot']!.seg, 1) - CURVES['overshoot']!.length), 'and with the reference length of the quadratic that runs past its end and back').toBeLessThan(1e-3);
    const failures = Object.entries(CURVES).flatMap(([id, c]) => {
      const got = lengthAnchorOf(pathAt(curvesDoc, id, c.label, 0, { anchors: ['#length'] }), id);
      return Math.abs(got - c.length) <= 0.01 ? [] : [`${id} (${c.label}): #length ${got.toFixed(5)}, not ${c.length.toFixed(5)} ± 0.01`];
    });
    none(failures, 'each #length against its arc length');
  }, TIMEOUT);

  it('AC13 #160.1ee10a32 #at:j/10 on the parabola, as a cubic and as a quadratic, lies j/10 of its arc length along it within 0.1 u, along its tangent within 1°', () => {
    const failures: string[] = [];
    for (const id of ['cubic', 'quad']) {
      const seg = CURVES[id]!.seg;
      const cases = Array.from({ length: 11 }, (_, j) => ({ f: j / 10, ...pointAndAngleAtArcFraction(seg, j / 10) }));
      const f = pathAt(curvesDoc, id, CURVES[id]!.label, 0, { anchors: cases.map((c) => atAnchorName(c.f)) });
      failures.push(...atAnchorFailures(f, cases, id));
    }
    none(failures, 'the points by arc length');
  }, TIMEOUT);

  it('AC13 #160.1ee10a32 the point 50 u along the asymmetric arch cubic, and the point a third of the way along the diagonal line, lie there by arc length within 0.1 u and 1°', () => {
    const arch = CURVES['arch']!; const line = CURVES['line']!;
    const archCase = { f: 50 / arch.length, ...pointAndAngleAtArcFraction(arch.seg, 50 / arch.length) };
    const lineCase = { f: 1 / 3, point: bezier(line.seg, 1 / 3), angle: 45 };
    const failures = [
      ...atAnchorFailures(pathAt(curvesDoc, 'arch', arch.label, 0, { anchors: [atAnchorName(archCase.f)] }), [archCase], 'arch'),
      ...atAnchorFailures(pathAt(curvesDoc, 'line', line.label, 0, { anchors: [atAnchorName(lineCase.f)] }), [lineCase], 'line'),
    ];
    none(failures, 'the points by arc length');
  }, TIMEOUT);
});

const PARABOLA = CURVES['cubic']!.seg;
const trimmedParabolaDoc = (start: number, end: number, extra: JsonObject = {}): JsonObject => figure('oracle-trimmed-parabola', [300, 300], [
  pathItem('curve', 'a0', pathDataOf(PARABOLA), { ops: [{ trim: { start, end } }], ...extra }),
]);
function parabolaBetweenArcFractions(a: number, b: number): Pt[] {
  const ua = parameterAtArcLength(PARABOLA, a * arcLengthTo(PARABOLA, 1)); const ub = parameterAtArcLength(PARABOLA, b * arcLengthTo(PARABOLA, 1));
  return Array.from({ length: 2049 }, (_, q) => bezier(PARABOLA, ua + ((ub - ua) * q) / 2048));
}
function trimFailures(f: PathFrame, what: string): string[] {
  const h = hausdorff(f.subpaths.map((sp) => flatten(sp, 512)), [parabolaBetweenArcFractions(0.25, 0.75)]);
  return h.d <= 0.01 ? [] : [`${what}: ${h.d.toFixed(4)} u from the parabola between 0.25 and 0.75 of its arc length (${h.side}, at ${formatPoint(h.at)})`];
}

describe('AC1 AC7 a trim and a trimmed arrow on the cubic parabola, by its arc length', () => {
  it('AC1 #160.d7a11c75 trim 0.25..0.75 of the parabola covers it from a quarter to three quarters of its arc length within 0.01 u', () => {
    none(trimFailures(pathAt(trimmedParabolaDoc(0.25, 0.75), 'curve', 'the trimmed parabola'), 'trim 0.25..0.75'), 'the trim against the parabola\'s arc length');
  }, TIMEOUT);

  it('AC1 #160.d7a11c75 a planted change in trim\'s output (moved:trim) fails the arc-length reference', () => {
    const f = pathAt(trimmedParabolaDoc(0.25, 0.75), 'curve', 'the trimmed parabola under moved:trim', 0, { planted: 'moved:trim' });
    failsNaming(trimFailures(f, 'trim'), ['trim'], 'moved:trim against the arc-length reference');
  }, TIMEOUT);

  it('AC7 #160.722b5447 an arrow at the end of the parabola trimmed to 0.25, 0.5 and 1 has its tip at that fraction of its arc length within 0.1 u, along the tangent within 1°', () => {
    const failures: string[] = [];
    for (const end of [0.25, 0.5, 1]) {
      const f = pathAt(trimmedParabolaDoc(0, end, { ends: { end: 'arrow' } }), 'curve', `the parabola trimmed to ${end} with an arrow`);
      const tip = f.ends?.['end'];
      if (tip === undefined) { failures.push(`trim to ${end}: no end arrow in the frame`); continue; }
      const want = pointAndAngleAtArcFraction(PARABOLA, end);
      if (!(dist(tip.tip, want.point) <= 0.1)) failures.push(`trim to ${end}: the tip at ${formatPoint(tip.tip)}, ${dist(tip.tip, want.point).toFixed(4)} u from ${formatPoint(want.point)}`);
      if (!(Math.abs(angleDiff(tip.angle, want.angle)) <= 1)) failures.push(`trim to ${end}: the arrow points ${tip.angle.toFixed(3)}°, not ${want.angle.toFixed(3)}° ± 1°`);
    }
    none(failures, 'the trimmed arrow against the parabola\'s arc length');
  }, TIMEOUT);
});

const straightPathsDoc = figure('oracle-straight-paths', [300, 300], [
  pathItem('square', 'a0', 'M 0 0 L 100 0 L 100 100 L 0 100 L 0 0'),
  pathItem('corner', 'a1', 'M 0 0 L 100 0 L 100 100'),
  pathItem('diagonal', 'a2', 'M 0 0 L 100 100'),
  pathItem('down', 'a3', 'M 100 100 L 100 150'),
  pathItem('east', 'a4', 'M 100 100 L 150 100'),
  pathItem('south', 'a5', 'M 100 100 L 100 150'),
  pathItem('west', 'a6', 'M 100 100 L 50 100'),
  pathItem('north', 'a7', 'M 100 100 L 100 50'),
  pathItem('sample', 'a8', 'M 100 100 C 150 100 50 150 100 150'),
]);
const SQUARE_BY_PROGRESS_RATIO: [number, Pt][] = [[0, [0, 0]], [0.125, [50, 0]], [0.25, [100, 0]], [0.375, [100, 50]], [0.5, [100, 100]], [0.625, [50, 100]], [0.75, [0, 100]], [0.875, [0, 50]], [1, [0, 0]]];
const SQUARE_BY_PROGRESS: [number, Pt][] = [[0, [0, 0]], [50, [50, 0]], [100, [100, 0]], [150, [100, 50]], [200, [100, 100]], [250, [50, 100]], [300, [0, 100]], [350, [0, 50]], [400, [0, 0]]];

describe('AC13 #160.1ee10a32 traversal of straight-line paths and a sample cubic through #at and #length', () => {
  it('AC13 #160.1ee10a32 a square of four 100 u lines has #length 400, and sampled by progress ratio and by progress each point lies on the square within 0.1 u (progress 150 is 50 u into the second side)', () => {
    const anchors = ['#length', ...new Set([...SQUARE_BY_PROGRESS_RATIO.map(([f]) => atAnchorName(f)), ...SQUARE_BY_PROGRESS.map(([p]) => atAnchorName(p / 400))])];
    const f = pathAt(straightPathsDoc, 'square', 'the square of four 100 u lines', 0, { anchors });
    const length = lengthAnchorOf(f, 'the square');
    expect(Math.abs(length - 400), `the square's #length is 400 ± 0.01; got ${length}`).toBeLessThanOrEqual(0.01);
    none([
      ...atAnchorFailures(f, SQUARE_BY_PROGRESS_RATIO.map(([r, p]) => ({ f: r, point: p })), 'progress ratio'),
      ...atAnchorFailures(f, SQUARE_BY_PROGRESS.map(([p, q]) => ({ f: p / 400, point: q })), 'progress'),
    ], 'the square sampled by progress ratio and by progress');
  }, TIMEOUT);

  it('AC13 #160.1ee10a32 removing a point: #at:0.5 of (0,0) (100,0) (100,100) is (100, 0), and of (0,0) (100,100) is (50, 50)', () => {
    none([
      ...atAnchorFailures(pathAt(straightPathsDoc, 'corner', 'three points', 0, { anchors: ['#at:0.5'] }), [{ f: 0.5, point: [100, 0] }], 'three points'),
      ...atAnchorFailures(pathAt(straightPathsDoc, 'diagonal', 'two points', 0, { anchors: ['#at:0.5'] }), [{ f: 0.5, point: [50, 50] }], 'two points'),
    ], 'the point halfway along before and after the removal');
  }, TIMEOUT);

  it('AC13 #160.1ee10a32 a 50 u line\'s #length is 50 and it samples (0, 0), (0, 25), (0, 50); sampled with rotation 25 u along, each of four lines gives its midpoint and its angle, 0°, 90°, 180° and −90°', () => {
    const down = pathAt(straightPathsDoc, 'down', 'the straight line', 0, { anchors: ['#length', '#at:0', '#at:0.5', '#at:1'] });
    expect(Math.abs(lengthAnchorOf(down, 'the straight line') - 50), 'the straight line\'s length').toBeLessThanOrEqual(0.01);
    const failures = atAnchorFailures(down, [{ f: 0, point: [100, 100] }, { f: 0.5, point: [100, 125] }, { f: 1, point: [100, 150] }], 'the straight line');
    const rotations: [string, Pt, number][] = [['east', [125, 100], 0], ['south', [100, 125], 90], ['west', [75, 100], 180], ['north', [100, 75], -90]];
    for (const [id, p, a] of rotations) failures.push(...atAnchorFailures(pathAt(straightPathsDoc, id, `the ${id} line`, 0, { anchors: ['#at:0.5'] }), [{ f: 0.5, point: p, angle: a }], id));
    none(failures, 'the line samples and rotations');
  }, TIMEOUT);

  it('AC13 #160.1ee10a32 a sample cubic is longer than its 50 u chord, and its #length and #at:0.5 are its arc length\'s within 0.01 u and 0.1 u', () => {
    const seg: Pt[] = [[100, 100], [150, 100], [50, 150], [100, 150]];
    const f = pathAt(straightPathsDoc, 'sample', 'the sample cubic', 0, { anchors: ['#length', '#at:0.5'] });
    const length = lengthAnchorOf(f, 'the sample cubic');
    expect(length, 'longer than a straight between its points').toBeGreaterThan(50);
    expect(Math.abs(length - arcLengthTo(seg, 1)), `#length ${length} against the integrated ${arcLengthTo(seg, 1).toFixed(5)}`).toBeLessThanOrEqual(0.01);
    none(atAnchorFailures(f, [{ f: 0.5, ...pointAndAngleAtArcFraction(seg, 0.5) }], 'the sample cubic'), 'its midpoint by arc length');
  }, TIMEOUT);
});
