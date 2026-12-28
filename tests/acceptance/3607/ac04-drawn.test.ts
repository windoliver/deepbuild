import { HUB_DOCS, TIMEOUT, foundOf, openHub, prebuildHub, present, runDrawn, told, type Drawn, type Found } from './hub.ts';
import { describe, expect, it } from 'vitest';
import { none, obj, show, type JsonObject } from '../535/helpers.ts';
import {
  AC, BOARD, BOARD_PARAMS, DIAGRAM, LAMP, LAMP_PARAMS, PLUG_AT, STAIR, STAIR_PARAMS, WIRING, arrowOf, brokenOut, changesOf, derivedId, diagramOf, documentOf, firstOff, holding,
  index, rebound, solved, type Fix,
} from './helpers.ts';

prebuildHub();
const input = (at: string, fix: Fix): JsonObject => ({ doc: at, diagram: DIAGRAM, track: fix.track as unknown as JsonObject[], steps: fix.steps });
const failedNaming = (r: Drawn, code: string, named: (f: Found) => boolean, what: string): string[] => {
  const out: string[] = [];
  if (r.outcome !== 'failed') out.push(`${what}: circuit.drawn reads ${r.outcome}, not failed: ${told(r)}`);
  if (!foundOf(r, code).some(named)) out.push(`${what}: no ${code} names it: ${told(r)}`);
  if (!(r.failures ?? []).some((f) => f.message.startsWith(code))) out.push(`${what}: no failure's message starts with ${code}: ${told(r)}`);
  return out;
};

describe(`${AC[4]} circuit.drawn holds what is drawn to what is solved`, () => {
  it(`${AC[4]} circuit.drawn passes on the lamp, the board and the stair, at every change of the closed set`, async () => {
    const h = await openHub();
    const cases: [string, Fix, JsonObject, string][] = [['the lamp', LAMP, LAMP_PARAMS, HUB_DOCS[0]!], ['the board', BOARD, BOARD_PARAMS, HUB_DOCS[1]!], ['the stair light', STAIR, STAIR_PARAMS, HUB_DOCS[2]!]];
    const wrong: string[] = [];
    for (const [what, fix, params, doc] of cases) {
      const { at } = await present(h, doc, documentOf(fix, h.evidence, params), what);
      const r = await runDrawn(h, input(at, fix));
      const held = (r.circuit?.changes ?? []).map((c) => c.step);
      const want = changesOf(solved(fix), fix);
      console.log(`${AC[4]} ${what}: circuit.drawn ${r.outcome}, held at steps ${held.join(', ')}`);
      if (r.outcome !== 'passed' || (r.circuit?.found ?? []).length) wrong.push(`${what}: ${told(r)}`);
      if (JSON.stringify(held) !== JSON.stringify(want)) wrong.push(`${what}: the check held the drawing at steps ${show(held)}, not at each change of the closed set ${show(want)}`);
      if (!(r.evidence ?? []).length) wrong.push(`${what}: the pass carries no evidence of what it read`);
    }
    none(wrong, 'circuit.drawn on the three clean diagrams');
  }, TIMEOUT);

  it(`${AC[4]} planted twins fail circuit.drawn: a derived wire patched to the switch's far port names the wire and both nodes, a breaker's symbol rebound to its reset control names the part and the step, and an arrow kept on an open rung names the wire and the step`, async () => {
    const h = await openHub();
    const lampDoc = documentOf(LAMP, h.evidence, LAMP_PARAMS);
    const lamp = diagramOf((await present(h, HUB_DOCS[3]!, lampDoc, 'the lamp')).shown, 'the lamp');
    const fed = lamp.wires.find((w) => w.a === 'mains' && w.aPort === 'from' && w.b === 'sw' && w.bPort === 'from');
    expect(fed, `the lamp's wire from the source's first terminal to the switch: ${show(lamp.wires as never)}`).toBeDefined();
    const wiring = JSON.parse(JSON.stringify(lamp.derived[WIRING])) as JsonObject;
    const edges = obj(obj(wiring['params'], 'params')['graph'], 'graph')['edges'] as JsonObject[];
    edges[fed!.row]!['b_port'] = 'to';
    const patched = await present(h, HUB_DOCS[4]!, brokenOut(lampDoc, { [WIRING]: wiring }), 'the lamp with its wire patched');
    const wire = await runDrawn(h, input(patched.at, LAMP));

    const boardDoc = documentOf(BOARD, h.evidence, BOARD_PARAMS);
    const board = diagramOf((await present(h, HUB_DOCS[5]!, boardDoc, 'the board')).shown, 'the board');
    const heater = index(BOARD.circuit, 'cb_heater');
    const states = [derivedId('open', heater), derivedId('closed', heater)];
    for (const id of states) holding(obj(board.derived[id], id), `power.on[${heater}]`, id);
    const resetDoc = brokenOut(boardDoc, Object.fromEntries(states.map((id) => [id, rebound(board.derived[id]!, `power.on[${heater}]`, 'controls/reset/value')])));
    const reset = await runDrawn(h, input((await present(h, HUB_DOCS[6]!, resetDoc, 'the board with a breaker rebound')).at, BOARD));

    const sockets = index(BOARD.circuit, 'sockets');
    const rungWire = board.wires.find((w) => w.a === 'cb_sockets' && w.aPort === 'to' && w.b === 'sockets' && w.bPort === 'from');
    expect(rungWire, `the board's wire from the socket breaker to the sockets: ${show(board.wires as never)}`).toBeDefined();
    const arrow = arrowOf(rungWire!);
    holding(obj(board.derived[arrow], arrow), `power.i_rms[${sockets}]`, arrow);
    const keptDoc = brokenOut(boardDoc, { [arrow]: rebound(board.derived[arrow]!, `power.i_rms[${sockets}]`, `power.i_rms[${index(BOARD.circuit, 'mains')}]`) });
    const kept = await runDrawn(h, input((await present(h, HUB_DOCS[7]!, keptDoc, 'the board with an arrow kept')).at, BOARD));

    const s = solved(BOARD);
    const [opened, tripped] = [firstOff(s, BOARD, 'cb_sockets', PLUG_AT), firstOff(s, BOARD, 'cb_heater', PLUG_AT + 3)];
    const both = (v: unknown): string => (Array.isArray(v) ? [...v].map(String).sort().join() : '');
    console.log(`${AC[4]} the twins: ${told(wire)}\n${told(reset)}\n${told(kept)}`);
    none([
      ...failedNaming(wire, 'circuit.drawn.wire', (f) => f['wire'] === fed!.id && both(f['nodes']) === 'lamp_in,live', `the wire ${fed!.id} patched to end on the switch's far port`),
      ...failedNaming(reset, 'circuit.drawn.state', (f) => f['part'] === 'cb_heater' && f['step'] === tripped, `cb_heater's symbol rebound to reset, after it trips at step ${String(tripped)}`),
      ...failedNaming(kept, 'circuit.drawn.arrow', (f) => f['wire'] === rungWire!.id && f['step'] === opened, `the arrow kept on ${rungWire!.id} after its rung opens at step ${String(opened)}`),
    ], 'each planted twin fails circuit.drawn, naming what it planted');
  }, TIMEOUT);
});
