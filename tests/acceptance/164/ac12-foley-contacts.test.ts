import { describe, expect, it } from 'vitest';
import {
  CRITERIA, FLICKS, FOLEY_DIR, PLANTED, SAMPLE, TIMEOUT, VARIANTS, brief, doneJob, dropWorld, failsNaming, filmOf, firstDifference, foleyPlanCall, hitSpawn, hitsOf, installFoley,
  mixCall, mixOf, none, obj, onsetFailures, pcmOf, physicsBakeOf, runMix, runPhysics, sampleAt, secs, soundJudgesFailTheirPlants, useBins, useFolders, voiceFailures,
  type Drop, type Hit, type JsonObject, type Mix, type Pcm, type Planted, type SegmentAsk,
} from './helpers.ts';

const ID = CRITERIA[12];
const bin = useBins(['deep-show', 'deep-physics']);
const folder = useFolders();
const SPAN = 2;
const BURST = 256;
const DROPS: Drop[] = Array.from({ length: 8 }, (_, k) => ({ id: `drop${k}`, material: k % 2 ? 'metal' : 'paper', at: [k - 3.5, 0, 0], height: 0.16 + 0.11 * k }));
const LEVEL: Record<string, number> = { paper: 0.1, metal: 0.5 };
const WINDOWS = [0.31, 0.12, 0.44, 0.2].map((s) => secs(s));
const amplitudeOf = (job: string | null, output: string | null): number => (LEVEL[(job ?? '').split('.')[1] ?? ''] ?? Number.NaN) + 0.01 * VARIANTS.indexOf(output ?? '');
const film = (): JsonObject => filmOf({ span: SPAN, world: dropWorld(DROPS), spawn: hitSpawn() });

interface Read { hits: Hit[]; mix: Mix; pcm: Pcm; windows: (number | null)[]; cold: Mix; coldWindows: (number | null)[] }
function read(planted?: Planted): Read {
  const evidence = folder();
  const [baked] = runPhysics(bin('deep-physics'), [{ call: 'bake', world: dropWorld(DROPS), steps: SPAN * 120 }]);
  const hits = hitsOf(physicsBakeOf(baked!, 'the film\'s world, baked alone').rows);
  const [installed, planned] = runMix(bin('deep-show'), evidence, [installFoley(FOLEY_DIR), foleyPlanCall(film())]);
  expect(installed!['code'], `the foley pack installs: ${brief(installed, 600)}`).toBeUndefined();
  const plan = obj(planned!['jobs'], `foley_plan's jobs: ${brief(planned, 600)}`);
  expect(Object.keys(plan).sort(), 'the film binds paper and metal, so its hit is planned for both').toEqual(['foley.metal.hit', 'foley.paper.hit']);
  const jobs = Object.entries(plan).map(([job, request]) => doneJob(evidence, obj(request, `the request of ${job}`), (_, i) => new Float32Array(BURST).fill(amplitudeOf(job, VARIANTS[i]!))));
  const whole: SegmentAsk = { from: 0, to: SPAN * FLICKS, write: true };
  const seeks: SegmentAsk[] = WINDOWS.map((t) => ({ from: t, to: t + secs(0.15), write: true }));
  const [, played] = runMix(bin('deep-show'), evidence, [installFoley(FOLEY_DIR), mixCall(film(), [whole, ...seeks])], { jobs, ...(planted ? { planted } : {}) });
  const mix = mixOf(played!, 1 + seeks.length, 'the film, played then sought into');
  const pcm = pcmOf(evidence, mix.segments[0]!, 'the film, played');
  const [, sought] = runMix(bin('deep-show'), evidence, [installFoley(FOLEY_DIR), mixCall(film(), seeks)], { jobs, ...(planted ? { planted } : {}) });
  const cold = mixOf(sought!, seeks.length, 'the film, sought into cold');
  const differs = (m: Mix, at: number): (number | null)[] =>
    seeks.map((w, i) => firstDifference(pcm, pcmOf(evidence, m.segments[at + i]!, `the seek to ${w.from} flicks`), sampleAt(w.from), sampleAt(w.to)));
  return { hits, mix, pcm, windows: differs(mix, 1), cold, coldWindows: differs(cold, 0) };
}
function soundFailures(r: Read): string[] {
  const failures = [...voiceFailures(r.mix.voices, r.hits, 'hit', 'the film'), ...onsetFailures(r.pcm.channels[0]!, r.pcm.channels[1]!, r.pcm.first, r.mix.voices.map((v) => v.start), 1e-6, 'the film')];
  const gains = r.mix.voices.map((v) => Math.abs(r.pcm.channels[0]![sampleAt(v.start) - r.pcm.first] ?? 0) / amplitudeOf(v.job, v.output));
  const odd = gains.findIndex((g) => !(Math.abs(g / gains[0]! - 1) <= 1e-3));
  if (odd >= 0) failures.push(`voice ${odd} sounds at ${gains[odd]!.toFixed(5)} of the level of the variant it names (${r.mix.voices[odd]!.job} ${r.mix.voices[odd]!.output}), and voice 0 at ${gains[0]!.toFixed(5)} of its own`);
  return failures;
}
function seekFailures(r: Read): string[] {
  const failures: string[] = [];
  [...r.windows, ...r.coldWindows].forEach((d, i) => { if (d !== null) failures.push(`${i < WINDOWS.length ? 'sought after playing' : 'sought cold'}, the window at ${WINDOWS[i % WINDOWS.length]! / FLICKS} s differs from playing at sample ${d}`); });
  const list = (m: Mix): string => JSON.stringify(m.voices.map((v) => [v.spawn, v.occurrence, v.start, v.job, v.output]));
  if (list(r.cold) !== list(r.mix)) failures.push(`the cold seeks' voices differ from playing's: ${list(r.cold).slice(0, 400)} against ${list(r.mix).slice(0, 400)}`);
  return failures;
}
let kept: Read | undefined;
const clean = (): Read => (kept ??= read());

describe(`${ID} a film bound to paper and metal plays a hit for each contact from its contact material's tag, on its occurrence's sample`, () => {
  it(`${ID} eight contacts, four of paper and four of metal: each starts one voice of its tag's hit on the sample of its occurrence's flick`, () => {
    soundJudgesFailTheirPlants();
    const r = clean();
    expect(r.hits.map((h) => h.tag), 'the fixture: the world\'s hits carry their balls\' contact material tags, four paper and four metal').toEqual(expect.arrayContaining(['paper', 'metal']));
    expect(r.hits.length, 'the fixture: eight balls land once each').toBe(8);
    expect(SAMPLE * 400, 'the fixture: a 120 Hz step is 400 samples').toBe(FLICKS / 120);
    none(soundFailures(r), 'the voices media_mix plans and the sound it renders');
  }, TIMEOUT);

  it(`${ID} seeking to any time plays the same voices`, () => {
    soundJudgesFailTheirPlants();
    const r = clean();
    none(voiceFailures(r.mix.voices, r.hits, 'hit', 'the film'), 'the voices playing starts');
    none(seekFailures(r), 'four windows sought to after playing and again cold, sample for sample, and the cold run\'s voices');
  }, TIMEOUT);

  it(`${ID} a planted spawn that takes the first bound collection's material for every contact (${PLANTED.firstCollection}) plays paper on metal and fails, naming the contact`, () => {
    soundJudgesFailTheirPlants();
    failsNaming(voiceFailures(read(PLANTED.firstCollection).mix.voices, clean().hits, 'hit', 'the film'), [/contact \d+ \(metal/, 'plays foley.paper.hit, not foley.metal.hit'], PLANTED.firstCollection);
  }, TIMEOUT);
});
