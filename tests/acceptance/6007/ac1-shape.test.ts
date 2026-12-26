import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, none, prebuild } from '../190/helpers.ts';
import { AC, runScripts, type Use } from './helpers.ts';
import { ballsOn } from './layouts.ts';
import { ASK, SLOTS, type Frame } from './programs.ts';
import { ATTACK, DEFEND, targetOf, type Phase } from './reference.ts';
import { rulesOf } from './rules.ts';

prebuild(() => { logicBin(); });

const RULES = rulesOf(), BALLS = ballsOn(RULES, 1000), WITHIN = 1e-9;
const PHASES: [Phase, Phase][] = [[ATTACK, DEFEND], [DEFEND, ATTACK]];
interface Off { phase: Phase; line: string }
function targetsOff(use: Use): Off[] {
  const scripts = PHASES.map((phases) => ({ rules: RULES, use, frames: BALLS.map(([x, y]): Frame => ({ ask: ASK.shape, units: [], phases, ball: { pos: [x, y, RULES.ball.radius] } })) }));
  return runScripts(scripts, `1,000 ball positions on ${use}`, ['targets']).flatMap(({ targets }, run) => BALLS.flatMap((ball, k) => ([1, 2] as const).flatMap((side) => {
    const phase = PHASES[run]![side - 1]!;
    return Array.from({ length: SLOTS }, (_, slot) => slot).flatMap((slot): Off[] => {
      const at = 2 * SLOTS * (side - 1) + 2 * slot;
      const [got, want] = [targets[k]!.slice(at, at + 2), targetOf(RULES, slot, side, phase, ball)];
      return want.every((v, j) => Math.abs(got[j]! - v) <= WITHIN) ? [] : [{ phase, line: `side ${side}'s slot ${slot}, ${phase === ATTACK ? 'attacking' : 'defending'}, with the ball at (${ball.join(', ')}): target (${got.join(', ')}), the closed form gives (${want.join(', ')})` }];
    });
  })));
}

describe(`${AC[1]} team.shape's targets are the interface's closed form`, () => {
  it(`${AC[1]} on a 105 × 68 m pitch with a 4-3-3 table, every slot's target for 1,000 seeded ball positions is the closed form's within 1e-9 m, for both sides in both phases`, () => {
    none(targetsOff('reference').map((o) => o.line), 'a target off the closed form');
  }, TIMEOUT);

  it(`${AC[1]} a planted library that keeps the attack homes when defending fails, naming the slot and the position`, () => {
    const off = targetsOff('keepsAttackHomes');
    expect(off[0]?.line, 'the first target off').toMatch(/^side [12]'s slot \d+, defending, with the ball at \(-?[\d.]+, -?[\d.]+\)/);
    expect(off.filter((o) => o.phase === ATTACK).map((o) => o.line), 'no attacking target is off').toEqual([]);
  }, TIMEOUT);
});
