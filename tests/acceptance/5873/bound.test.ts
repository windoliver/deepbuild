import { describe, expect, it } from 'vitest';
import {
  MOVES, OTHER_SESSION, PLATFORMER, Script, TIMEOUT, TURNS, inputRead, platformerDocument, runShow, scenario, trackOf, turnGameDocument, useDeepShow, useScratch,
} from './helpers.ts';

const bin = useDeepShow();
const scratch = useScratch();
const READS = 1_000;
const TOKENS = 2_000;

function jumped(): Script {
  const s = new Script(PLATFORMER, platformerDocument());
  s.key('Space', ' ', 30);
  return s;
}

describe('#5873 AC5: the input read is deep_query\'s like any other', () => {
  it('AC5 the read is bound to the calling session, paged by cap and cursor, and one entry\'s answer is under 2,000 tokens', () => {
    const evidence = scratch();
    const s = jumped();
    const at = s.track();
    const track = trackOf(runShow(bin(), scenario(evidence, PLATFORMER, s.calls), 'the ledge jumped once')[at]!, 'the ledge\'s track');
    const entry = track.entries.find((e) => e.control === MOVES)!;
    const again = jumped();
    again.track();
    const whole = again.read(track.hash, entry);
    const first = again.read(track.hash, entry, { cap: 1 });
    const other = again.read(track.hash, entry, {}, OTHER_SESSION);
    const replies = runShow(bin(), scenario(evidence, PLATFORMER, again.calls), 'the jump read three ways');
    const all = inputRead(replies[whole]!, 'the whole read');
    expect(JSON.stringify(replies[whole]).length / 4, 'one entry\'s answer is under 2,000 tokens at four bytes a token').toBeLessThan(TOKENS);
    const page = inputRead(replies[first]!, 'the first page');
    expect(all.changed.length, 'the jump changes more than one path, so a cap of 1 must page').toBeGreaterThan(1);
    expect(page.changed.length, 'a cap of 1 keeps one changed path').toBe(1);
    expect(replies[first]!['cursor'], 'the cut page carries a cursor').toBeDefined();
    const next = jumped();
    next.track();
    const second = next.read(track.hash, entry, { cap: 1, cursor: replies[first]!['cursor']! });
    const paged = inputRead(runShow(bin(), scenario(evidence, PLATFORMER, next.calls), 'the second page')[second]!, 'the second page');
    expect(paged.changed[0], 'the cursor gives the next changed path').toEqual(all.changed[1]);
    expect(replies[other]!['stamped'], `another session's read of a document it was never shown answers nothing: ${JSON.stringify(replies[other]).slice(0, 600)}`).toBeUndefined();
  }, TIMEOUT);

  it('AC5 the track\'s hash, every full-state hash and the bake are unchanged after 1,000 reads', () => {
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
    expect(JSON.stringify(replies[bakedAfter]), 'every full-state hash and the bake are unchanged').toBe(JSON.stringify(replies[bakedBefore]));
  }, TIMEOUT);
});
