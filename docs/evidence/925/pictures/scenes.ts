import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { TIMEOUT, bakeCall, bakeOf, logicBin, obj, onHost, prebuild, sha256, type Bake, type JsonObject } from '../../tests/acceptance/190/helpers.ts';
import { physics, prebuild as physicsBuilt } from '../../tests/acceptance/2009/helpers.ts';
import { SOLIDS } from '../../tests/acceptance/183/level.ts';
import { L_CORRIDOR, OPEN_GRID, STRIP, centre, lCorridor, openGrid, strip, type Graph, type V3 } from '../../tests/acceptance/925/graphs.ts';
import { INSIDE, INTERFACE, PLANTS, at, bakeOne, libPack, navlib, nums, offsets, piece, plantedLink, type Assets, type Link } from '../../tests/acceptance/925/helpers.ts';
import { BLOCKS, blocksLevel, roomsLevel, type Level } from '../../tests/acceptance/925/levels.ts';
import { clampProgram, clampWrites, followProgram, followWrites } from '../../tests/acceptance/925/programs.ts';
import { ID, pairsItem, pairsPiece, waysAt } from '../../tests/acceptance/925/runs.ts';
import { GOAL, RUNNER, STRAIGHT, followItem, followPiece, probeAt, probes, ticks } from '../../tests/acceptance/925/follows.ts';

prebuild(() => { logicBin(); });
physicsBuilt();

const BEFORE_COMMIT = '94c7613ed3';
const r3 = (p: V3): V3 => [Number(p[0].toFixed(3)), Number(p[1].toFixed(3)), Number(p[2].toFixed(3))];
const out: JsonObject = {};
const save = () => writeFileSync(new URL('./scenes.json', import.meta.url), JSON.stringify(out));
const nodesOf = (g: Graph) => ({ cell: g.cell, radius: g.radius, nodes: g.nodes.map((_, i) => r3(centre(g, i))) });

function beforeLink(carried: Assets): { link: Link; pack: JsonObject; assets: Assets; module: string } {
  const bytes = execFileSync('git', ['show', `${BEFORE_COMMIT}:packs/navlib-1.0.0/objects/nav_astar.wasm`]);
  const asset = sha256(bytes);
  const name = 'nav_before@1';
  const { pack, assets } = libPack('before', name, asset, { ...carried, [asset]: bytes.toString('base64') }, false);
  return { link: { name, asset }, pack, assets, module: 'lib:nav_before' };
}

function funnelled(lv: Level, module: string, link: Link, packs: JsonObject[], assets: Assets) {
  const p = pairsItem({ graph: lv.graph, pairs: lv.pairs, module, kinds: lv.kinds, funnel: true });
  const b = bakeOf(onHost([bakeCall(pairsPiece(p, [link], packs, assets), p.steps)])[0]!, `funnel over ${lv.name}`);
  const ways = b.traps.length ? [] : waysAt(b, p.n).map((w) => w.map(r3));
  const [r] = physics([{
    call: 'reach', world: lv.world, graph: lv.graph.bytes.toString('base64'),
    starts: [[...lv.pairs[0]!.from]], goals: [[...lv.pairs[0]!.to]], paths: ways.map((_, i) => `${ID}.way_${i}`),
    bake: { steps: b.raw['steps']!, ranges: b.raw['ranges'] ?? [] },
  }]);
  const result = (r!['result'] as JsonObject | undefined) ?? {};
  return { ways, traps: b.traps.length, verdict: r!['verdict'], crossings: result['crossings'] ?? [], fuel: Math.max(...b.steps.map((s) => s.items[ID]?.fuel ?? 0)) };
}

const runOf = (b: Bake) => ticks(b).map((t) => ({ step: t.step, pos: r3(t.pos), speed: Number(Math.hypot(...t.vel).toFixed(6)), vz: Number(t.vel[2].toFixed(6)), off: t.off, next: t.next }));

