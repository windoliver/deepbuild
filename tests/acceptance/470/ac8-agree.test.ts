import { describe, expect, it } from 'vitest';
import { AC, OCCT, TIMEOUT, USD, hubOf, proof } from './helpers.ts';
import { USD_BREP_FIXTURES, fixtureRuns, installReal, type Measured } from './real.ts';

const SHAPES = [...USD_BREP_FIXTURES, 'occt sample shapes'];

function disagreements(name: string, a: Measured, b: Measured): string[] {
  const out: string[] = [];
  if (a.parts.length !== b.parts.length) return [`${name}: ${a.parts.length} parts through ${OCCT}, ${b.parts.length} through ${USD}`];
  a.parts.forEach((p, i) => {
    const q = b.parts[i]!;
    const acc = Math.max(Number(p.exact.accuracy), Number(q.exact.accuracy));
    for (const k of ['volume', 'area'] as const) {
      const [x, y] = [Number(p.exact[k]), Number(q.exact[k])];
      if (!(Math.abs(x - y) <= acc * Math.max(Math.abs(x), Math.abs(y)))) out.push(`${name} ${p.id}: exact.${k} ${x} and ${y} differ past ${acc}`);
    }
    const bound = Math.max(
      Number(p.exact.accuracy) * Math.abs(Number(p.exact.volume)) + Number(p.error?.measured) * Number(p.exact.area),
      Number(q.exact.accuracy) * Math.abs(Number(q.exact.volume)) + Number(q.error?.measured) * Number(q.exact.area),
    );
    if (!(Math.abs(p.meshVolume - q.meshVolume) <= bound)) out.push(`${name} ${p.id}: mesh volumes ${p.meshVolume} and ${q.meshVolume} differ past the volume bound ${bound}`);
  });
  return out;
}

describe(`${AC[8]} The two tools agree on usd-brep's own .brep fixtures and Open CASCADE's sample shapes: exact.volume and exact.area within the larger of their accuracies, mesh volumes within the volume bound`, () => {
  it(`${AC[8]} each pinned shape through ${OCCT} and ${USD} agrees in exact.volume, exact.area and mesh volume`, async () => {
    const wo = await hubOf('agree-occt');
    await installReal(wo, OCCT);
    const wu = await hubOf('agree-usd');
    await installReal(wu, USD);
    const a = await fixtureRuns(wo, OCCT, SHAPES);
    const b = await fixtureRuns(wu, USD, SHAPES);
    proof('ac8-agree.json', { occt: a, usd: b });
    expect(a.flatMap((r, i) => disagreements(r.name, r.m, b[i]!.m))).toEqual([]);
  }, TIMEOUT);

  it(`${AC[8]} the agreement judge flags a usd-brep area 1.4% off, as at its default accuracy of 1e-3`, () => {
    const part = (area: number, accuracy: number) => ({ id: 'plate', meshVolume: 1e-5, exact: { volume: 1e-5, area, accuracy }, error: { measured: 0 } });
    const m = (area: number, accuracy: number): Measured => ({ report: {}, parts: [part(area, accuracy)] });
    expect(disagreements('plate', m(0.006, 1e-6), m(0.006, 1e-6))).toEqual([]);
    expect(disagreements('plate', m(0.006, 1e-6), m(0.006 * 1.014, 1e-6)).length).toBe(1);
  });
});
