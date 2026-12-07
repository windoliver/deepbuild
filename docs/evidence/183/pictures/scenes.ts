import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { centre, nodeAt, nodesIn, route, type Graph } from '../../tests/acceptance/183/graph.ts';
import { TIMEOUT, bake, bakeClasses, bakeLogic, crossingsOf, logicPiece, physics, prebuild, reachCall, type JsonObject } from '../../tests/acceptance/183/helpers.ts';
import { ACROSS_GAP, CLASSES, EAST, GATE, GOALS, LAKE_CENTRE, SHIP, SOLIDS, START, THIRD, WEST, PLUG, classParams, gridParams, landPlate, level, walled, type V3 } from '../../tests/acceptance/183/level.ts';
import { cutCorner, searchedPath } from '../../tests/acceptance/183/paths.ts';
import { CROSSING } from '../../tests/acceptance/183-redraft-ac13/crossing.ts';

prebuild();

const cells = (g: Graph) => g.nodes.map((_, i) => { const c = centre(g, i); return [Number(c[0].toFixed(3)), Number(c[1].toFixed(3)), Number(c[2].toFixed(3))]; });
const graphOut = (g: Graph) => ({ form: g.form, cell: g.cell, sha: g.sha, nodes: g.nodes.length, links: g.links.length, centres: cells(g) });
const goals = GOALS.map((x) => x.at);
const out: JsonObject = { solids: SOLIDS as unknown as JsonObject, plug: PLUG as unknown as JsonObject, gate: GATE as unknown as JsonObject, start: START, goals };
const save = () => writeFileSync(new URL('./scenes.json', import.meta.url), JSON.stringify(out));
const arraysOf = (id: string) => GOALS.map((_, i) => `${id}.to_goal_${i + 1}`);
function guide(id: string, g: Graph, paths: V3[][]) {
  const writes = Object.fromEntries(paths.map((p, i) => [`to_goal_${i + 1}`, { type: 'vec3' as const, count: p.length }]));
  const init = Object.fromEntries(paths.map((p, i) => [`to_goal_${i + 1}`, p]));
  return logicPiece({ id, writes, init, assets: [g.bytes] });
}

it('level, walled, search, gap, overlay', async () => {
  const w = level();
  const g = await bake(gridParams(), w);
  const [pass] = physics([reachCall({ world: w, graph: g, starts: [START], goals })]);
  out['level'] = { graph: graphOut(g), reply: pass };

  const ww = walled();
  const gw = await bake(gridParams(), ww);
  const [fail] = physics([reachCall({ world: ww, graph: gw, starts: [START], goals })]);
  out['walled'] = { graph: graphOut(gw), reply: fail };

  const clean = GOALS.map((x) => searchedPath(g, START, x.at));
  const { bake: b1 } = bakeLogic(guide('guide', g, clean), 2);
  const [paths] = physics([reachCall({ world: w, graph: g, starts: [START], goals, paths: arraysOf('guide'), bake: b1 })]);
  const cut = cutCorner(g, clean[0]!, [4.1, 9.0]);
  const { bake: b2 } = bakeLogic(guide('cutter', g, [cut.points, clean[1]!, clean[2]!]), 2);
  const [cutReply] = physics([reachCall({ world: w, graph: g, starts: [START], goals, paths: arraysOf('cutter'), bake: b2 })]);
  out['search'] = { clean, cut: cut.points, segment: cut.segment, reply: paths, cutReply };

  const gg = await bake(gridParams(), w, 'skip_erosion');
  const through = [ACROSS_GAP.south, ACROSS_GAP.north];
  const { bake: b3 } = bakeLogic(logicPiece({ id: 'squeeze', writes: { through_gap: { type: 'vec3', count: 2 } }, init: { through_gap: through }, assets: [gg.bytes] }), 2);
  const [gap] = physics([reachCall({ world: w, graph: gg, starts: [ACROSS_GAP.south], goals: [ACROSS_GAP.north], paths: ['squeeze.through_gap'], bake: b3 })]);
  out['gap'] = { graph: graphOut(gg), path: through, reply: gap };
  save();

  const gate = nodesIn(g, GATE);
  const AT = 600;
  const piece = logicPiece({ id: 'rules', writes: { blocked: { type: 'i32', count: g.nodes.length } }, init: {}, from: { step: AT, array: 'blocked', values: new Map(gate.map((i) => [i, 1])) }, assets: [g.bytes] });
  const { bake: b4 } = bakeLogic(piece, AT + 5);
  const [overlay] = physics([reachCall({ world: w, graph: g, starts: [START], goals, overlay: 'rules.blocked', at: [AT - 1, AT], bake: b4 })]);
  out['overlay'] = { gate, reply: overlay, third: THIRD };
  save();
}, TIMEOUT);

it('classes', async () => {
  const p = landPlate();
  const names = CLASSES.map((c) => c.name);
  const gs = await bakeClasses(classParams(), p, names);
  const asks: [string, V3, V3][] = [['land', WEST, EAST], ['all_terrain', WEST, EAST], ['hover', WEST, LAKE_CENTRE], ['hover', CROSSING.north, CROSSING.south], ['ship', SHIP.from, SHIP.to]];
  const replies = physics(asks.map(([c, a, b]) => reachCall({ plate: p, graph: gs[c]!, starts: [a], goals: [b] })));
  const routes = asks.map(([c, a, b]) => { const g = gs[c]!; const r = route(g, nodeAt(g, a)!, nodeAt(g, b)!); return r ? r.map((i) => centre(g, i)) : null; });
  out['classes'] = { routes, graphs: Object.fromEntries(names.map((n) => [n, graphOut(gs[n]!)])), asks, replies: replies.map((r) => ({ verdict: r['verdict'], failures: r['failures'] ?? [] })), crossingsOf: replies.map((r) => crossingsOf(r)) };
  save();
}, TIMEOUT);
