import { describe, expect, it } from 'vitest';
import { show, type JsonObject, type JsonValue } from '../190/helpers.ts';
import { offsets, piece, type Item } from '../1805/helpers.ts';
import { CHECKS, ITEM, fieldOf, judge, lifePiece, type LifeDecl } from '../6005/helpers.ts';
import { LEDGE, levelAssets, ledgeLevel, type Level } from '../6005/levels.ts';
import { quietProgram, quietWrites } from '../6005/programs.ts';

const CRITERION = '#6005.04a28704';
const UNITS = [0, 1, 2];
const unreachedWater = UNITS.map((unit) => [unit, LEDGE.thirst, LEDGE.water]);

const triples = (fails: JsonObject[]): number[][] =>
  fails.map((f) => [fieldOf(f, 'unit'), fieldOf(f, 'need'), fieldOf(f, 'offer')]).sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]! || a[2]! - b[2]!);

function reachOf(p: JsonObject): { verdict: string; fails: number[][]; raw: JsonObject } {
  const r = judge(p, 1, { [CHECKS.reach]: {} })[CHECKS.reach]!;
  return { verdict: r.verdict, fails: triples(r.fails), raw: r.raw };
}

function unlinkedPiece(level: Level): JsonObject {
  const writes = quietWrites();
  const decl: LifeDecl = { table: 0, graph: 1, units: 2 };
  const item: Item = { program: quietProgram(offsets(writes)), writes, links: [], assets: levelAssets(level), stepRate: 60, extra: { life: decl as unknown as JsonValue } };
  return piece({ [ITEM]: item }, {}, 6005);
}

describe(`${CRITERION} life.reach names each unit cut off from the ledge's water and passes once a ramp joins it`, () => {
  it(`${CRITERION} the ledge level with life.ref linked fails life.reach for units 0, 1 and 2 naming need ${LEDGE.thirst} and offer ${LEDGE.water}, and the ramp level passes`, () => {
    const ledge = reachOf(lifePiece({ level: ledgeLevel(false), rate: 60, use: 'ref' }));
    expect([ledge.verdict, ledge.fails], `life.reach on the ledge: ${show(ledge.raw)}`).toEqual(['FAIL', unreachedWater]);
    const ramp = reachOf(lifePiece({ level: ledgeLevel(true), rate: 60, use: 'ref' }));
    expect([ramp.verdict, ramp.fails], `life.reach with the ramp: ${show(ramp.raw)}`).toEqual(['PASS', []]);
  });

  it(`${CRITERION} an item that imports and links no library gets the same life.reach answers on the ledge and the ramp levels`, () => {
    const ledge = reachOf(unlinkedPiece(ledgeLevel(false)));
    expect([ledge.verdict, ledge.fails], `life.reach on the ledge, nothing linked: ${show(ledge.raw)}`).toEqual(['FAIL', unreachedWater]);
    const ramp = reachOf(unlinkedPiece(ledgeLevel(true)));
    expect([ramp.verdict, ramp.fails], `life.reach with the ramp, nothing linked: ${show(ramp.raw)}`).toEqual(['PASS', []]);
  });
});
