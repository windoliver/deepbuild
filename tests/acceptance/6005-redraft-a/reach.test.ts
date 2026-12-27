import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild, type JsonObject } from '../190/helpers.ts';
import { offsets, piece } from '../1805/helpers.ts';
import { CHECKS, ITEM, fieldOf, judge, lifePiece, type Rule } from '../6005/helpers.ts';
import { LEDGE, levelAssets, ledgeLevel, type Level } from '../6005/levels.ts';
import { quietProgram, quietWrites } from '../6005/programs.ts';

prebuild(() => { logicBin(); });

const STEPS = 1;
const UNITS = [0, 1, 2];
const thirstFails = UNITS.map((unit) => ({ unit, need: LEDGE.thirst, offer: LEDGE.water }));

function pieceLinkingNothing(level: Level): JsonObject {
  const writes = quietWrites();
  return piece({ [ITEM]: { program: quietProgram(offsets(writes)), writes, links: [], assets: levelAssets(level), stepRate: 60, extra: { life: { table: 0, graph: 1, units: 2 } } } }, {}, 6005);
}

function reachOf(p: JsonObject): Rule {
  return judge(p, STEPS, { [CHECKS.reach]: {} })[CHECKS.reach]!;
}

const named = (r: Rule): { unit: number; need: number; offer: number }[] =>
  r.fails.map((f) => ({ unit: fieldOf(f, 'unit'), need: fieldOf(f, 'need'), offer: fieldOf(f, 'offer') })).sort((a, b) => a.unit - b.unit || a.need - b.need);

describe(`#6005.04a28704 life.reach fails a level whose only water offer sits on a ledge no walk link reaches, for each unit, and passes once a ramp joins it, without linking the library`, () => {
  it(`#6005.04a28704 a piece linking life.ref on the ledge level fails life.reach naming units 0, 1 and 2 with thirst and the water offer, and passes with the ramp`, () => {
    const ledge = reachOf(lifePiece({ level: ledgeLevel(false), rate: 60, use: 'ref' }));
    expect(ledge.verdict, 'the ledge level fails life.reach').toBe('FAIL');
    expect(named(ledge), 'one fail a unit, each naming thirst and the water offer on the ledge').toEqual(thirstFails);
    const ramp = reachOf(lifePiece({ level: ledgeLevel(true), rate: 60, use: 'ref' }));
    expect(ramp.verdict, 'with the ramp every home reaches the water').toBe('PASS');
    expect(ramp.fails, 'the ramp level names no fail').toEqual([]);
  }, TIMEOUT);

  it(`#6005.04a28704 an item that imports and links no library gets the same life.reach verdicts on the ledge and ramp levels`, () => {
    const ledge = reachOf(pieceLinkingNothing(ledgeLevel(false)));
    expect(ledge.verdict, 'the ledge level fails life.reach with no library linked').toBe('FAIL');
    expect(named(ledge), 'the same unit, need and offer as with life.ref linked').toEqual(thirstFails);
    const ramp = reachOf(pieceLinkingNothing(ledgeLevel(true)));
    expect(ramp.verdict, 'with the ramp it passes with no library linked').toBe('PASS');
    expect(ramp.fails, 'the ramp level names no fail').toEqual([]);
  }, TIMEOUT);
});
