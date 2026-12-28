import { describe, expect, it } from 'vitest';
import {
  AT_20_S, AT_3_S, CRITERION, TIMEOUT, WAKE_SPAN, boatDoc, boatView, namesItem, pixelHashes, refused, requireGpu, run, seconds, show, useBins, useDir,
  type JsonObject,
} from './helpers.ts';

const bins = useBins(['deep-gpu']);
const dir = useDir();

function towedWakeFailures(): string[] {
  const gpu = bins.bin('deep-gpu');
  const towed = boatDoc('logic');
  const keyed = boatDoc('channels');
  const [played] = run(gpu, dir(), [boatView(dir(), 'towed', towed, 0, AT_20_S + 1)]);
  const [late] = run(gpu, dir(), [boatView(dir(), 'towed', towed, AT_20_S, 1)]);
  const [early] = run(gpu, dir(), [boatView(dir(), 'towed', towed, AT_3_S, 1)]);
  const [keyedLate, keyedEarly] = run(gpu, dir(), [boatView(dir(), 'keyed', keyed, AT_20_S, 1), boatView(dir(), 'keyed', keyed, AT_3_S, 1)]);
  const failures: string[] = [];
  const towedRuns: [string, JsonObject][] = [['played from 0 s', played!], ['seeked to 20 s', late!], ['seeked to 3 s', early!]];
  for (const [how, reply] of towedRuns) {
    if (refused(reply)) failures.push(`the wake behind boat, which the logic item tow moves, is refused instead of read from tow's bake (${how}): ${show(reply)}`);
  }
  for (const reply of [keyedLate!, keyedEarly!]) {
    if (refused(reply)) failures.push(`the boat hold channels move through tow's steps isn't drawn: ${show(reply)}`);
  }
  if (failures.length) return failures;
  const playedHashes = pixelHashes(played!);
  const checks: [number, JsonObject, JsonObject][] = [[AT_20_S, late!, keyedLate!], [AT_3_S, early!, keyedEarly!]];
  for (const [frame, sought, keyedAt] of checks) {
    const s = seconds(frame);
    const playedHash = playedHashes.get(frame);
    const soughtHash = pixelHashes(sought).get(frame);
    const keyedHash = pixelHashes(keyedAt).get(frame);
    if (!playedHash || !soughtHash || !keyedHash) {
      failures.push(`the lake at ${s} s has no pixel hash (played ${String(playedHash)}, seeked ${String(soughtHash)}, keyed ${String(keyedHash)})`);
      continue;
    }
    if (soughtHash !== playedHash) failures.push(`the wake behind boat at ${s} s: the frame seeked to ${s} s (${soughtHash.slice(0, 12)}) differs from the one played to ${s} s (${playedHash.slice(0, 12)}), so it isn't read from tow's bake`);
    const reach = s < WAKE_SPAN ? `its samples before step 0 don't hold tow's oldest kept step` : `it isn't read from tow's bake at its sample times`;
    if (keyedHash !== soughtHash) failures.push(`the wake behind boat seeked to ${s} s (${soughtHash.slice(0, 12)}) differs from the one behind a boat hold channels move through tow's steps (${keyedHash.slice(0, 12)}): ${reach}`);
  }
  return failures;
}

function draggedWakeFailures(): string[] {
  const gpu = bins.bin('deep-gpu');
  const [waked, unwaked] = run(gpu, dir(), [boatView(dir(), 'steered', boatDoc('drag'), 0, 1), boatView(dir(), 'steered-calm', boatDoc('drag', false), 0, 1)]);
  const failures: string[] = [];
  if (!refused(waked!)) failures.push(`the wake behind boat, which the control steer drags live, is drawn, not refused at check: ${show(waked)}`);
  else if (!namesItem(waked!, 'boat')) failures.push(`the refusal of the wake behind the dragged boat doesn't name the item boat: ${show(waked)}`);
  if (refused(unwaked!)) failures.push(`the dragged boat with no wake is refused too, so the refusal isn't the wake's: ${show(unwaked)}`);
  return failures;
}

describe(`${CRITERION} a wake behind an item a logic array moves, and one behind an item a live drag moves`, () => {
  it(`${CRITERION} a wake behind a boat a logic array moves is read from the logic item's bake, not refused: seeked and played it gives one pixel hash at 20 s and at 3 s, the one a boat hold channels move through the same steps gives`, () => {
    requireGpu();
    expect(towedWakeFailures(), 'the wake behind the logic-moved boat').toEqual([]);
  }, TIMEOUT);

  it(`${CRITERION} a wake behind a boat a live drag moves is refused at check naming boat, and the same dragged boat with no wake is drawn`, () => {
    requireGpu();
    expect(draggedWakeFailures(), 'the wake behind the dragged boat').toEqual([]);
  }, TIMEOUT);
});
