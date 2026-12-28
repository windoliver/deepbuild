import { describe, expect, it } from 'vitest';
import { BOARD, IDLE, MOVES, Script, TIMEOUT, TURNS, inputRead, presented, reasonFields, reasonName, runShow, scenario, trackOf, turnGameDocument, useDeepShow, useScratch } from './helpers.ts';

const bin = useDeepShow();
const scratch = useScratch();

function playedTurns(evidence: string): Script {
  const s = new Script(TURNS, turnGameDocument(evidence));
  s.key('Digit1', '1', 20);
  s.press(IDLE, 40);
  return s;
}

describe('#5873.80d5398c: an entry the logic reads without effect reads read_no_change, one nothing takes reads not_read', () => {
  it('#5873.80d5398c an illegal move the board reads without changing any array reads read_no_change naming the item, and a press nothing takes reads not_read', () => {
    const evidence = scratch();
    const first = playedTurns(evidence);
    const at = first.track();
    const replies = runShow(bin(), scenario(evidence, TURNS, first.calls), 'the refusing board played');
    presented(replies[0]!, 'the refusing board');
    const track = trackOf(replies[at]!, 'the board\'s track');
    const move = track.entries.find((e) => e.control === MOVES);
    const idle = track.entries.find((e) => e.control === IDLE);
    expect([move !== undefined, idle !== undefined], `the move and the idle press each made an entry: ${JSON.stringify(track.entries)}`).toEqual([true, true]);
    const second = playedTurns(evidence);
    second.track();
    const [m, i] = [second.read(track.hash, move!), second.read(track.hash, idle!)];
    const again = runShow(bin(), scenario(evidence, TURNS, second.calls), 'the board\'s entries read');
    const moved = inputRead(again[m]!, 'the illegal move');
    expect({ dropped: moved.dropped, why: reasonName(moved.why), item: reasonFields(moved.why)['item'], read_by: moved.read_by, changed: moved.changed }, `the illegal move's read: ${JSON.stringify(moved.raw).slice(0, 1500)}`)
      .toEqual({ dropped: 'logic', why: 'read_no_change', item: BOARD, read_by: [BOARD], changed: [] });
    const idled = inputRead(again[i]!, 'the idle press');
    expect({ why: reasonName(idled.why), read_by: idled.read_by, inputs: idled.inputs }, `the idle press's read: ${JSON.stringify(idled.raw).slice(0, 1500)}`)
      .toEqual({ why: 'not_read', read_by: [], inputs: [] });
  }, TIMEOUT);
});
