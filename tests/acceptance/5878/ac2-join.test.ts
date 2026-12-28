import { describe, expect, it } from 'vitest';
import { DOC, FLAT_SIZE, SEAT, STEP, WAVE_AT, flatPiece, type Couch } from './fixtures.ts';
import { Script, ac, firstStep, level, logicOf, prebuild, presented, runShow, seatOf, useTemp, type LogicRun } from './helpers.ts';
import { goEntries, padPress, playerOf, seatEntries } from './surface.ts';

prebuild('deep-show');
const temp = useTemp();
const STEPS = 120;
const { empty, seated } = SEAT;

function session(o: Couch, presses: (s: Script) => void, what: string): LogicRun {
  const id = DOC(2);
  const piece = flatPiece(id, o);
  const s = new Script(id);
  const shown = s.present(piece.doc);
  presses(s);
  const logic = s.logic(STEPS);
  const replies = runShow(temp(), s, { size: FLAT_SIZE, programs: [piece.program] }, what);
  presented(replies[shown]!, what);
  return logicOf(replies[logic]!, what);
}
function seatsJoined(run: LogicRun, players: number[]): void {
  const joins = seatEntries(run.track);
  expect(joins.map((e) => [e.player, e.state]), 'the track holds one seat entry a device that joined, in the order they pressed').toEqual(players.map((p) => [p, 'joined']));
  for (const join of joins) {
    expect(firstStep(run, (a) => seatOf(a, join.player) === seated), `local.seats first reads player ${join.player} seated on the step its seat entry is stamped at`).toBe(join.step);
  }
}

describe(`${ac(2)} a device takes the next free seat on its press of join`, () => {
  it(`${ac(2)} a second pad's join press seats player 2 at a stamped step local.seats reads it on, and a third pad past max: 2 gets no seat and writes no entry`, () => {
    const THIRD = 60;
    const run = session({ max: 2 }, (s) => {
      padPress(s, 0, 'start', 20);
      padPress(s, 1, 'start', 40);
      padPress(s, 2, 'start', THIRD);
      padPress(s, 2, 'south', THIRD + 10);
      padPress(s, 1, 'south', THIRD + 30);
    }, 'three pads on a piece for two');
    seatsJoined(run, [1, 2]);
    expect(level(run, 30, 'seats'), 'before the second pad presses join only player 1 is seated').toEqual([seated, empty, empty, empty]);
    expect(level(run, STEPS - 1, 'seats'), 'the third pad gets no seat').toEqual([seated, seated, empty, empty]);
    const late = run.track.filter((e) => Number(e['t']) >= (THIRD - 1) * STEP && Number(e['t']) < (THIRD + 20) * STEP);
    expect(late, 'the third pad\'s join and its press write no entry').toEqual([]);
    expect(goEntries(run.track).map((e) => e.player), 'the second pad still plays as player 2 after it').toEqual([2]);
  });

  it(`${ac(2)} the keyboard and the pointer together are one player: the pointer writes for the seat the keyboard joined and takes none of its own`, () => {
    const run = session({ max: 3 }, (s) => {
      padPress(s, 0, 'start', 20);
      s.key('Enter', 'Enter', 40);
      s.key('KeyD', 'd', 60);
      s.click(WAVE_AT, 80);
    }, 'a pad beside the keyboard and the pointer');
    seatsJoined(run, [1, 2]);
    expect(goEntries(run.track).map((e) => e.player), 'the key writes player 2\'s entry').toEqual([2]);
    const waves = run.track.filter((e) => e['control'] === 'wave');
    expect(waves.length, 'the pointer\'s press writes entries of its control').toBeGreaterThan(0);
    expect([...new Set(waves.map(playerOf))], 'the pointer\'s entries are player 2\'s too').toEqual([2]);
    expect(level(run, STEPS - 1, 'seats'), 'the pointer takes no third seat').toEqual([seated, seated, empty, empty]);
  });
});
