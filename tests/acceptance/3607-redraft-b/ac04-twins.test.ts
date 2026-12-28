import { CHECK, foundOf, openWorld, presented, runDrawn, told, type Drawn, type World } from './world.ts';
import { describe, expect, it } from 'vitest';
import { TIMEOUT, onHost, show } from '../190/helpers.ts';
import { nums, playbackCall, played, refPiece } from '../3604/helpers.ts';
import { BOARD, BOARD_SHAPE, LAMP, LAMP_SHAPE, index, type Fix } from './circuits.ts';
import { DIAGRAM, DOC, brokenOut, diagramDoc, diagramExpansion, edgeBetween, edgesOf, endsOn, rebound, withPortMoved, type Shape } from './documents.ts';

const AC4 = 'AC4 #3607.b437c845';
const DOCS = { lamp: DOC(1), patchedWire: DOC(2), board: DOC(3), reboundBreaker: DOC(4), keptArrow: DOC(5) };

const docOf = (w: World, id: string, f: Fix, shape: Shape) => diagramDoc({ id, fix: f, program: w.programs.get(f)!, ref: w.L.ref, shape });

function stepsOpening(w: World, f: Fix, parts: string[]): Record<string, number> {
  const steps = Array.from({ length: f.steps }, (_, k) => k);
  const [play] = onHost([playbackCall(refPiece(w.L, [f]), f, steps)]);
  const arrays = played(play!, f.item);
  return Object.fromEntries(parts.map((id) => {
    const k = steps.find((s) => nums(arrays.get(s), 'on')[index(f.circuit, id)] === 0);
    expect(k, `the logic item opens ${id} within the ${f.steps} steps of its track`).toBeDefined();
    return [id, k!];
  }));
}

function failsWith(r: Drawn, code: string, plant: string): void {
  expect(r.outcome, `${plant} fails ${CHECK}: ${told(r)}`).toBe('failed');
  expect(r.failures.some((f) => f.message.startsWith(code)), `${plant}: a failure's message starts with ${code}: ${told(r)}`).toBe(true);
}

describe(`${AC4} circuit.drawn fails each planted diagram, naming what it drew wrong`, () => {
  it(`${AC4} patched_wire: a derived wire patched to end on the switch's far port fails circuit.drawn.wire, naming the wire and the nodes live and lamp_in`, async () => {
    const w = await openWorld(Object.values(DOCS));
    const derived = diagramExpansion((await presented(w, DOCS.lamp, docOf(w, DOCS.lamp, LAMP, LAMP_SHAPE), 'the lamp\'s diagram')).reply, 'the lamp\'s diagram');
    const edges = edgesOf(derived);
    const at = edges.findIndex((e) => endsOn(e, 'sw', 'from') !== null);
    expect(at, `a wire ends on the switch's port from: ${JSON.stringify(edges)}`).toBeGreaterThanOrEqual(0);
    const wire = edges[at]!;
    const patched = withPortMoved(derived[`${DIAGRAM}.wiring`]!, at, endsOn(wire, 'sw', 'from')!, 'to');
    const planted = await presented(w, DOCS.patchedWire, brokenOut(docOf(w, DOCS.patchedWire, LAMP, LAMP_SHAPE), { [`${DIAGRAM}.wiring`]: patched }), 'patched_wire');

    const r = await runDrawn(w, planted.at, LAMP);
    failsWith(r, 'circuit.drawn.wire', 'patched_wire');
    const named = foundOf(r, 'circuit.drawn.wire').filter((f) => f['wire'] === wire.id).map((f) => (Array.isArray(f['nodes']) ? [...f['nodes']].sort() : f['nodes']));
    expect(named, `circuit.drawn.wire names ${wire.id} and the nodes live and lamp_in: ${told(r)}`).toContainEqual(['lamp_in', 'live']);
  }, TIMEOUT);

  it(`${AC4} rebound_breaker and kept_arrow: the board's third breaker rebound to its reset control fails circuit.drawn.state at the step it trips, and an arrow kept on the opened second rung fails circuit.drawn.arrow at the step that breaker opens`, async () => {
    const w = await openWorld(Object.values(DOCS));
    const opens = stepsOpening(w, BOARD, ['cb_sockets', 'cb_heater']);
    console.log(`${AC4} the logic item opens cb_sockets at step ${opens['cb_sockets']} and cb_heater at step ${opens['cb_heater']}`);
    const derived = diagramExpansion((await presented(w, DOCS.board, docOf(w, DOCS.board, BOARD, BOARD_SHAPE), 'the board\'s diagram')).reply, 'the board\'s diagram');

    const heater = index(BOARD.circuit, 'cb_heater');
    const states = [`${DIAGRAM}.open.${heater}`, `${DIAGRAM}.closed.${heater}`];
    for (const id of states) expect(derived[id], `the expansion derives ${id}: ${show(Object.keys(derived))}`).toBeDefined();
    const reboundBreaker = Object.fromEntries(states.map((id) => [id, rebound(derived[id]!, `power.on[${heater}]`, 'controls/reset/value')]));
    const breakerPlant = await presented(w, DOCS.reboundBreaker, brokenOut(docOf(w, DOCS.reboundBreaker, BOARD, BOARD_SHAPE), reboundBreaker), 'rebound_breaker');
    const r1 = await runDrawn(w, breakerPlant.at, BOARD);
    failsWith(r1, 'circuit.drawn.state', 'rebound_breaker');
    const states1 = foundOf(r1, 'circuit.drawn.state').filter((f) => f['part'] === 'cb_heater').map((f) => ({ step: f['step'], on: f['on'] }));
    expect(states1, `circuit.drawn.state names cb_heater at step ${opens['cb_heater']}, where its on turns 0: ${told(r1)}`).toContainEqual({ step: opens['cb_heater'], on: 0 });

    const edges = edgesOf(derived);
    const rung = edgeBetween(edges, ['cb_sockets', 'to'], ['sockets', 'from']);
    const arrow = `${DIAGRAM}.arrow.${rung}`;
    expect(derived[arrow], `the expansion derives ${arrow}: ${show(Object.keys(derived))}`).toBeDefined();
    const kept = rebound(derived[arrow]!, `power.i_rms[${index(BOARD.circuit, edges[rung]!.b)}]`, 'controls/plug/value');
    const arrowPlant = await presented(w, DOCS.keptArrow, brokenOut(docOf(w, DOCS.keptArrow, BOARD, BOARD_SHAPE), { [arrow]: kept }), 'kept_arrow');
    const r2 = await runDrawn(w, arrowPlant.at, BOARD);
    failsWith(r2, 'circuit.drawn.arrow', 'kept_arrow');
    const steps = foundOf(r2, 'circuit.drawn.arrow').filter((f) => f['wire'] === edges[rung]!.id).map((f) => Number(f['step']));
    expect(steps.length ? Math.min(...steps) : null, `circuit.drawn.arrow names ${edges[rung]!.id} first at step ${opens['cb_sockets']}, where the second breaker opens: ${told(r2)}`).toBe(opens['cb_sockets']);
  }, TIMEOUT);
});
