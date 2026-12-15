import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild, show } from '../190/helpers.ts';
import { arr, binOf, isObject, runShow, scenario, useBuilds, useTemp } from '../213/helpers.ts';
import { AC, BT, CHECKS, PERCEIVE, TREE_LAYOUT, judgeRule } from '../1805/helpers.ts';
import {
  AGREE_STEPS, BLIND_SHOOTER, FIRE_NODE, ITEM, POST_BELOW, RAISED_AT, REACH_STEPS, RUNS, UNSET_GUARD_CHILD, UNSET_GUARD_NODE, WALL_BETWEEN,
  agreePiece, reachPiece, sentryTree, shooterTree,
} from './checks.ts';

useBuilds(['show']);
prebuild(() => { logicBin(); });
const temp = useTemp();

function listedIn(registry: string): string[] {
  const names: string[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 100; page++) {
    const [reply] = runShow(binOf('show'), scenario(temp(), [], [{ call: 'deep_kinds', op: 'list', registry, ...(cursor ? { cursor } : {}) }]), `deep_kinds list ${registry}`);
    for (const r of arr(reply!['registries'], `deep_kinds list ${registry}: registries`).filter(isObject)) {
      if (r['name'] !== registry) continue;
      for (const e of (Array.isArray(r['entries']) ? r['entries'] : []).filter(isObject)) names.push(String(e['name']));
    }
    cursor = typeof reply!['next'] === 'string' && reply!['next'] !== '' ? reply!['next'] : undefined;
    if (!cursor) break;
  }
  return names;
}

const SEED = 18_052;

describe(`${AC[8]} behave.reach names a node no seeded run enters, sense.agree names a shot at a target the agent can't remember, and deep_kinds lists the kit`, () => {
  it(`${AC[8]} a fixture piece whose 9-node tree has one guard reading an array nothing sets fails behave.reach over 20 seeded runs, naming that node, and passes without it`, () => {
    expect([sentryTree(true).nodes.length, sentryTree(true).nodes[UNSET_GUARD_NODE]!.kind], 'the fixture tree has 9 nodes and node 3 is the guard on the unset flag').toEqual([9, 'guard']);
    const dead = judgeRule(reachPiece(true), REACH_STEPS, CHECKS.reach, { runs: RUNS, seed: SEED }, ITEM);
    expect(dead.raw['runs'], 'behave.reach played 20 seeded runs').toBe(RUNS);
    expect(dead.verdict, `behave.reach fails the tree with the unset guard: ${show(dead.raw)}`).toBe('FAIL');
    expect(dead.fails.map((f) => Number(f['node'])).sort((a, b) => a - b), 'it names the guard on the unset flag, and the leaf only that guard leads to, as never entered').toEqual([UNSET_GUARD_NODE, UNSET_GUARD_CHILD]);
    const live = judgeRule(reachPiece(false), REACH_STEPS, CHECKS.reach, { runs: RUNS, seed: SEED }, ITEM);
    expect([live.verdict, live.fails], `without that guard every one of the 7 nodes is entered and behave.reach passes: ${show(live.raw)}`).toEqual(['PASS', []]);
  }, TIMEOUT);

  it(`${AC[8]} a fixture whose fire leaf is chosen at a target behind a wall fails sense.agree, naming the agent and the step, and passes with the wall gone`, () => {
    expect(shooterTree().nodes[FIRE_NODE], 'node 4 is the fire leaf marked needs: seen').toMatchObject({ kind: 'leaf', flags: 1 });
    const walled = judgeRule(agreePiece([WALL_BETWEEN]), AGREE_STEPS, CHECKS.agree, {}, ITEM);
    expect(walled.verdict, `sense.agree fails the shot through the wall: ${show(walled.raw)}`).toBe('FAIL');
    expect([...new Set(walled.fails.map((f) => Number(f['agent'])))], 'every failure names agent 1, the shooter behind the wall; agent 0 fires at a target it sees').toEqual([BLIND_SHOOTER]);
    const first = walled.fails.reduce((a, f) => (Number(f['step']) < Number(a['step']) ? f : a));
    expect({ agent: Number(first['agent']), step: Number(first['step']), target: Number(first['target']), node: Number(first['node']) }, 'the first failure is agent 1 firing at target 1 at step 45, when the aim flag rises').toEqual({ agent: BLIND_SHOOTER, step: RAISED_AT, target: BLIND_SHOOTER, node: FIRE_NODE });
    const open = judgeRule(agreePiece([POST_BELOW]), AGREE_STEPS, CHECKS.agree, {}, ITEM);
    expect([open.verdict, open.fails], `with the wall gone both shooters fire at targets in their memory and sense.agree passes: ${show(open.raw)}`).toEqual(['PASS', []]);
  }, TIMEOUT);

  it(`${AC[8]} deep_kinds lists bt@1, perceive.lib@1, bt.tree@1, behave.reach and sense.agree`, () => {
    const interfaces = listedIn('lib.interface@1');
    const layouts = listedIn('data.layout@1');
    const checks = listedIn('check.kind.doc@1');
    expect({
      [BT]: interfaces.includes(BT), [PERCEIVE]: interfaces.includes(PERCEIVE), [TREE_LAYOUT]: layouts.includes(TREE_LAYOUT),
      [CHECKS.reach]: checks.includes(CHECKS.reach), [CHECKS.agree]: checks.includes(CHECKS.agree),
    }, `deep_kinds lists the kit's interfaces, layout and checks (lib.interface@1: ${interfaces.length}, data.layout@1: ${layouts.length}, check.kind.doc@1: ${checks.length})`).toEqual({
      [BT]: true, [PERCEIVE]: true, [TREE_LAYOUT]: true, [CHECKS.reach]: true, [CHECKS.agree]: true,
    });
  }, TIMEOUT);
});
