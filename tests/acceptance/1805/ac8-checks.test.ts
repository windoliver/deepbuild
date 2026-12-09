import { describe, expect, it } from 'vitest';
import { TIMEOUT, arr, isObject, logicBin, obj, onHost, prebuild, show, type JsonObject } from '../190/helpers.ts';
import { binOf, runShow, scenario, useBuilds, useTemp } from '../213/helpers.ts';
import { AC, BT, CHECKS, INTERFACE_PLANTS, MODULE, PACK, PERCEIVE, PLANTS, TREE_LAYOUT, behave, judgeRule, offsets, piece } from './helpers.ts';
import { ANSWER, STATE_AT, treeProgram, treeWrites } from './programs.ts';
import { WALL, shapesBytes } from './sight.ts';
import { DEAD_GUARD_NODE, FIRE_NODE, NEVER_SET_FLAG, fireTree, reachTree } from './trees.ts';

useBuilds(['show']);
prebuild(() => { logicBin(); });
const temp = useTemp();

const RUNS = 20, SEED = 1805, REACH_STEPS = 300, FIRE_AT = 10, AGREE_STEPS = 60;

function reachPiece(withDeadGuard: boolean): JsonObject {
  const t = reachTree(withDeadGuard);
  expect(t.nodes.length, 'the fixture tree has 9 nodes, 7 without the dead guard').toBe(withDeadGuard ? 9 : 7);
  const writes = treeWrites(4);
  const answers = Array<number>(32).fill(ANSWER.running).map((a, i) => (i < 4 ? ANSWER.success : a));
  const program = treeProgram({ agents: 4, rate: 60, treeLength: t.bytes.length, events: [], hashedFlags: 1, answers }, MODULE.tree, offsets(writes));
  return piece({ patrol: { program, writes, links: [behave().links.tree], assets: [t.bytes], extra: { behave: { trees: [{ asset: 0, state: STATE_AT }] } } } }, behave().assets);
}

function firePiece(walled: boolean): JsonObject {
  const t = fireTree();
  const writes = treeWrites(1, { pos: { type: 'vec3' }, facing: { type: 'vec3' }, targets: { type: 'vec3' }, target: { type: 'i32' } });
  const f64s = (xs: number[]): Buffer => { const b = Buffer.alloc(8 * xs.length); xs.forEach((x, i) => b.writeDoubleLE(x, 8 * i)); return b; };
  const program = treeProgram({
    agents: 1, rate: 60, treeLength: t.bytes.length, events: [{ step: FIRE_AT, flag: 0, value: 1 }], hashedFlags: 0, answers: Array<number>(32).fill(ANSWER.running),
    constants: { pos: f64s([0, 1, 0]), facing: f64s([1, 0, 0]), targets: f64s([8, 1, 0]), target: Buffer.alloc(4) },
  }, MODULE.tree, offsets(writes));
  const behaveDecl = {
    trees: [{ asset: 0, state: STATE_AT }],
    sense: { shapes: 1, agents: 'pos', facing: 'facing', targets: 'targets', sight: { radius: 10, lose_radius: 12, half_angle: 45 }, max_age: 180 },
    chosen: { leaf: 'leaf', target: 'target' },
  };
  return piece({ gunner: { program, writes, links: [behave().links.tree], assets: [t.bytes, shapesBytes(walled ? [WALL] : [])], extra: { behave: behaveDecl } } }, behave().assets);
}

function listed(registry: string): string[] {
  const out: string[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 60; page++) {
    const [reply] = runShow(binOf('show'), scenario(temp(), [], [{ call: 'deep_kinds', op: 'list', registry, ...(cursor ? { cursor } : {}) }]), `deep_kinds list ${registry}`);
    for (const r of arr(reply!['registries'], 'deep_kinds list: registries').filter(isObject)) {
      if (r['name'] === registry) out.push(...arr(r['entries'] ?? [], `${registry}.entries`).filter(isObject).map((e) => String(e['name'])));
    }
    cursor = typeof reply!['next'] === 'string' && reply!['next'] !== '' ? reply!['next'] : undefined;
    if (!cursor) break;
  }
  return out;
}

