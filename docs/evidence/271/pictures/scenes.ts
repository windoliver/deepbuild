import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { centre, nodeAt, type Kind, type Nav } from '../../tests/acceptance/271/graph.ts';
import { TIMEOUT, bakeLogic, bakeNav, physics, prebuild, reach, stagedPiece, type JsonObject } from '../../tests/acceptance/271/helpers.ts';
import { wallLinkAt } from '../../tests/acceptance/271/judges.ts';
import { BLOCKS, FOOT_OF_15, LEDGE, ON_A, ON_B, ON_BLOCK_1, ON_BLOCK_15, ON_FLOOR, PIT, WALLS, WALL_FAR, WALL_FOOT, WALL_GOAL, WALL_START, WALL_TOP, ledgeLevel, linkParams, pitLevel, pitParams, threeBlocks, wallLevel, wallParams, type V3 } from '../../tests/acceptance/271/level.ts';

prebuild();

const r3 = (p: V3): V3 => [Number(p[0].toFixed(3)), Number(p[1].toFixed(3)), Number(p[2].toFixed(3))];
const graphOut = (g: Nav) => ({
  version: g.version, cell: g.cell, sha: g.sha, nodes: g.nodes.map((_, i) => r3(centre(g, i))),
  links: g.links.map((l) => [l.a, l.b, l.kind, l.face, l.presses, l.shape]),
});
const verdicts = (r: JsonObject | undefined) => ({ verdict: r?.['verdict'], failures: r?.['failures'] ?? [], pairs: (r?.['result'] as JsonObject | undefined)?.['pairs'] ?? [] });
const out: JsonObject = {};
const save = () => writeFileSync(new URL('./scenes.json', import.meta.url), JSON.stringify(out));

function route(g: Nav, from: V3, to: V3, kinds: readonly Kind[]): [number, number, number, Kind | null][] | null {
  const [a, b] = [nodeAt(g, from), nodeAt(g, to)];
  if (a === undefined || b === undefined) return null;
  const next: [number, Kind][][] = g.nodes.map(() => []);
  for (const l of g.links) if (kinds.includes(l.kind)) next[l.a]!.push([l.b, l.kind]);
  const prev = new Map<number, [number, Kind | null]>([[a, [-1, null]]]);
  const queue = [a];
  for (let q = 0; q < queue.length && !prev.has(b); q++) for (const [n, k] of next[queue[q]!]!) if (!prev.has(n)) { prev.set(n, [queue[q]!, k]); queue.push(n); }
  if (!prev.has(b)) return null;
  const path: [number, number, number, Kind | null][] = [];
  for (let n = b; n !== -1; n = prev.get(n)![0]) path.unshift([...r3(centre(g, n)), prev.get(n)![1]]);
  return path;
}

it('blocks, slab, wall, overlay, pit', async () => {
  const wb = threeBlocks();
  const gb = await bakeNav(linkParams(), wb, 2);
  const [byDefault, walkOnly, down, back] = physics([
    reach({ world: wb, graph: gb, starts: [ON_FLOOR], goals: [ON_BLOCK_1] }),
    reach({ world: wb, graph: gb, starts: [ON_FLOOR], goals: [ON_BLOCK_1], kinds: ['walk'] }),
    reach({ world: wb, graph: gb, starts: [ON_BLOCK_15], goals: [FOOT_OF_15] }),
    reach({ world: wb, graph: gb, starts: [ON_BLOCK_15], goals: [FOOT_OF_15], return: true }),
  ]);
  out['blocks'] = {
    solids: BLOCKS as unknown as JsonObject, graph: graphOut(gb),
    asks: [
      { name: 'floor → 1.0 m block, default kinds', from: ON_FLOOR, to: ON_BLOCK_1, reply: verdicts(byDefault), route: route(gb, ON_FLOOR, ON_BLOCK_1, ['walk', 'jump', 'drop']) },
      { name: 'floor → 1.0 m block, kinds [walk]', from: ON_FLOOR, to: ON_BLOCK_1, reply: verdicts(walkOnly), route: null },
      { name: '1.5 m block → its foot', from: ON_BLOCK_15, to: FOOT_OF_15, reply: verdicts(down), route: route(gb, ON_BLOCK_15, FOOT_OF_15, ['walk', 'jump', 'drop']) },
      { name: '1.5 m block → its foot, return: true', from: ON_BLOCK_15, to: FOOT_OF_15, reply: verdicts(back), route: null },
    ],
  };
  save();

  const gl = await bakeNav(linkParams(), ledgeLevel(), 2);
  out['slab'] = { solids: LEDGE as unknown as JsonObject, graph: graphOut(gl) };
  save();

  const ww = wallLevel();
  const gw = await bakeNav(wallParams(), ww, 2);
  out['wall'] = { solids: WALLS as unknown as JsonObject, graph: graphOut(gw) };
  const PATH = [WALL_FAR, WALL_FOOT, WALL_TOP];
  const wall = wallLinkAt(gw, WALL_FOOT, WALL_TOP);
  const walk = gw.links.findIndex((l) => l.kind === 'walk');
  const team = stagedPiece({
    id: 'team', writes: { open: { type: 'i32', count: gw.links.length }, climb: { type: 'vec3', count: PATH.length } }, init: { climb: PATH },
    stages: [{ step: 300, array: 'open', values: new Map([[walk, 1]]) }, { step: 301, array: 'open', values: new Map([[walk, 1], [wall, 1]]) }],
    assets: [gw.bytes],
  });
  const { bake } = bakeLogic(team, 305);
  const ALL: Kind[] = ['walk', 'jump', 'drop', 'wall'];
  const [overlay] = physics([reach({ world: ww, graph: gw, starts: [WALL_START], goals: [WALL_GOAL], kinds: ALL, link_overlay: 'team.open', bake })]);
  out['overlay'] = { wall, start: WALL_START, goal: WALL_GOAL, reply: verdicts(overlay), route: route(gw, WALL_START, WALL_GOAL, ALL) };
  save();

  const wp = pitLevel();
  const g0 = await bakeNav(pitParams(0), wp, 3);
  const g1 = await bakeNav(pitParams(1), wp, 3);
  const GAP: Kind[] = ['walk', 'jump', 'drop', 'gap'];
  const [p0, p1] = physics([
    reach({ world: wp, graph: g0, starts: [ON_A], goals: [ON_B], kinds: GAP }),
    reach({ world: wp, graph: g1, starts: [ON_A], goals: [ON_B], kinds: GAP }),
  ]);
  out['pit'] = {
    solids: PIT as unknown as JsonObject, from: ON_A, to: ON_B,
    none: { graph: graphOut(g0), reply: verdicts(p0) },
    one: { graph: graphOut(g1), reply: verdicts(p1), route: route(g1, ON_A, ON_B, GAP) },
  };
  save();
}, TIMEOUT);
