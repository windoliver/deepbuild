import { describe, expect, it } from 'vitest';
import {
  CRITERIA, FLICKS, HITS, PLANTED, RATE, TIMEOUT, dropWorld, encodeWav, energy, failsNaming, filmOf, firstDifference, hitsOf, inSeconds, mixCall, mixOf, none, onsetFailures, pcmOf, peak,
  physicsBakeOf, putAsset, runMix, runPhysics, sampleAt, secs, soundJudgesFailTheirPlants, toDb, useBins, useFolders,
  type Drop, type Hit, type JsonObject, type Mix, type Pcm, type Planted, type SegmentAsk, type Voice,
} from './helpers.ts';

const ID = CRITERIA[13];
const bin = useBins(['deep-show', 'deep-physics']);
const folder = useFolders();
const SPAN = 3;
const TONE = 0.2;
const GAIN = 0.5;
const CAMERA = { position: [0, 0, 0] as [number, number, number], forward: [0, 0, -1] as [number, number, number] };
const at = (x: number, height = 0.3): Drop => ({ id: `ball${x}`, material: 'metal', at: [x, 0, 0], height });
const tone = (): Float32Array => Float32Array.from({ length: TONE * RATE }, (_, i) => 0.5 * Math.cos((2 * Math.PI * 1000 * i) / RATE));

interface Heard { hits: Hit[]; mix: Mix; pcm: Pcm; sought: number | null }
function hear(drops: readonly Drop[], spawn: JsonObject, o: { remap?: JsonObject; planted?: Planted } = {}): Heard {
  const evidence = folder();
  const world = dropWorld(drops);
  const [baked] = runPhysics(bin('deep-physics'), [{ call: 'bake', world, steps: SPAN * 120 }]);
  const hits = hitsOf(physicsBakeOf(baked!, 'the lab\'s world, baked alone').rows);
  expect(hits.length, 'the fixture: each ball lands once').toBe(drops.length);
  const sound = putAsset(evidence, encodeWav(tone()));
  const film = filmOf({ span: SPAN, world, bound: false, threeD: CAMERA, ...(o.remap ? { remap: o.remap } : {}), spawn: { on: HITS, play: { src: { asset: sound }, in: 0, out: secs(TONE) }, gain: GAIN, cooldown: 0, ...spawn } });
  const after = hits[0]!.t + secs(0.1);
  const asks: SegmentAsk[] = [{ from: 0, to: SPAN * FLICKS, write: true }, { from: after, to: after + secs(0.05), write: true }];
  const [reply] = runMix(bin('deep-show'), evidence, [mixCall(film, asks)], o.planted ? { planted: o.planted } : {});
  const mix = mixOf(reply!, asks.length, 'the 3D lab, played then sought into');
  const pcm = pcmOf(evidence, mix.segments[0]!, 'the 3D lab, played');
  return { hits, mix, pcm, sought: firstDifference(pcm, pcmOf(evidence, mix.segments[1]!, 'the seek to 0.1 s after the hit'), sampleAt(after), sampleAt(after + secs(0.05))) };
}
const windowOf = (h: Heard, n = 0): [number, number] => { const s = sampleAt(h.hits[n]!.t) - h.pcm.first; return [s, s + TONE * RATE]; };
const level = (h: Heard): number => peak(h.pcm.channels[1]!, ...windowOf(h));
function startFailures(voices: readonly Voice[], hits: readonly Hit[], what: string): string[] {
  const failures: string[] = [];
  if (voices.length !== hits.length) failures.push(`${what}: ${hits.length} hits start ${voices.length} voices`);
  for (const h of hits) {
    const v = voices.find((x) => x.occurrence === h.index);
    if (!v) failures.push(`${what}: hit ${h.index} at ${inSeconds(h.t)} starts no voice`);
    else if (v.start !== h.t) failures.push(`${what}: hit ${h.index}'s voice starts at ${inSeconds(v.start)}, not ${inSeconds(h.t)}, its occurrence's parent flick`);
  }
  return failures;
}
const REPLAY: JsonObject = { target: 'lab', map: { replay: { on: HITS } } };
const replayed = (planted?: Planted): Heard => hear([at(4), at(-3, 2)], {}, { remap: REPLAY, ...(planted ? { planted } : {}) });
const replayFailures = (h: Heard): string[] => [
  ...startFailures(h.mix.voices, h.hits, 'under the replay'),
  ...onsetFailures(h.pcm.channels[0]!.map((x, i) => Math.max(Math.abs(x), Math.abs(h.pcm.channels[1]![i]!))), h.pcm.channels[1]!, h.pcm.first, h.hits.map((x) => x.t), 1e-6, 'under the replay'),
];
const kept = new Map<string, Heard>();
const once = (key: string, make: () => Heard): Heard => { if (!kept.has(key)) kept.set(key, make()); return kept.get(key)!; };
const plain = (): Heard => once('plain', () => hear([at(4)], {}));

