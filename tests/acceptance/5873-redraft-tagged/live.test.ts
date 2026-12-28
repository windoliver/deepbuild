import { describe, expect, it } from 'vitest';
import { MOVES, PLANTED_ROUTER_LOGS_EVERY_KEY, PLATFORMER, Script, TIMEOUT, platformerDocument, presented, runShow, scenario, trackOf, useDeepShow, useScratch, type Entry } from './helpers.ts';

const bin = useDeepShow();
const scratch = useScratch();

function unmappedRowFailures(entries: Entry[]): string[] {
  return entries.flatMap((e, row) => (e.control === MOVES && JSON.stringify(e.value) !== JSON.stringify({ action: 0, repeat: 0 }) ? [`row ${row} at step ${e.step} holds ${JSON.stringify(e.value)} for a key the piece doesn't map`] : []));
}

function playedWithStrayKeys(planted?: string): Entry[] {
  const s = new Script(PLATFORMER, platformerDocument());
  s.key('KeyX', 'x', 20);
  s.key('Space', ' ', 30);
  s.key('KeyI', 'i', 40);
  const at = s.track();
  const replies = runShow(bin(), scenario(scratch(), PLATFORMER, s.calls), 'live play with stray keys', planted);
  presented(replies[0]!, 'the ledge');
  return trackOf(replies[at]!, 'the live track').entries;
}

describe('#5873.8d2d83b1: live play records nothing for a key the piece didn\'t map', () => {
  it('#5873.8d2d83b1 after live play the track holds the mapped press and no row for KeyX or for a key only another context maps', () => {
    const entries = playedWithStrayKeys();
    expect(entries.filter((e) => e.control === MOVES).length, `the Space press made one entry: ${JSON.stringify(entries)}`).toBe(1);
    expect(unmappedRowFailures(entries), 'no row for an unmapped key').toEqual([]);
  }, TIMEOUT);

  it('#5873.8d2d83b1 planted twin: a router that logs every key fails, naming the row', () => {
    const failures = unmappedRowFailures(playedWithStrayKeys(PLANTED_ROUTER_LOGS_EVERY_KEY));
    expect(failures.length, 'the planted router is caught').toBeGreaterThan(0);
    expect(failures[0], 'the failure names the row').toMatch(/^row \d+ at step/);
  }, TIMEOUT);
});
