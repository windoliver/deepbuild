import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { logicBin } from '../190/helpers.ts';
import { TIMEOUT, binOf, names, prebuild, presented, runShow, scenario, show, showCall, useTemp } from '../535/helpers.ts';
import {
  CRITERION, DOC, SIZE, UNDRAWN_LINE, checkRefusals, distancesInFrame, errorsAtRivals, frameCall, logicIssues, loneCar, pngSizes, stillCall,
} from './helpers.ts';

prebuild(['full']);
const temp = useTemp();

describe(`${CRITERION} a race on the canvas`, () => {
  it(`${CRITERION} a lone car on its line shows and exports a still with no issue from logic.step, its along in that frame the distance it has driven; the same document racing on a line it doesn't hold is refused, naming that line`, () => {
    logicBin();
    const evidence = temp();
    const out = join(temp(), 'still');
    const [raced, stray] = [DOC(1), DOC(2)];
    const lone = loneCar(evidence);
    const astray = loneCar(evidence, UNDRAWN_LINE);
    const [shown, frame, still, refused] = runShow(binOf(), scenario(evidence, [raced, stray], [
      showCall(raced, lone.document), frameCall(raced), stillCall(raced, out), showCall(stray, astray.document),
    ]), 'a lone car on its line, and one on no line');

    presented(shown!, 'the lone car');
    expect([shown!, frame!, still!].flatMap(logicIssues), 'no reply holds an issue from logic.step').toEqual([]);
    expect(still!['outcome'], `the still is exported: ${show(still)}`).toBe('exported');
    expect(pngSizes(out), 'the still is one PNG of the document\'s size').toEqual([SIZE]);

    const { along, driven } = distancesInFrame(frame!);
    expect(along, 'rivals.along[0] in the still\'s frame').toBeGreaterThan(0);
    expect(driven, 'the car has driven off its start').toBeGreaterThan(1);
    expect(Math.abs(along - driven), `along (${along} m) is the car's own distance up the straight (${driven} m), within 1 m`).toBeLessThan(1);

    expect(refused!['outcome'], `the race on ${UNDRAWN_LINE} is refused: ${show(refused)}`).toBe('refused');
    expect(errorsAtRivals(refused!).length, `an error names rivals: ${show(refused)}`).toBeGreaterThan(0);
    const reasons = checkRefusals(astray.piece);
    expect(reasons.some((r) => names(r, UNDRAWN_LINE)), `the logic module says which line: ${show(reasons)}`).toBe(true);
  }, TIMEOUT);
});