describe(`${ID} in a 3D lab a hit is heard from where it happens`, () => {
  it(`${ID} by default a hit 4 m to the camera's right puts at least 99% of its energy in the right channel at the gain its spawn sets`, () => {
    soundJudgesFailTheirPlants();
    const [far, near] = [plain(), once('near', () => hear([at(1)], {}))];
    expect(Math.abs(far.hits[0]!.point[0] - 4) < 1e-3 && Math.abs(far.hits[0]!.point[2]) < 1e-3 && Math.abs(far.hits[0]!.point[1]) < 0.01, 'the fixture: the ball lands 4 m to the right of the camera, level with it').toBe(true);
    none(startFailures(far.mix.voices, far.hits, 'the lab'), 'the hit starts one voice at its flick');
    const [left, right] = [energy(far.pcm.channels[0]!, ...windowOf(far)), energy(far.pcm.channels[1]!, ...windowOf(far))];
    expect(right, 'the hit sounds in the right channel').toBeGreaterThan(0);
    expect(right / (left + right), `the right channel holds ${((100 * right) / (left + right)).toFixed(3)}% of the hit's energy`).toBeGreaterThanOrEqual(0.99);
    expect(Math.abs(level(far) / level(near) - 1), `at 4 m the hit peaks at ${level(far)} and at 1 m at ${level(near)}: with no distance set it keeps the gain its spawn sets`).toBeLessThanOrEqual(1e-3);
  }, TIMEOUT);

  it(`${ID} with distance {model: inverse, ref: 1 m} the hit plays 12.04 dB quieter`, () => {
    soundJudgesFailTheirPlants();
    const quiet = once('inverse', () => hear([at(4)], { distance: { model: 'inverse', ref: 1 } }));
    const db = toDb(level(quiet) / level(plain()));
    expect(Math.abs(db + 12.04), `with the inverse model the hit 4 m away plays ${db.toFixed(3)} dB against its level with no distance`).toBeLessThanOrEqual(0.01);
  }, TIMEOUT);

  it(`${ID} seeking to 0.1 s after the hit renders the same samples as playing`, () => {
    soundJudgesFailTheirPlants();
    const h = plain();
    expect(peak(h.pcm.channels[1]!, sampleAt(h.hits[0]!.t + secs(0.1)) - h.pcm.first, sampleAt(h.hits[0]!.t + secs(0.15)) - h.pcm.first), 'the hit still sounds 0.1 s after it starts').toBeGreaterThan(1e-4);
    expect(h.sought, 'the first sample at which the seek differs from playing').toBeNull();
  }, TIMEOUT);

  it(`${ID} in a 0.25× replay each hit's voice starts on the sample of its occurrence's parent flick`, () => {
    soundJudgesFailTheirPlants();
    const h = once('replay', () => replayed());
    expect(h.hits[1]!.t - h.hits[0]!.t, 'the fixture: the second hit comes while the first hit\'s replay runs, after the first voice has ended').toBeGreaterThan(secs(TONE));
    none(replayFailures(h), 'two hits, the second during the replay the first starts');
  }, TIMEOUT);

  it(`${ID} a planted spawn that starts a voice where the replay shows its hit (${PLANTED.shownFlick}) fails, naming the hit`, () => {
    soundJudgesFailTheirPlants();
    failsNaming(replayFailures(replayed(PLANTED.shownFlick)), [/hit \d/, 'its occurrence\'s parent flick'], PLANTED.shownFlick);
  }, TIMEOUT);
});