it('levels, corner, follow, budget, clamp', async () => {
  const n = navlib();
  const before = beforeLink(n.assets);
  const corner = plantedLink(n, 'corner');
  for (const [key, lv, solids] of [['rooms', await roomsLevel(), SOLIDS], ['blocks', await blocksLevel(), BLOCKS]] as const) {
    out[key] = {
      name: lv.name, solids: solids as unknown as JsonObject, graph: nodesOf(lv.graph), pairs: lv.pairs.map((p) => [p.from, p.to]),
      after: funnelled(lv, INTERFACE, n.ref, [], n.assets),
      before: funnelled(lv, before.module, before.link, [before.pack], before.assets),
      ...(key === 'rooms' ? { plant: funnelled(lv, `lib:${PLANTS.corner}`, corner.link, [corner.pack], corner.assets) } : {}),
    };
    save();
  }

  const lg = lCorridor();
  const lp = pairsItem({ graph: lg, pairs: [{ from: L_CORRIDOR.start, to: L_CORRIDOR.goal, a: 0, b: 0 }], module: INTERFACE, kinds: 1, funnel: true, budget: 0 });
  const lb = bakeOne(pairsPiece(lp, [n.ref], [], n.assets), 2, 'the L corridor');
  out['corridor'] = { ...L_CORRIDOR, graph: nodesOf(lg), ways: waysAt(lb, 1)[0]! };
  save();

  const lv0 = await roomsLevel();
  const rooms = out['rooms'] as JsonObject;
  const ways = (rooms['after'] as { ways: V3[][] }).ways;
  const pick = ways.reduce((best, w, i) => (w.length > ways[best]!.length ? i : best), 0);
  const route = ways[pick]!;
  const length = route.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - route[i]![0], p[1] - route[i]![1], p[2] - route[i]![2]), 0);
  const writes = followWrites(0);
  const walk = { item: { program: followProgram({ name: 'rooms', module: INTERFACE, route, unit: { ...RUNNER, at: route[0]!, radius: lv0.graph.radius }, moves: [], probes: [] }, offsets(writes)), writes } };
  out['walk'] = { pair: pick, route, length, run: runOf(bakeOne(followPiece(walk, [n.ref], [], n.assets), Math.ceil((length / 4) * 60) + 90, 'follow through the rooms')) };
  save();

  const plain = (name: string, module: string, link: Link, packs: JsonObject[], assets: Assets, moves: { step: number; by: V3 }[], steps: number) =>
    runOf(bakeOne(followPiece(followItem(name, module, name === 'corner' ? [[0, 0, 0], [5, 0, 0], [5, 0, 5]] : STRAIGHT, moves), [link], packs, assets), steps, name));
  const slow = plantedLink(n, 'slow'), silent = plantedLink(n, 'report'), stray = plantedLink(n, 'stray'), passed = plantedLink(n, 'passed');
  const arrive = followItem('arrive', INTERFACE, STRAIGHT, [], [probeAt([9.5, 0, 0])]);
  const ab = bakeOne(followPiece(arrive, [n.ref], [], n.assets), 600, 'arrive');
  const probesOf = (module: string, link: Link, packs: JsonObject[], assets: Assets, sides: number[]) =>
    probes(bakeOne(followPiece(followItem('stray', module, STRAIGHT, [], sides.map((z) => probeAt([5, 0, z]))), [link], packs, assets), 1, 'stray'), sides.length).map((p, i) => ({ side: sides[i], off: p.off }));
  out['follow'] = {
    goal: GOAL, half: probes(ab, 1)[0]!.vel, arrive: runOf(ab), never_slows: plain('arrive', `lib:${PLANTS.slow}`, slow.link, [slow.pack], slow.assets, [], 600),
    push_1_0: plain('push_1_0', INTERFACE, n.ref, [], n.assets, [{ step: 60, by: [0, 0, 1.0] }], 600),
    push_0_5: plain('push_0_5', INTERFACE, n.ref, [], n.assets, [{ step: 60, by: [0, 0, 0.5] }], 600),
    never_reports: plain('push_1_0', `lib:${PLANTS.report}`, silent.link, [silent.pack], silent.assets, [{ step: 60, by: [0, 0, 1.0] }], 600),
    stray: probesOf(INTERFACE, n.ref, [], n.assets, [0.5, 0.79, 0.81]),
    stray_plant: probesOf(`lib:${PLANTS.stray}`, stray.link, [stray.pack], stray.assets, [0.5, 0.79, 0.81]),
    corner: plain('corner', INTERFACE, n.ref, [], n.assets, [{ step: 45, by: [2, 0, 2] }], 120),
    corner_plant: plain('corner', `lib:${PLANTS.passed}`, passed.link, [passed.pack], passed.assets, [{ step: 45, by: [2, 0, 2] }], 120),
  };
  save();

  const og = openGrid();
  const pairs = [{ from: OPEN_GRID.from, to: OPEN_GRID.to, a: 0, b: og.nodes.length - 1 }];
  const split = pairsItem({ graph: og, pairs, module: INTERFACE, kinds: 1, budget: 500 });
  const sb = bakeOne(pairsPiece(split, [n.ref], [], n.assets), 21, 'budgeted search');
  const budget = (p: JsonObject) => onHost([{ call: 'budget', piece: p, track: [], steps: 21, fuel_share: 1, on: ['app', 'web'] }])[0]!;
  const report = budget(pairsPiece(split, [n.ref], [], n.assets));
  const row = obj(obj(obj(report['report'], 'report')['items'], 'items')[ID], ID);
  const ignores = plantedLink(n, 'budget');
  const planted = budget(pairsPiece(pairsItem({ graph: og, pairs, module: `lib:${PLANTS.budget}`, kinds: 1, budget: 500 }), [ignores.link], [ignores.pack], ignores.assets));
  out['budget'] = {
    nodes: og.nodes.length, steps: sb.steps.map((s) => ({ step: s.step, fuel: s.items[ID]?.fuel ?? 0, done: nums(at(sb, ID, s.step)['done'])[0] })),
    ceiling: row['ceiling'], worst: row['fuel'], verdict: report['verdict'], blocked: report['blocked'],
    planted: { verdict: planted['verdict'], failures: planted['failures'] },
  };
  save();

  const ACROSS = { from: [0.6, 0, 5.0] as V3, to: [0.6, 0, 8.0] as V3 };
  const OUTSIDE = { from: [0.6, 0, 5.0] as V3, to: [2.2, 0, 6.0] as V3 };
  const clamp = (moves: { from: V3; to: V3 }[], row: boolean, module: string, link: Link, packs: JsonObject[], assets: Assets) => {
    const b = bakeOne(piece({ clamp: { program: clampProgram(`pic_${row ? 'row' : 'strip'}`, module, moves, offsets(clampWrites(moves.length))), writes: clampWrites(moves.length), links: [link], assets: [strip(row).bytes] } }, packs, assets), 1, 'clamp');
    const o = nums(at(b, 'clamp', 0)['out']);
    return moves.map((m, i) => ({ ...m, got: [o[3 * i]!, o[3 * i + 1]!, o[3 * i + 2]!] }));
  };
  const endOnly = plantedLink(n, 'clamp');
  out['clamp'] = {
    strip: STRIP, open: nodesOf(strip(false)), cut: nodesOf(strip(true)),
    lib: [...clamp([OUTSIDE, INSIDE], false, INTERFACE, n.ref, [], n.assets), ...clamp([ACROSS], true, INTERFACE, n.ref, [], n.assets)],
    plant: clamp([ACROSS], true, `lib:${PLANTS.clamp}`, endOnly.link, [endOnly.pack], endOnly.assets),
  };
  save();
}, TIMEOUT);
