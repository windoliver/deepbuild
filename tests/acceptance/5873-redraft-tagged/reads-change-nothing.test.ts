import { describe, expect, it } from 'vitest';
import { MOVES, Script, TIMEOUT, TURNS, runShow, scenario, trackOf, turnGameDocument, useDeepShow, useScratch, type JsonObject, type JsonValue } from './helpers.ts';

const bin = useDeepShow();
const scratch = useScratch();
const READS = 1_000;

const isTiming = (key: string): boolean => key === 'ns' || key.endsWith('_ns');
const withoutTimings = (reply: JsonValue | undefined): string => JSON.stringify(reply, (key, value: unknown) => (isTiming(key) ? undefined : value));

function fullStateHashes(reply: JsonObject | undefined): string[] {
  const checkpoints = (reply?.['checkpoints'] ?? {}) as { [item: string]: { step?: number; deep_hash?: string }[] };
  return Object.entries(checkpoints).flatMap(([item, list]) => list.map((c) => `${item}@${c.step}:${c.deep_hash}`));
}

describe('#5873.f38e1097: reading inputs changes nothing it reads from', () => {
  it('#5873.f38e1097 the track\'s hash, every full-state hash and the bake are unchanged after 1,000 reads', () => {
    const evidence = scratch();
    const played = (): Script => {
      const s = new Script(TURNS, turnGameDocument(evidence));
      s.key('Digit1', '1', 20);
      return s;
    };
    const s = played();
    const at = s.track();
    const track = trackOf(runShow(bin(), scenario(evidence, TURNS, s.calls), 'the board played')[at]!, 'the board\'s track');
    const entry = track.entries.find((e) => e.control === MOVES)!;
    const again = played();
    const before = again.track();
    const bakedBefore = again.add({ call: 'logic', doc: TURNS, steps: 120 }, 0);
    for (let n = 0; n < READS; n++) again.read(track.hash, entry);
    const after = again.track();
    const bakedAfter = again.add({ call: 'logic', doc: TURNS, steps: 120 }, 0);
    const replies = runShow(bin(), scenario(evidence, TURNS, again.calls), 'a thousand reads');
    expect(replies[bakedBefore]!['code'], `the logic call answers: ${JSON.stringify(replies[bakedBefore]).slice(0, 600)}`).toBeUndefined();
    expect(replies[after]!['hash'], 'the track\'s hash is unchanged').toBe(replies[before]!['hash']);
    const hashes = fullStateHashes(replies[bakedBefore]);
    expect(hashes.length, `the logic call names full-state hashes at its checkpoints: ${JSON.stringify(replies[bakedBefore]).slice(0, 600)}`).toBeGreaterThan(0);
    expect(fullStateHashes(replies[bakedAfter]), 'every full-state hash is unchanged').toEqual(hashes);
    expect(withoutTimings(replies[bakedAfter]), 'the bake, every field but its wall-clock ns readings, is unchanged').toBe(withoutTimings(replies[bakedBefore]));
  }, TIMEOUT);
});
