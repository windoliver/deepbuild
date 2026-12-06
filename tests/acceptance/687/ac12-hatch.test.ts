import { describe, expect, it } from 'vitest';
import {
  AC, CONTROL, DOC, TIMEOUT, arr, dataHashOf, entries, entryAt, evalAt, lesson, num, obj, onPiece, requireReferenceMac, secs, sorted, str, textsOf, track, useFolders, useShow,
  without, type JsonObject,
} from './helpers.ts';

const ID = AC[12];
const bin = useShow();
const folder = useFolders();
const FRAME = secs(1 / 30);

function settledTimes(list: JsonObject[]): number[] {
  const e = entries(list);
  const first = (c: string): number => e.find((x) => x.control === c)!.t;
  const leaving = [CONTROL.next, CONTROL.predict, CONTROL.push, CONTROL.flap, CONTROL.tap].map(first);
  return [...leaving, e[e.length - 1]!.t + secs(3)].map((t) => t - FRAME);
}
function hashFailures(look: string, planted?: string): string[] {
  const piece = lesson();
  const paper = without(track(), (e) => e['control'] === CONTROL.look);
  const list = look === 'paper' ? paper : sorted([entryAt(0, CONTROL.look, look), ...paper]);
  const times = settledTimes(paper);
  const [d] = onPiece(bin(), folder(), piece, [{ call: 'determinism', doc: DOC, display_hz: 30, at_times: times, track: list }], `the six stages in ${look}`, planted);
  expect(obj(d, 'determinism')['outcome'], 'determinism compares').toBe('compared');
  return arr(obj(d, 'determinism')['frames'], 'frames').flatMap((f, i) => {
    const o = obj(f, `frames[${i}]`);
    const [play, seek] = [str(obj(o['play'], 'play')['pixel_hash'], 'play.pixel_hash'), str(obj(o['seek'], 'seek')['pixel_hash'], 'seek.pixel_hash')];
    return play === seek ? [] : [`stage ${i} in ${look}, at ${num(o['t'], 't')}: played ${play}, sought ${seek}`];
  });
}

describe(`${ID} the hatching never reseeds, and Night and back changes only the look`, () => {
  it(`${ID} each stage's settled frame has the same pixel hash played or sought, in Paper and in Night, on the reference Mac`, () => {
    lesson();
    requireReferenceMac();
    expect([...hashFailures('paper'), ...hashFailures('night')], 'each stage, played against sought').toEqual([]);
  }, TIMEOUT);

  it(`${ID} switching to Night and back keeps the evaluated data hash and every label and counter`, () => {
    const piece = lesson();
    const list = track();
    const looks = entries(list).filter((e) => e.control === CONTROL.look);
    expect(looks.map((e) => e.value), 'the track switches to Night and back to Paper').toEqual(['night', 'paper']);
    const paper = without(list, (e) => e['control'] === CONTROL.look);
    const at = looks[1]!.t + secs(1);
    const r = onPiece(bin(), folder(), piece, [evalAt(at, { dataHash: true, texts: true, track: list }), evalAt(at, { dataHash: true, texts: true, track: paper })], 'Night and back');
    expect(dataHashOf(r[0], 'after Night and back'), 'the evaluated data hash after Night and back equals the one that never switched').toBe(dataHashOf(r[1], 'never switched'));
    expect(textsOf(r[0], 'after Night and back'), 'every label and counter').toEqual(textsOf(r[1], 'never switched'));
  }, TIMEOUT);

  it(`${ID} a planted hatch seeded from playback fails, played against sought`, () => {
    lesson();
    requireReferenceMac();
    expect(hashFailures('paper', 'hatch_seed_follows_playback').length, 'the planted hatch seeded from playback').toBeGreaterThan(0);
  }, TIMEOUT);
});
