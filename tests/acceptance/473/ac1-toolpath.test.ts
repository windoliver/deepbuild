import { describe, expect, it } from 'vitest';
import {
  AC, ARC, INCH_RAPID, QUARTER_ARC, QUARTER_ARC_AFTER_G18, SECOND_SQUARE_FIRST_SIDE, TOOL_PLANT_ENV, TWO_SQUARES, type ToolPlanted,
  arcFailures, failsNaming, none, runGcodeTool, toolpathFailures, toolpathOf,
} from './helpers.ts';

const ID = AC[1];
const twoSquareFailures = (planted?: ToolPlanted): string[] => toolpathFailures(toolpathOf(runGcodeTool(TWO_SQUARES, planted), 'the two-square G-code'), TWO_SQUARES);

describe(`${ID} G-code imports as a toolpath table`, () => {
  it(`${ID} the two-square millimetre G-code imports to 8 extrude rows, two 0.02 m squares at 0.0002 m and 0.0004 m along +Y, and a last 0.0127 m rapid along x, and the readers that ignore G92 and G20 fail naming their lines`, () => {
    none(twoSquareFailures(), 'the two-square G-code');
    failsNaming(twoSquareFailures('gcode_ignores_g92'), [`line ${SECOND_SQUARE_FIRST_SIDE}`, '7 extrude rows'], `${TOOL_PLANT_ENV}=gcode_ignores_g92`);
    failsNaming(twoSquareFailures('gcode_ignores_g20'), [`line ${INCH_RAPID}`, '0.0005'], `${TOOL_PLANT_ENV}=gcode_ignores_g20`);
  }, 600_000);

  it(`${ID} a quarter arc G2 of radius 10 mm flattens to 90 chords whose ends lie on its circle within 1e-9 m, and the same arc after G18 is refused naming its line`, () => {
    none(arcFailures(toolpathOf(runGcodeTool(QUARTER_ARC), 'the quarter arc')), 'the quarter arc');
    const refused = runGcodeTool(QUARTER_ARC_AFTER_G18).refused;
    expect(refused, 'the quarter arc after G18 is refused').toBeDefined();
    expect(refused, 'the refusal names the arc\'s line').toMatch(new RegExp(`\\bline ${ARC.lineAfterG18}\\b`));
  }, 600_000);
});
