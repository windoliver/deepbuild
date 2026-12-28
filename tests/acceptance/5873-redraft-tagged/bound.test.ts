import { describe, expect, it } from 'vitest';
import {
  MOVES, OTHER_SESSION, PLATFORMER, Script, TIMEOUT, inputRead, platformerDocument, runShow, scenario, trackOf, useDeepShow, useScratch,
} from './helpers.ts';

const bin = useDeepShow();
const scratch = useScratch();
const TOKENS = 2_000;

function jumped(): Script {
  const s = new Script(PLATFORMER, platformerDocument());
  s.key('Space', ' ', 30);
  return s;
}

describe('#5873.f38e1097: the input read is deep_query\'s like any other', () => {
  it('#5873.f38e1097 the read is bound to the calling session, paged by cap and cursor, and one entry\'s answer is under 2,000 tokens', () => {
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
});
