import { describe, expect, it } from 'vitest';
import { albersParallel, distanceToSegment, type Xy } from './closed-forms.ts';
import { GRID_ALBERS, GRID_AT, GRID_SCALE, albersGridDoc } from './fixtures.ts';
import { AC, TIMEOUT, arr, markOn2d, none, num, obj, plantedFails, points, str, useRender, type JsonObject } from './helpers.ts';

const render = useRender();
const EVERY = [100, 105, 110, 115, 120];
const PARALLELS = [20, 25, 30, 35, 40];
const STRAY_PX = 0.25;
const F32_PX = 0.002;
const SAMPLES = 16;

interface Line { kind: string; deg: number; points: Xy[] }
function lines(planted?: string): Line[] {
  const answer = markOn2d(render(), albersGridDoc(), 'grat', planted);
  return arr(answer['lines'], 'grat.lines').map((v, i) => {
    const l = obj(v, `grat.lines[${i}]`) as JsonObject;
    return { kind: str(l['kind'], `grat.lines[${i}].kind`), deg: num(l['deg'], `grat.lines[${i}].deg`), points: points(l['points'], `grat.lines[${i}].points`) };
  });
}
const degreesOf = (all: Line[], kind: string): number[] => [...new Set(all.filter((l) => l.kind === kind).map((l) => l.deg))].sort((a, b) => a - b);

function strayFromArc(line: Line): number {
  const { centre, radius } = albersParallel(GRID_ALBERS, line.deg, GRID_SCALE, GRID_AT);
  const off = (p: Xy): number => Math.abs(Math.hypot(p[0] - centre[0], p[1] - centre[1]) - radius);
  let worst = 0;
  for (let i = 0; i + 1 < line.points.length; i++) {
    const [a, b] = [line.points[i]!, line.points[i + 1]!];
    for (let k = 0; k <= SAMPLES; k++) worst = Math.max(worst, off([a[0] + ((b[0] - a[0]) * k) / SAMPLES, a[1] + ((b[1] - a[1]) * k) / SAMPLES]));
  }
  return worst;
}
const parallelFailures = (all: Line[]): string[] =>
  all.filter((l) => l.kind === 'parallel').flatMap((l) => {
    const stray = strayFromArc(l);
    return stray > STRAY_PX + F32_PX || l.points.length < 2 ? [`parallel ${l.deg} strays ${stray.toFixed(3)} px from its closed-form arc (${l.points.length} points)`] : [];
  });

describe(`${AC[5]} the graticule strokes its lines along their projected curves`, () => {
  it(`${AC[5]} over 100–120°E, 20–40°N at every 5: 5 meridians and 5 parallels, each parallel within 0.25 px of its closed-form arc`, () => {
    const all = lines();
    expect(degreesOf(all, 'meridian'), 'the meridians stroked').toEqual(EVERY);
    expect(degreesOf(all, 'parallel'), 'the parallels stroked').toEqual(PARALLELS);
    expect(all.every((l) => l.kind === 'meridian' || l.kind === 'parallel'), 'every line is a meridian or a parallel').toBe(true);
    none(parallelFailures(all), 'the parallels on their arcs');
    const thirty = all.find((l) => l.kind === 'parallel' && l.deg === 30)!;
    const chord = distanceToSegment(thirty.points[Math.floor(thirty.points.length / 2)]!, thirty.points[0]!, thirty.points.at(-1)!);
    expect(chord, 'parallel 30 bows away from the chord between its ends').toBeGreaterThan(1);
  }, TIMEOUT);

  it(`${AC[5]} the planted straight parallel fails, naming parallel 30`, () => {
    plantedFails(parallelFailures(lines('straight_parallel')), 'parallel 30', 'straight_parallel');
  }, TIMEOUT);
});
