import { describe, expect, it } from 'vitest';
import { failsNaming, none, useDir, useShow } from '../433/helpers.ts';
import { RELEASE, observe, versionProblems, type EngineCase } from './engine.ts';
import { AC, SLOW, fmtPoint, frame, landingProblems, landings, planeProblems, plus, type Framing, type Planted, type Size, type V2, type V3 } from './helpers.ts';

const bin = useShow();
const dir = useDir();

const LANDMARK: V3 = [1.5, -0.75, -6];
const AXIS: V3 = [0, 0, -6];
const SHIFT: V3 = [12.5, -3, 40];
const ASPECTS: Size[] = [[1600, 900], [900, 1600]];
const ONLY_ASPECT: Framing[] = ASPECTS.map((size) => ({ title: `${size[0]} × ${size[1]} with only the viewport aspect`, size, params: {}, points: [LANDMARK] }));
const STILL: Framing = { title: '1600 × 900 at the origin', size: [1600, 900], params: {}, points: [LANDMARK, AXIS] };
const MOVED: Framing = { title: '1600 × 900 moved by (12.5, −3, 40) m', size: [1600, 900], params: { position: SHIFT }, points: [plus(LANDMARK, SHIFT), plus(AXIS, SHIFT)] };

function planesAndShift(planted?: Planted): { planes: string[]; shift: string[] } {
  const [still, moved] = frame(bin(), dir(), [STILL, MOVED], planted).seen;
  const before = landings(still!);
  if (before.problem) return { planes: planeProblems(still!, 0.05, 4000), shift: [before.problem] };
  const want = before.points.map((p) => p ?? ([NaN, NaN] as V2));
  const shift = landingProblems(moved!, want, 1e-6).map((p) => `position: ${p} where the unmoved camera put it`);
  return { planes: planeProblems(still!, 0.05, 4000), shift };
}

describe(`${AC[2]} the engine's defaults at the declared viewport aspect`, () => {
  it(`${AC[2]} with only the viewport aspect supplied, the off-axis landmark lands where the pinned ${RELEASE.tag} engine's Camera3D puts it within 0.5 px`, () => {
    const ours = frame(bin(), dir(), ONLY_ASPECT).seen;
    const read = ours.map((s) => landings(s));
    const oursProblems = read.flatMap((r) => (r.problem ? [r.problem] : []));
    const cases: EngineCase[] = ONLY_ASPECT.map((f) => ({ id: f.title, size: f.size, written: {}, points: f.points }));
    const engine = observe(dir(), cases);
    if (!engine.record) expect.fail(`BLOCKED: ${engine.blocked!}; this is not a pass${oursProblems.length ? `. Ours, meanwhile:\n  ${oursProblems.join('\n  ')}` : ''}`);
    const record = engine.record;
    console.log(`the engine's record: ${JSON.stringify(record)}`);
    const problems = [...versionProblems(record), ...oursProblems];
    ONLY_ASPECT.forEach((f, i) => {
      const seen = record.cases.find((c) => c.id === f.title);
      if (!seen) return problems.push(`${f.title}: the engine observed no such case`);
      if (seen.viewport[0] !== f.size[0] || seen.viewport[1] !== f.size[1]) problems.push(`${f.title}: the engine's viewport was ${fmtPoint(seen.viewport)}, not ${fmtPoint(f.size)}`);
      if (!read[i]!.problem) problems.push(...landingProblems(ours[i]!, [seen.points[0]!], 0.5));
    });
    none(problems, `ours against the engine ${String(record.version['string'])} (${String(record.version['hash'])})`);
  }, SLOW);

  it(`${AC[2]} reads back near 0.05 m and far 4,000 m, and translating the camera and the landmarks by one vector keeps their frame positions`, () => {
    const p = planesAndShift();
    none([...p.planes, ...p.shift], 'the planes and the translated frame');
  }, SLOW);

  it(`${AC[2]} the planted camera_position_dropped fails the translated frame, naming position`, () => {
    const p = planesAndShift('camera_position_dropped');
    none(p.planes, 'the twin keeps the planes');
    failsNaming(p.shift, ['position', MOVED.title], 'the planted camera_position_dropped');
  }, SLOW);

  it(`${AC[2]} the planted camera_planes_auto fails the read back, naming near and far`, () => {
    failsNaming(planesAndShift('camera_planes_auto').planes, ['near', 'far'], 'the planted camera_planes_auto');
  }, SLOW);
});
