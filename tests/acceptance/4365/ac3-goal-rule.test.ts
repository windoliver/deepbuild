import { describe, expect, it } from 'vitest';
import { AC, REAL, formPlay, goalRuleProblems } from './helpers.ts';

const ID = AC[3];

describe(`${ID} goals and rules read side.units and space.units fields at the self unit's row`, () => {
  it(`${ID} goalTest("hp >= 50") on a side interface compiles and reads row 0 when self is absent`, () => {
    const goal = REAL.goalTest('hp >= 50', formPlay('side'));
    const values = { 'h.hp': [[60, 10], [10, 60]] };
    expect([goal.at(values, 0), goal.at(values, 1)]).toEqual([true, false]);
  });

  it(`${ID} ruleTest("stay_alive", "alive") on a side interface compiles and reads row 0 when self is absent`, () => {
    const rule = REAL.ruleTest('stay_alive', 'alive', formPlay('side')).over({ 'h.alive': [[1, 0], [0, 1]] });
    expect([rule.at(0), rule.at(1)]).toEqual([true, false]);
  });

  it(`${ID} goals and rules on side and space interfaces with self 1 read row 1, and facing, yaw and side compile`, () => {
    expect(goalRuleProblems(REAL)).toEqual([]);
    expect(() => REAL.goalTest('facing == 1', formPlay('side'))).not.toThrow();
    expect(() => REAL.goalTest('yaw > 0', formPlay('space'))).not.toThrow();
    expect(() => REAL.ruleTest('same_side', 'side == 0', formPlay('space'))).not.toThrow();
  });

  it(`${ID} a name declared under units and again under side.units is declared once, still at the units path`, () => {
    const play = { units: { hp: 'top.hp' }, ...formPlay('side') };
    const goal = REAL.goalTest('hp >= 50', play);
    expect(goal.at({ 'top.hp': [[60]], 'h.hp': [[10]] }, 0)).toBe(true);
  });
});
