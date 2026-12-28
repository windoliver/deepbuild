import { describe, expect, it } from 'vitest';
import {
  AC, FORWARD, FULL, JAR_AT, KETTLE_AT, KETTLE_TRAVEL_Z, MOUTH, RIBBON, RIBBON_WIDTH, SAMPLES, SCALE, SPAN_S, SPOUT, TIMEOUT, brief, distance, docId,
  entriesOf, errorsOf, flowRun, keepProgram, kettleScene, namesId, none, plus, presented, ribbonItem, ruleOf, sampleAt, sampleCall, sampleOf, show,
  useBuilds, useFolders, type JsonObject, type Sample, type V3,
} from './helpers.ts';

const bin = useBuilds([FULL]);
const folder = useFolders();
const [BOUND, CLEAN, TYPED, NEGATIVE] = [docId(1), docId(2), docId(3), docId(4)];
const kettleAt = (t: number): V3 => [KETTLE_AT[0], KETTLE_AT[1], (KETTLE_TRAVEL_Z * t) / (SPAN_S * 705_600_000)];

function sampled(reduced: boolean): Sample[] {
  const evidence = folder();
  const program = keepProgram(evidence);
  const [shown, ...frames] = flowRun(bin(FULL), evidence, [BOUND], [
    show(BOUND, kettleScene('A kettle pouring into a jar', program, ribbonItem())),
    ...Array.from({ length: SAMPLES }, (_, k) => sampleCall(BOUND, sampleAt(k), reduced)),
  ]);
  presented(shown!, 'the kettle and the jar joined by a flow3d ribbon bound to a logic array');
  return frames.map((f, k) => sampleOf(f, sampleAt(k), `${reduced ? 'under reduced motion, ' : ''}sample ${k} at ${sampleAt(k)} flicks`));
}
const widthProblems = (samples: Sample[]): string[] => samples
  .filter((s) => !(Math.abs(s.width - s.value * SCALE) <= 1e-9))
  .map((s) => `at ${s.t} flicks the ribbon is ${s.width} m wide, not its value ${s.value} × ${SCALE} m = ${s.value * SCALE} m within 1e-9 m`);
const spread = (xs: number[]): number => Math.max(...xs) - Math.min(...xs);

describe(`${AC[1]} a flow3d ribbon from a kettle's anchor to a jar's anchor, its value read from a logic array`, () => {
  it(`${AC[1]} at 20 sampled times the ribbon is value × 1e-5 m wide within 1e-9 m, both ends sit on their anchors within 1e-6 m as the kettle moves, and the dash moves only from from to to`, () => {
    const samples = sampled(false);
    expect(spread(samples.map((s) => s.value)), `the logic array's value changes over the samples: ${brief(samples.map((s) => s.value))}`).toBeGreaterThan(0);
    expect(spread(samples.map((s) => s.kettle[2])), 'the kettle moves over the samples').toBeGreaterThan(0.1);
    none([
      ...widthProblems(samples),
      ...samples.filter((s) => !(distance(s.kettle, kettleAt(s.t)) <= 1e-6)).map((s) => `at ${s.t} flicks the kettle stands at ${brief(s.kettle)}, not ${brief(kettleAt(s.t))} where its channel puts it`),
      ...samples.filter((s) => !(distance(s.start, plus(s.kettle, SPOUT)) <= 1e-6)).map((s) => `at ${s.t} flicks the ribbon starts at ${brief(s.start)}, ${distance(s.start, plus(s.kettle, SPOUT))} m from the kettle's spout ${brief(plus(s.kettle, SPOUT))}`),
      ...samples.filter((s) => !(distance(s.end, plus(s.jar, MOUTH)) <= 1e-6 && distance(s.jar, JAR_AT) <= 1e-6)).map((s) => `at ${s.t} flicks the ribbon ends at ${brief(s.end)}, ${distance(s.end, plus(JAR_AT, MOUTH))} m from the jar's mouth ${brief(plus(JAR_AT, MOUTH))}`),
      ...samples.slice(1).filter((s, k) => !(s.travel > samples[k]!.travel)).map((s, k) => `the dash moves from ${samples[k]!.travel} m to ${s.travel} m along the ribbon between ${samples[k]!.t} and ${s.t} flicks, not onward from from to to`),
    ], 'the ribbon at each of the 20 samples');
  }, TIMEOUT);

  it(`${AC[1]} under reduced motion the dash holds still and the width still follows the value`, () => {
    const samples = sampled(true);
    expect(spread(samples.map((s) => s.value)), `the logic array's value still changes under reduced motion: ${brief(samples.map((s) => s.value))}`).toBeGreaterThan(0);
    none([
      ...widthProblems(samples),
      ...(spread(samples.map((s) => s.travel)) === 0 ? [] : [`the dash moves under reduced motion: its travel reads ${brief(samples.map((s) => s.travel))}`]),
    ], 'the ribbon at each of the 20 samples under reduced motion');
  }, TIMEOUT);

  it(`${AC[1]} a planted ribbon whose width is typed in metres instead of read from its value fails with ${RIBBON_WIDTH}, and a negative value fails with ${FORWARD}, each naming the ribbon`, () => {
    const [clean, typed, negative] = flowRun(bin(FULL), folder(), [CLEAN, TYPED, NEGATIVE], [
      show(CLEAN, kettleScene('A kettle pouring 1500 W into a jar', null, ribbonItem({ value: 1500 }))),
      show(TYPED, kettleScene('A kettle pouring into a jar, its ribbon typed 2 cm wide', null, ribbonItem({ value: 1500, width: 0.02 }))),
      show(NEGATIVE, kettleScene('A jar pouring back into a kettle', null, ribbonItem({ value: -500 }))),
    ]);
    presented(clean!, 'the control: the ribbon at 1500 W with no width typed');
    expect(errorsOf(entriesOf(clean!)).map((e) => brief(e, 600)), 'the control raises no error').toEqual([]);
    const failing = (r: JsonObject, rule: string): string[] => {
      const named = errorsOf(entriesOf(r)).filter((e) => ruleOf(e) === rule && namesId(e, RIBBON));
      return [
        ...(r['outcome'] === 'presented' ? [`it is presented`] : []),
        ...(named.length ? [] : [`no error ${rule} names ${RIBBON}: ${brief(entriesOf(r), 2000)}`]),
      ];
    };
    none([
      ...failing(typed!, RIBBON_WIDTH).map((p) => `the ribbon typed 0.02 m wide: ${p}`),
      ...failing(negative!, FORWARD).map((p) => `the ribbon at -500 W: ${p}`),
    ], 'each planted ribbon is refused, naming it');
  }, TIMEOUT);
});
