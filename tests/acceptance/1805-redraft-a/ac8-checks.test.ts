import { describe, expect, it } from 'vitest';
import { logicBin, prebuild, type JsonObject, type JsonValue } from '../190/helpers.ts';
import { arr, binOf, isObject, runShow, scenario, useBuilds, useTemp } from '../213/helpers.ts';
import { AC, BT, CHECKS, PERCEIVE, TREE_LAYOUT, judgeRule } from '../1805/helpers.ts';
import { AIM_STEP, AIM_STEPS, BLINDED, ITEM, REACH_STEPS, aimPiece, reachPiece } from './pieces.ts';
import { DEAD_GUARD_CHILD, DEAD_GUARD_NODE, FIRE_NODE, reachTree } from './shapes.ts';

prebuild(() => { logicBin(); });
useBuilds(['show']);
const temp = useTemp();

const REACH = { runs: 20, seed: 1805 };
const nodesNamed = (fails: JsonObject[]): number[] => fails.map((f) => Number(f['node'])).sort((a, b) => a - b);

function listedIn(registry: string): string[] {
  const names: string[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 60; page++) {
    const [reply] = runShow(binOf('show'), scenario(temp(), [], [{ call: 'deep_kinds', op: 'list', registry, ...(cursor ? { cursor } : {}) }]), `deep_kinds list ${registry}`);
    for (const row of arr(reply!['registries'], `deep_kinds list ${registry}: registries`).filter(isObject)) {
      if (row['name'] !== registry) continue;
      for (const e of (Array.isArray(row['entries']) ? row['entries'] : []).filter(isObject)) names.push(String(e['name']));
    }
    cursor = typeof reply!['next'] === 'string' && reply!['next'] !== '' ? reply!['next'] : undefined;
    if (!cursor) break;
  }
  return names;
}

describe(`${AC[8]} behave.reach and sense.agree fail their fixtures, and deep_kinds lists the kit`, () => {
  it(`${AC[8]} a 9-node tree whose guard reads a flag nothing sets fails behave.reach over 20 seeded runs, naming that guard, and passes without it`, () => {
    expect(reachTree(true).nodes.length, 'the tree with the dead guard has 9 nodes').toBe(9);
    const dead = judgeRule(reachPiece(true), REACH_STEPS, CHECKS.reach, REACH, ITEM);
    expect(dead.verdict, `${CHECKS.reach} fails the tree with the dead guard: ${JSON.stringify(dead.raw)}`).toBe('FAIL');
    expect(dead.raw['runs'], `${CHECKS.reach} played 20 seeded runs`).toBe(20);
    expect(nodesNamed(dead.fails), `${CHECKS.reach} names the dead guard (node ${DEAD_GUARD_NODE}) and the leaf only it leads to (node ${DEAD_GUARD_CHILD}), no other`).toEqual([DEAD_GUARD_NODE, DEAD_GUARD_CHILD]);
    expect(dead.fails.map((f) => f['tree']), 'each fail names the piece\'s one tree').toEqual([0, 0]);

    expect(reachTree(false).nodes.length, 'without the guard the tree has 8 nodes').toBe(8);
    const live = judgeRule(reachPiece(false), REACH_STEPS, CHECKS.reach, REACH, ITEM);
    expect([live.verdict, live.fails], `${CHECKS.reach} passes the tree without the dead guard: ${JSON.stringify(live.raw)}`).toEqual(['PASS', []]);
  }, 3_600_000);

  it(`${AC[8]} a fixture whose fire leaf is chosen at a target behind a wall fails sense.agree, naming the agent and the step`, () => {
    const r = judgeRule(aimPiece(), AIM_STEPS, CHECKS.agree, {}, ITEM);
    expect(r.verdict, `${CHECKS.agree} fails the fire leaf aimed behind the wall: ${JSON.stringify(r.raw)}`).toBe('FAIL');
    const agents = [...new Set(r.fails.map((f) => Number(f['agent'])))];
    expect(agents, `only agent ${BLINDED}, whose target is behind the wall, is named; agents seeing theirs in the open are not`).toEqual([BLINDED]);
    const first = [...r.fails].sort((a, b) => Number(a['step']) - Number(b['step']))[0]!;
    expect({ agent: first['agent'], step: first['step'], target: first['target'], node: first['node'] }, `the first fail is agent ${BLINDED} at step ${AIM_STEP}, the step its fire leaf is first chosen`).toEqual({ agent: BLINDED, step: AIM_STEP, target: BLINDED, node: FIRE_NODE });
  }, 3_600_000);

  it(`${AC[8]} deep_kinds lists bt@1, perceive.lib@1, bt.tree@1, behave.reach and sense.agree`, () => {
    const listed: Record<string, JsonValue> = {
      'lib.interface@1': listedIn('lib.interface@1').filter((n) => n === BT || n === PERCEIVE).sort(),
      'data.layout@1': listedIn('data.layout@1').filter((n) => n === TREE_LAYOUT),
      'check.kind.doc@1': listedIn('check.kind.doc@1').filter((n) => n === CHECKS.reach || n === CHECKS.agree).sort(),
    };
    expect(listed, 'each name is listed once in its registry').toEqual({
      'lib.interface@1': [BT, PERCEIVE].sort(), 'data.layout@1': [TREE_LAYOUT], 'check.kind.doc@1': [CHECKS.reach, CHECKS.agree].sort(),
    });
  }, 3_600_000);
});
