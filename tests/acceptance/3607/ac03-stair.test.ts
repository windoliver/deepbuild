import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild } from '../190/helpers.ts';
import { none, presented, show, useTemp } from '../535/helpers.ts';
import {
  AC, STAIR, STAIR_PARAMS, STAIR_STATES, arrowOf, derivedId, diagramOf, docId, documentOf, drawn, evalAt, index, junctions, onOf, opacityPath, showOf, showRun, solved,
  valuesAt, wiringProblems,
} from './helpers.ts';

prebuild(() => { logicBin(); });
const temp = useTemp();
const WIRES = 5;
const ARMS = ['top', 'bottom'] as const;

describe(`${AC[3]} the stair light's diagram`, () => {
  it(`${AC[3]} two changeovers and two straps: each changeover draws its arm the way its on reads, and the arrows follow the strap in use in each of the four states`, () => {
    const s = solved(STAIR);
    const at = ARMS.map((id) => index(STAIR.circuit, id));
    expect(STAIR_STATES.map(({ k }) => at.map((i) => onOf(s, k)[i])), 'the solve puts each changeover at a (1) or b (2) as its input reads').toEqual(STAIR_STATES.map(({ x }) => x.map((v) => v + 1)));
    const evidence = temp();
    const doc = docId(20);
    const arms = at.flatMap((i) => [derivedId('at_a', i), derivedId('at_b', i)]);
    const paths = [...arms, ...Array.from({ length: WIRES }, (_, w) => derivedId('arrow', w))].map(opacityPath);
    const [shown, ...frames] = showRun(evidence, [doc], [showOf(doc, documentOf(STAIR, evidence, STAIR_PARAMS)), ...STAIR_STATES.map(({ k }) => evalAt(doc, STAIR, k, paths))], 'the stair light through its four states');
    presented(shown!, 'the stair light');
    const d = diagramOf(shown!, 'the stair light');
    expect([d.symbols.length, d.wires.length, junctions(d).length], 'four symbols, five wires, no junction').toEqual([4, WIRES, 0]);
    none(wiringProblems(STAIR, d, 'the stair light'), 'one symbol a part, each wire joining the two terminals of one circuit node');
    const strap = (port: 'a' | 'b'): string => {
      const w = d.wires.find((x) => [x.a, x.b].sort().join() === 'bottom,top' && x.aPort === port && x.bPort === port);
      expect(w, `a strap wire joins top's ${port} to bottom's ${port}: ${show(d.wires as never)}`).toBeDefined();
      return w!.id;
    };
    const straps = { a: strap('a'), b: strap('b') };
    const wrong: string[] = [];
    STAIR_STATES.forEach(({ k, x }, j) => {
      const values = valuesAt(frames[j]!, `the stair light at step ${k}`);
      const way = at.map((i) => `${drawn(values, derivedId('at_a', i), `step ${k}`) ? 'a' : ''}${drawn(values, derivedId('at_b', i), `step ${k}`) ? 'b' : ''}`);
      const wantWay = x.map((v) => (v ? 'b' : 'a'));
      if (JSON.stringify(way) !== JSON.stringify(wantWay)) wrong.push(`state ${x.join('')} (step ${k}): the arms draw ${show(way)}, not ${show(wantWay)}`);
      const arrows = d.wires.filter((w) => drawn(values, arrowOf(w), `step ${k}`)).map((w) => w.id).sort();
      const inUse = x[0] === x[1] ? straps[x[0] ? 'b' : 'a'] : null;
      const want = inUse === null ? [] : d.wires.map((w) => w.id).filter((id) => id === inUse || (id !== straps.a && id !== straps.b)).sort();
      if (JSON.stringify(arrows) !== JSON.stringify(want)) wrong.push(`state ${x.join('')} (step ${k}): arrows on ${show(arrows)}, not ${show(want)}`);
    });
    none(wrong, 'the stair light in states 00, 01, 11 and 10');
  }, TIMEOUT);
});
