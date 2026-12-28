import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild } from '../190/helpers.ts';
import { none, presented, show, useTemp } from '../535/helpers.ts';
import {
  AC, BOARD, BOARD_PARAMS, PLUG_AT, RUNGS, arrowOf, at, derivedId, diagramOf, docId, documentOf, drawn, evalAt, firstOff, index, junctions, onOf, opacityPath, posOf,
  posPath, showOf, showRun, solved, symbolOf, valuesAt, wiresOf, wiringProblems, type Diagram,
} from './helpers.ts';

prebuild(() => { logicBin(); });
const temp = useTemp();
const LAID = 10;
const NEAR = 1;
const WIRES = 17;

describe(`${AC[2]} the board's diagram`, () => {
  it(`${AC[2]} a source, a main switch, an RCD and four breakers each feeding one load: the RCD stands across both rails ahead of the rungs, and the four rungs follow the order the circuit declares them`, () => {
    const evidence = temp();
    const doc = docId(10);
    const parts = BOARD.circuit.parts.map((p) => p.id);
    const [shown, frame] = showRun(evidence, [doc], [showOf(doc, documentOf(BOARD, evidence, BOARD_PARAMS)), evalAt(doc, BOARD, LAID, parts.map((p) => posPath(symbolOf(BOARD, p))))], 'the board');
    presented(shown!, 'the board');
    const d = diagramOf(shown!, 'the board');
    expect([d.symbols.length, junctions(d).length, d.wires.length], 'eleven symbols, two junctions (the live and neutral busbars), seventeen wires').toEqual([11, 2, WIRES]);
    none(wiringProblems(BOARD, d, 'the board'), 'one symbol a part, each wire joining terminals of one circuit node');
    const values = valuesAt(frame!, `the board at step ${LAID}`);
    const box = (part: string): { x: number; y: number; w: number; h: number } => {
      const [x, y] = posOf(values, symbolOf(BOARD, part), `the board at step ${LAID}`);
      const node = d.nodes.find((n) => n.id === part);
      expect([node?.w, node?.h].every((v) => typeof v === 'number' && v > 0), `${part}'s graph node carries its w and h: ${show(node ?? null)}`).toBe(true);
      return { x, y, w: node!.w!, h: node!.h! };
    };
    const rcd = box('rcd');
    const rungs = RUNGS.map(([cb, load]) => ({ cb: box(cb), load: box(load) }));
    const between = [box('main').y, ...rungs.flatMap((r) => [r.cb.y, r.load.y])];
    const wrong: string[] = [];
    const [top, bottom] = [rcd.y - rcd.h / 2 - NEAR, rcd.y + rcd.h / 2 + NEAR];
    if (between.some((y) => y < top || y > bottom)) wrong.push(`the RCD spans y ${(top + NEAR).toFixed(1)} to ${(bottom - NEAR).toFixed(1)}, not both rails: the main switch and the rungs' parts sit at y ${show(between)}`);
    const rungXs = rungs.flatMap((r) => [r.cb.x, r.load.x]);
    if (!rungXs.every((x) => rcd.x < x)) wrong.push(`the RCD at x ${rcd.x} isn't ahead of the rungs at x ${show(rungXs)}`);
    for (let j = 1; j < rungs.length; j++) {
      if (!(rungs[j - 1]!.cb.x < rungs[j]!.cb.x && rungs[j - 1]!.load.x < rungs[j]!.load.x)) wrong.push(`rung ${RUNGS[j]![0]} isn't after rung ${RUNGS[j - 1]![0]}: ${show(rungs.map((r) => [r.cb.x, r.load.x]))}`);
    }
    none(wrong, `the board laid out by ladder at step ${LAID}`);
  }, TIMEOUT);

  it(`${AC[2]} opening the second breaker draws it open and takes the arrows off its rung alone; the third trips on its own overload and draws open at the step its on turns 0, with no input entry`, () => {
    const s = solved(BOARD);
    const [sockets, heater] = [index(BOARD.circuit, 'cb_sockets'), index(BOARD.circuit, 'cb_heater')];
    const s2 = firstOff(s, BOARD, 'cb_sockets', PLUG_AT);
    const s3 = firstOff(s, BOARD, 'cb_heater', PLUG_AT + 3);
    expect(s2 !== null && s2 <= PLUG_AT + 2, `the socket breaker opens at the plug's 80 A, step ${PLUG_AT} or just after; the solve opens it at ${String(s2)}`).toBe(true);
    expect(s3 !== null && s3 < 90 && onOf(s, s3 - 1)[heater] === 1, `the heater breaker trips on its own thermal overload, near step 52; the solve opens it at ${String(s3)}`).toBe(true);
    expect(BOARD.track.filter((e) => e.t === at(s3!)), 'no input entry at the step the third breaker trips').toEqual([]);
    expect(RUNGS.filter(([cb]) => cb !== 'cb_sockets' && cb !== 'cb_heater').map(([cb]) => onOf(s, 99)[index(BOARD.circuit, cb)]), 'the other breakers hold').toEqual([1, 1]);

    const evidence = temp();
    const doc = docId(11);
    const steps = [s2! - 1, s2!, s2! + 3, s3! - 1, s3!];
    const states = [sockets, heater].flatMap((i) => [derivedId('open', i), derivedId('closed', i)]);
    const paths = [...states, ...Array.from({ length: WIRES }, (_, w) => derivedId('arrow', w))].map(opacityPath);
    const [shown, ...frames] = showRun(evidence, [doc], [showOf(doc, documentOf(BOARD, evidence, BOARD_PARAMS)), ...steps.map((k) => evalAt(doc, BOARD, k, paths))], 'the board through its trips');
    const d: Diagram = diagramOf(shown!, 'the board');
    expect(d.wires.length, 'the board has seventeen wires').toBe(WIRES);
    const rung = (cb: string, load: string): string[] => [...wiresOf(d, cb), ...wiresOf(d, load)].map((w) => w.id);
    const offAt = new Map<number, string[]>([[s2! - 1, []], [s2!, rung('cb_sockets', 'sockets')], [s2! + 3, rung('cb_sockets', 'sockets')], [s3! - 1, rung('cb_sockets', 'sockets')], [s3!, [...rung('cb_sockets', 'sockets'), ...rung('cb_heater', 'heater')]]]);
    const wrong: string[] = [];
    steps.forEach((k, j) => {
      const values = valuesAt(frames[j]!, `the board at step ${k}`);
      const breaker = (i: number): string => `${drawn(values, derivedId('open', i), `step ${k}`) ? 'open' : ''}${drawn(values, derivedId('closed', i), `step ${k}`) ? 'closed' : ''}`;
      const want = { sockets: k >= s2! ? 'open' : 'closed', heater: k >= s3! ? 'open' : 'closed' };
      const got = { sockets: breaker(sockets), heater: breaker(heater) };
      if (JSON.stringify(got) !== JSON.stringify(want)) wrong.push(`step ${k}: the second and third breakers draw ${show(got)}, not ${show(want)}`);
      const off = new Set(offAt.get(k));
      const arrows = d.wires.filter((w) => drawn(values, arrowOf(w), `step ${k}`)).map((w) => w.id);
      const wantArrows = d.wires.map((w) => w.id).filter((id) => !off.has(id));
      if (JSON.stringify(arrows.sort()) !== JSON.stringify(wantArrows.sort())) wrong.push(`step ${k}: arrows on ${show(arrows)}, not on every wire but the open rungs' ${show([...off])}`);
    });
    none(wrong, `the board at steps ${steps.join(', ')}: the second breaker opens at ${s2}, the third trips at ${s3}`);
  }, TIMEOUT);
});