describe(`${AC[8]} behave.reach fails a node no seeded run enters, sense.agree fails a seen-only leaf aimed at a target out of memory, and deep_kinds lists the kit`, () => {
  it(`${AC[8]} a 9-node tree whose guard reads an array nothing sets fails behave.reach over 20 seeded runs, naming that node, and passes without it`, () => {
    const dead = judgeRule(reachPiece(true), REACH_STEPS, CHECKS.reach, { runs: RUNS, seed: SEED }, 'patrol');
    expect(dead.verdict, `behave.reach fails the tree whose guard reads flag ${NEVER_SET_FLAG}: ${show(dead.raw)}`).toBe('FAIL');
    expect(dead.raw['runs'], 'it read 20 seeded runs').toBe(RUNS);
    expect(dead.fails.some((f) => f['tree'] === 0 && f['node'] === DEAD_GUARD_NODE), `a failure names node ${DEAD_GUARD_NODE}: ${show(dead.fails as never)}`).toBe(true);
    const live = judgeRule(reachPiece(false), REACH_STEPS, CHECKS.reach, { runs: RUNS, seed: SEED }, 'patrol');
    expect([live.verdict, live.fails], `behave.reach passes the tree without it: ${show(live.raw)}`).toEqual(['PASS', []]);
  }, TIMEOUT);

  it(`${AC[8]} a fixture whose fire leaf is chosen at a target behind a wall fails sense.agree, naming the agent and the step, and passes with the wall gone`, () => {
    const walled = judgeRule(firePiece(true), AGREE_STEPS, CHECKS.agree, {}, 'gunner');
    expect(walled.verdict, `sense.agree fails the fire leaf aimed through the wall: ${show(walled.raw)}`).toBe('FAIL');
    expect(walled.fails.some((f) => f['agent'] === 0 && f['step'] === FIRE_AT && f['node'] === FIRE_NODE), `a failure names agent 0 and step ${FIRE_AT}: ${show(walled.fails as never)}`).toBe(true);
    const open = judgeRule(firePiece(false), AGREE_STEPS, CHECKS.agree, {}, 'gunner');
    expect([open.verdict, open.fails], `sense.agree passes the same leaf with the target in memory: ${show(open.raw)}`).toEqual(['PASS', []]);
  }, TIMEOUT);

  it(`${AC[8]} the behave pack's check admits it, each planted library of ${BT} and ${PERCEIVE} failing one of its interface's fixtures`, () => {
    const b = behave();
    const [reply] = onHost([{ call: 'pack_check', pack: { ...b.pack, name: `${PACK}_check`, origin: 'installed' }, assets: b.assets }]);
    expect(reply!['ok'], `pack_check admits the behave pack: ${show(reply)}`).toBe(true);
    for (const [iface, plants] of Object.entries(INTERFACE_PLANTS)) {
      const entry = obj(obj(b.pack['interfaces'], 'interfaces')[iface], iface);
      const fixtures = arr(entry['fixtures'], `${iface}.fixtures`).map(String);
      const judged = arr(arr(reply!['interfaces'], 'pack_check.interfaces').filter(isObject).find((i) => i['name'] === iface)?.['judged'] ?? [], `${iface}.judged`).filter(isObject);
      const named = obj(entry['plants'], `${iface}.plants`);
      for (const p of plants) {
        const j = judged.find((x) => x['planted'] === named[PLANTS[p]]);
        expect(fixtures, `${PLANTS[p]} fails one of ${iface}'s fixtures: ${show(judged as never)}`).toContain(j?.['fails']);
      }
    }
  }, TIMEOUT);

  it(`${AC[8]} deep_kinds lists ${BT}, ${PERCEIVE}, ${TREE_LAYOUT}, ${CHECKS.reach} and ${CHECKS.agree}`, () => {
    const interfaces = listed('lib.interface@1');
    expect([BT, PERCEIVE].filter((n) => !interfaces.includes(n)), `lib.interface@1 lists both interfaces: ${show(interfaces)}`).toEqual([]);
    expect(listed('data.layout@1'), 'data.layout@1 lists the tree layout').toContain(TREE_LAYOUT);
    const checks = listed('check.kind.doc@1');
    expect([CHECKS.reach, CHECKS.agree].filter((n) => !checks.includes(n)), `check.kind.doc@1 lists both checks: ${show(checks)}`).toEqual([]);
  }, TIMEOUT);
});
