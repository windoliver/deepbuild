import { describe, expect, it } from 'vitest';
import {
  AC, CONTROL, DOC, TIMEOUT, arr, entryOf, lesson, markerTime, num, obj, onPiece, secs, track, useFolders, useShow, without, type JsonObject,
} from './helpers.ts';

const ID = AC[4];
const bin = useShow();
const folder = useFolders();

interface Shown { t: number; play: number; seek: number }
function positions(piece: JsonObject, list: JsonObject[], times: number[], what: string): Shown[] {
  const [d] = onPiece(bin(), folder(), piece, [{ call: 'determinism', doc: DOC, display_hz: 30, at_times: times, track: list }], what);
  const r = obj(d, what);
  expect(r['outcome'], `${what}: determinism compares`).toBe('compared');
  return arr(r['frames'], `${what}: frames`).map((f, i) => {
    const o = obj(f, `${what}: frames[${i}]`);
    return { t: num(o['t'], 'its t'), play: num(obj(o['play'], 'play')['position'], 'play.position'), seek: num(obj(o['seek'], 'seek')['position'], 'seek.position') };
  });
}
const after = (t: number): number[] => [1, 5, 30, 120].map((s) => t + secs(s));
function heldFailures(shown: Shown[], stage: number, at: number, what: string): string[] {
  return shown.flatMap((s) => (['play', 'seek'] as const).filter((side) => s[side] >= at).map((side) => `${what}: ${side === 'play' ? 'played' : 'sought'} to ${s.t}, the timeline is at ${s[side]}, past stage-${stage}'s marker at ${at}`));
}

describe(`${ID} stage 2 waits for a choice and stage 3 for the tap on the book`, () => {
  it(`${ID} with no choice the timeline never reaches stage 3, and with no tap on the book never stage 4, seeked or played`, () => {
    const piece = lesson();
    const list = track();
    const choice = entryOf(list, CONTROL.predict);
    const push = entryOf(list, CONTROL.push);
    const [three, four] = [markerTime(piece, 'stage-3'), markerTime(piece, 'stage-4')];
    const noChoice = without(list, (e) => e['t'] as number >= choice.t);
    const noPush = without(list, (e) => e['t'] as number >= push.t);
    expect(heldFailures(positions(piece, noChoice, after(choice.t), 'no choice'), 3, three, 'with no choice'), 'stage 2 holds').toEqual([]);
    expect(heldFailures(positions(piece, noPush, after(push.t), 'no push'), 4, four, 'with no push'), 'stage 3 holds').toEqual([]);
    const [whole] = positions(piece, list, [push.t + secs(120)], 'the whole track');
    expect(whole!.play >= four && whole!.seek >= four, `on the whole track, 120 s after the push, the timeline is past stage-4's marker at ${four}: ${JSON.stringify(whole)}`).toBe(true);
  }, TIMEOUT);
});
