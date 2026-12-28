import { centre, nodeAt, nodesIn, route, type Graph } from './graph.ts';
import { ACROSS_GAP, GAP, GOALS, RAMP, SOLIDS, START, rampTop } from './level.ts';

export const NAMES = {
  gap: 'the 0.5 m gap',
  stair: 'the stair of 0.3 m risers',
  ledge: 'the 0.4 m ledge',
  ramp30: 'the 30° ramp',
  ramp50: 'the 50° ramp',
} as const;

const near = (v: number, want: number, by = 0.06): boolean => Math.abs(v - want) <= by;
const footprint = (name: keyof typeof RAMP) => ({ x: [RAMP[name].x - 0.3, RAMP[name].x + 0.3] as [number, number], z: [RAMP[name].z - 0.3, RAMP[name].z + 0.3] as [number, number] });
const box = (id: string) => {
  const s = SOLIDS[id]!;
  return { x: [s.pos[0] - s.half[0], s.pos[0] + s.half[0]] as [number, number], z: [s.pos[2] - s.half[2], s.pos[2] + s.half[2]] as [number, number] };
};

export function gapFaults(wide: Graph, narrow: Graph | null): string[] {
  const out: string[] = [];
  const inGap = nodesIn(wide, GAP);
  if (inGap.length) out.push(`${NAMES.gap}: the capsule of radius ${wide.radius.toFixed(2)} m has ${inGap.length} walkable cells in it, at ${JSON.stringify(inGap.slice(0, 4).map((i) => centre(wide, i)))}`);
  if (narrow) {
    const [a, b] = [nodeAt(narrow, ACROSS_GAP.south), nodeAt(narrow, ACROSS_GAP.north)];
    if (a === undefined || b === undefined || !route(narrow, a, b)) out.push(`${NAMES.gap}: the capsule of radius ${narrow.radius.toFixed(2)} m has no walkable route through it`);
  }
  return out;
}

export function stairFaults(g: Graph): string[] {
  const out: string[] = [];
  for (const [lo, hi] of [[0, 0.3], [0.3, 0.6], [0.6, 0.9]] as const) {
    const linked = g.links.some((l) => near(g.nodes[l.a]!.floor, lo) && near(g.nodes[l.b]!.floor, hi) && near(Math.abs(l.rise), 0.3));
    if (!linked) out.push(`${NAMES.stair}: no link rises 0.3 m from the floor at ${lo} m to the one at ${hi} m`);
  }
  const [s, top] = [nodeAt(g, START), nodeAt(g, GOALS[1]!.at)];
  if (s === undefined || top === undefined || !route(g, s, top)) out.push(`${NAMES.stair}: no route climbs from the start to the platform at 0.9 m`);
  return out;
}

export function ledgeFaults(g: Graph): string[] {
  const out: string[] = [];
  const top = new Set(nodesIn(g, box('ledge'), [0.34, 0.46]));
  if (!top.size) out.push(`${NAMES.ledge}: its top holds no walkable cell, so the fixture shows nothing`);
  const over = g.links.filter((l) => Math.abs(l.rise) > g.climb + 1e-3 || (top.has(l.a) !== top.has(l.b) && (near(g.nodes[l.a]!.floor, 0) || near(g.nodes[l.b]!.floor, 0))));
  if (over.length) out.push(`${NAMES.ledge}: ${over.length} links rise past the climb of ${g.climb.toFixed(2)} m, such as ${JSON.stringify(centre(g, over[0]!.a))} to ${JSON.stringify(centre(g, over[0]!.b))} rising ${over[0]!.rise.toFixed(3)} m`);
  return out;
}

export function rampFaults(g: Graph): string[] {
  const out: string[] = [];
  const on30 = nodesIn(g, footprint('ramp_30')).filter((i) => near(g.nodes[i]!.floor, rampTop('ramp_30', centre(g, i)[0]), 0.15));
  if (!on30.length) out.push(`${NAMES.ramp30}: no walkable cell on its slope`);
  const on50 = nodesIn(g, footprint('ramp_50'));
  if (on50.length) out.push(`${NAMES.ramp50}: ${on50.length} walkable cells on its slope, such as ${JSON.stringify(centre(g, on50[0]!))}`);
  return out;
}

export const allFaults = (wide: Graph, narrow: Graph | null): string[] =>
  [...gapFaults(wide, narrow), ...stairFaults(wide), ...ledgeFaults(wide), ...rampFaults(wide)];
