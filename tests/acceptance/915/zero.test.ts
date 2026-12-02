import { describe, expect, it } from 'vitest';
import {
  AC, FULL, KIND_RULES_CHECK, LIGHT_EDGE, NEAR, SCALE, TIMEOUT, brief, claimId, claimOf, dataHashOf, docId, drawingOf, entriesOf, errorsOf, evalCall, flowRun,
  graphItemOf, isObject, lampFilm, namesEdge, pathOf, presented, reqId, rowOf, show, span, useBuilds, useFolders, valuesOf, verdict, type JsonValue,
} from './helpers.ts';

const bin = useBuilds([FULL]);
const folder = useFolders();
const [ZERO, NEGATIVE, CLEAN] = [docId(5), docId(50), docId(51)];

function nonFinite(v: JsonValue | undefined, at: string): string[] {
  if (typeof v === 'string') return /\b(nan|-?inf(inity)?)\b/i.test(v) ? [`${at} reads ${v.slice(0, 200)}`] : [];
  if (Array.isArray(v)) {
    const holes = v.some((x) => typeof x === 'number') && v.some((x) => x === null) ? [`${at} holds null among its numbers, a number that wasn't finite: ${brief(v, 200)}`] : [];
    return [...holes, ...v.flatMap((x, k) => nonFinite(x, `${at}/${k}`))];
  }
  return isObject(v) ? Object.entries(v).flatMap(([k, x]) => nonFinite(x, `${at}/${k}`)) : [];
}

describe(`${AC[5]} a value of 0 and a negative value`, () => {
  it(`${AC[5]} a value of 0 draws no band and no NaN anywhere in the evaluated data`, () => {
    const graph = graphItemOf(bin(FULL), folder());
    const paths = [pathOf(graph), `items/${graph}/params`, `items/${graph}/at`];
    const [shown, frame] = flowRun(bin(FULL), folder(), [ZERO], {}, [show(ZERO, lampFilm('No light at all', { lamp: 54, light: 0, thermal: 54 })), evalCall(ZERO, 0, paths, { hash: true })]);
    presented(shown!, 'the lamp whose light is 0 W');
    expect(errorsOf(entriesOf(shown!)).map((e) => brief(e, 600)), 'a value of 0 raises no error').toEqual([]);
    const values = valuesOf(frame!, 'the lamp whose light is 0 W at 0 s');
    const drawing = drawingOf(values[pathOf(graph)], 'the lamp whose light is 0 W');
    const ends = drawing.bands.map((b) => [span(b.from), span(b.to)]);
    expect(ends.length === 2 && ends.flat().every((w) => Math.abs(w - 54 * SCALE) <= NEAR), `two bands are drawn, the lamp's inflow and the thermal band, each 54 W × ${SCALE} = 108 px, and no band for the light's 0 W; drawn: ${brief(ends)} in ${drawing.d.slice(0, 800)}`).toBe(true);
    expect(paths.flatMap((p) => nonFinite(values[p], p)), 'no NaN anywhere in the evaluated data').toEqual([]);
    dataHashOf(frame!, 'the lamp whose light is 0 W at 0 s');
  }, TIMEOUT);

  it(`${AC[5]} a negative value is INVALID, naming the edge`, () => {
    const claims = { [claimId(1)]: claimOf(NEGATIVE, reqId(1), KIND_RULES_CHECK), [claimId(2)]: claimOf(CLEAN, reqId(2), KIND_RULES_CHECK) };
    const [negative, clean, v1, v2] = flowRun(bin(FULL), folder(), [NEGATIVE, CLEAN], claims, [
      show(NEGATIVE, lampFilm('A light that flows back', { lamp: 60, light: -6, thermal: 66 })), show(CLEAN, lampFilm('The lamp')), verdict(claimId(1)), verdict(claimId(2)),
    ]);
    presented(clean!, 'the control: the lamp graph');
    expect(rowOf(v2!, reqId(2), 'the lamp graph').result, 'the control: the lamp graph\'s kind rules PASS').toBe('PASS');
    const row = rowOf(v1!, reqId(1), 'the graph with a value of -6 W');
    expect(row.result, `a negative value is INVALID: ${brief(row.raw, 2500)}`).toBe('INVALID');
    const naming = errorsOf(entriesOf(negative!, row)).filter((e) => namesEdge(e, LIGHT_EDGE, 0));
    expect(naming.length, `an error names the edge ${LIGHT_EDGE}: ${brief(entriesOf(negative!, row), 2500)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
