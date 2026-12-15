import { describe, expect, it } from 'vitest';
import { TIMEOUT, onHost } from '../190/helpers.ts';
import { nums, playbackCall, played, refPiece } from '../3604/helpers.ts';
import { BOARD, BOARD_DRAWS, LAMP, LAMP_DRAWS, index, type Fix } from './circuits.ts';
import {
  AC, DIAGRAM, DOC, LOGIC, WIRING, arrowOf, brokenOut, closedOf, controlOf, currentOf, derivedOf, diagramDoc, onOf, openOf, rebound, wireBetween, withPort,
} from './helpers.ts';
import { ARROW, STATE, WIRE, foundOf, openWorld, present, runDrawn, told, type Result, type World } from './world.ts';

const DOCS = [1, 2, 3, 4, 5].map(DOC);
const world = (): Promise<World> => openWorld([LAMP, BOARD], DOCS);
const docOf = (w: World, id: string, f: Fix, draws: Record<string, string>) => diagramDoc(id, f, w.programs.get(f)!, w.L.ref, { draws });
const checked = (w: World, at: string, f: Fix): Promise<Result> => runDrawn(w, { doc: at, diagram: DIAGRAM, track: f.track, steps: f.steps });
const startsWithCode = (r: Result, code: string): boolean => r.failures.some((f) => f.message.startsWith(code));

function firstOff(w: World, f: Fix, parts: string[]): Record<string, number | undefined> {
  const steps = Array.from({ length: f.steps }, (_, k) => k);
  const [play] = onHost([playbackCall(refPiece(w.L, [f]), f, steps)]);
  const logic = played(play!, LOGIC);
  return Object.fromEntries(parts.map((p) => [p, steps.find((k) => nums(logic.get(k), 'on')[index(f.circuit, p)] === 0)]));
}

describe(`${AC[4]} circuit.drawn fails each planted diagram, naming what was planted`, () => {
  it(`${AC[4]} a derived wire patched to end on the far port of the switch fails circuit.drawn.wire, naming the wire and the nodes live and lamp_in`, async () => {
    const w = await world();
    const clean = await present(w, DOCS[0]!, docOf(w, DOCS[0]!, LAMP, LAMP_DRAWS), 'the lamp\'s diagram');
    const derived = derivedOf(clean.reply, 'the lamp\'s diagram');
    const fed = wireBetween(derived, 'mains', 'sw');
    const end = fed.a === 'sw' ? 'a_port' : 'b_port';
    expect(fed[end], `the wire from the source's live terminal ends on the switch's own terminal on live, from: ${JSON.stringify(fed)}`).toBe('from');

    const patched = brokenOut(docOf(w, DOCS[1]!, LAMP, LAMP_DRAWS), derived, { [WIRING]: withPort(fed.row, end, 'to') });
    const shown = await present(w, DOCS[1]!, patched, `the lamp's diagram with ${WIRING} broken out and wire ${fed.id} moved to the switch's far port`);
    const r = await checked(w, shown.at, LAMP);
    expect(r.outcome, `circuit.drawn fails the patched wire: ${told(r)}`).toBe('failed');
    const named = foundOf(r, WIRE).filter((f) => f['wire'] === fed.id);
    expect(named.map((f) => (Array.isArray(f['nodes']) ? f['nodes'].map(String).sort() : f['nodes'])),`${WIRE} names the wire ${fed.id} and the nodes its ends lie on, live and lamp_in: ${told(r)}`).toContainEqual(['lamp_in', 'live']);
    expect(startsWithCode(r, WIRE), `the finding is a failure whose message starts with ${WIRE}: ${told(r)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[4]} a breaker's symbol rebound to its reset control fails circuit.drawn.state naming cb_heater and the step it trips, and an arrow kept on the open sockets rung fails circuit.drawn.arrow naming the wire and the step the second breaker opens`, async () => {
    const w = await world();
    const off = firstOff(w, BOARD, ['cb_heater', 'cb_sockets']);
    const [tripped, opened] = [off['cb_heater'], off['cb_sockets']];
    expect([tripped, opened].map((k) => typeof k), `the circuit over the board's track opens cb_sockets and trips cb_heater within ${BOARD.steps} steps: ${JSON.stringify(off)}`).toEqual(['number', 'number']);

    const clean = await present(w, DOCS[2]!, docOf(w, DOCS[2]!, BOARD, BOARD_DRAWS), 'the board\'s diagram');
    const derived = derivedOf(clean.reply, 'the board\'s diagram');

    const heater = index(BOARD.circuit, 'cb_heater');
    const toReset = rebound(onOf(heater), controlOf('reset'));
    const rebind = brokenOut(docOf(w, DOCS[3]!, BOARD, BOARD_DRAWS), derived, { [openOf(heater)]: toReset, [closedOf(heater)]: toReset });
    const stated = await checked(w, (await present(w, DOCS[3]!, rebind, 'the board\'s diagram with cb_heater\'s states rebound to the reset control')).at, BOARD);
    expect(stated.outcome, `circuit.drawn fails the rebound breaker: ${told(stated)}`).toBe('failed');
    expect(foundOf(stated, STATE).find((f) => f['part'] === 'cb_heater' && f['step'] === tripped), `${STATE} names cb_heater and step ${tripped}, where its on turns 0 and its symbol still draws closed: ${told(stated)}`)
      .toMatchObject({ code: STATE, part: 'cb_heater', step: tripped, on: 0, drawn: expect.anything() });
    expect(startsWithCode(stated, STATE), `the finding is a failure whose message starts with ${STATE}: ${told(stated)}`).toBe(true);

    const rung = wireBetween(derived, 'cb_sockets', 'sockets');
    const kept = rebound(currentOf(index(BOARD.circuit, rung.b)), currentOf(index(BOARD.circuit, 'mains')));
    const keep = brokenOut(docOf(w, DOCS[4]!, BOARD, BOARD_DRAWS), derived, { [arrowOf(rung.row)]: kept });
    const arrowed = await checked(w, (await present(w, DOCS[4]!, keep, `the board's diagram with wire ${rung.id}'s arrow reading the source's current`)).at, BOARD);
    expect(arrowed.outcome, `circuit.drawn fails the kept arrow: ${told(arrowed)}`).toBe('failed');
    expect(foundOf(arrowed, ARROW).map((f) => [f['wire'], f['step']]), `${ARROW} names the wire ${rung.id} and step ${opened}, where cb_sockets opens: ${told(arrowed)}`).toContainEqual([rung.id, opened]);
    expect(startsWithCode(arrowed, ARROW), `the finding is a failure whose message starts with ${ARROW}: ${told(arrowed)}`).toBe(true);
  }, TIMEOUT);
});
