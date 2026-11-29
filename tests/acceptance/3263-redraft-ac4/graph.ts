import { createHash } from 'node:crypto';

export type Vec3 = readonly [number, number, number];
export type Kind = 'walk' | 'jump' | 'drop' | 'wall';
export const KIND_BYTE: Readonly<Record<Kind, number>> = { walk: 0, jump: 1, drop: 2, wall: 3 };
export const DEFAULT_KINDS: readonly Kind[] = ['walk', 'jump', 'drop'];
export interface NavNode { floor: number; polygon: readonly Vec3[]; tags?: number }
export interface NavLink { a: number; b: number; cost: number; rise: number; kind: Kind; face?: number; shape?: number }
export interface Graph {
  capsule: { radius: number; height: number }; climb: number; slope: number; cell: number;
  source: Uint8Array; tags: readonly string[]; nodes: readonly NavNode[]; links: readonly NavLink[];
}

export const sorted = (links: readonly NavLink[]): NavLink[] => [...links].sort((p, q) => p.a - q.a || p.b - q.b);
export const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

export function graphBytes(g: Graph): Buffer {
  if (g.source.length !== 32) throw Error(`the source holds ${g.source.length} bytes, not 32`);
  g.links.forEach((link, i) => {
    const before = g.links[i - 1];
    if (before && (before.a > link.a || (before.a === link.a && before.b >= link.b))) throw Error(`link ${i}, from node ${link.a} to node ${link.b}, doesn't follow link ${i - 1}, from node ${before.a} to node ${before.b}: nav.graph sorts its links by (a, b), strictly`);
    if (link.a >= g.nodes.length || link.b >= g.nodes.length) throw Error(`link ${i}, from node ${link.a} to node ${link.b}, names a node past the graph's ${g.nodes.length}`);
  });
  const parts: Buffer[] = [];
  const u32 = (v: number): void => { const b = Buffer.alloc(4); b.writeUInt32LE(v >>> 0); parts.push(b); };
  const f32 = (v: number): void => { const b = Buffer.alloc(4); b.writeFloatLE(v); parts.push(b); };
  parts.push(Buffer.from('NAVG', 'latin1'));
  u32(2);
  u32(1);
  for (const v of [g.capsule.radius, g.capsule.height, g.climb, g.slope, g.cell]) f32(v);
  parts.push(Buffer.from(g.source));
  u32(g.nodes.length);
  u32(g.links.length);
  u32(g.tags.length);
  for (const tag of g.tags) { const name = Buffer.alloc(32); name.write(tag, 'utf8'); parts.push(name); }
  for (const node of g.nodes) {
    f32(node.floor);
    u32(node.polygon.length);
    for (const vertex of node.polygon) for (const c of vertex) f32(c);
    u32(node.tags ?? 0);
  }
  for (const link of g.links) {
    u32(link.a);
    u32(link.b);
    f32(link.cost);
    f32(link.rise);
    parts.push(Buffer.from([KIND_BYTE[link.kind], link.face ?? 0, 0, 0]));
    u32(link.shape ?? 0);
  }
  return Buffer.concat(parts);
}

export const LAYOUT = 'nav.graph@2';
export const REGISTERED_LEVEL: Graph = {
  capsule: { radius: 0.3, height: 1.8 }, climb: 0.4, slope: 45, cell: 0.1,
  source: Buffer.from(createHash('sha256').update('a fixture level').digest('hex').slice(0, 32), 'latin1'),
  tags: ['near_drop', 'inside'],
  nodes: [
    { floor: 0, tags: 0b01, polygon: [[0, 0, 0], [2, 0, 0], [2, 0, 2], [0, 0, 2]] },
    { floor: 0.5, tags: 0b00, polygon: [[2, 0.5, 0], [4, 0.5, 0], [4, 0.5, 2]] },
    { floor: 2, tags: 0b10, polygon: [[4, 2, 0], [6, 2, 0], [6, 2, 2], [4, 2, 2]] },
  ],
  links: [
    { a: 0, b: 1, cost: 2, rise: 0.5, kind: 'walk' },
    { a: 1, b: 0, cost: 2, rise: -0.5, kind: 'walk' },
    { a: 1, b: 2, cost: 2, rise: 1.5, kind: 'wall', face: 4, shape: 9 },
  ],
};

export interface Box { pos: Vec3; half: Vec3 }
export const BRIDGE = 'bridge';
export const POST = 'post';
export const BOXES: Readonly<Record<string, Box>> = {
  near: { pos: [1, -0.5, 0.5], half: [1, 0.5, 0.5] },
  step: { pos: [0.5, -0.25, 1.5], half: [0.5, 0.75, 0.5] },
  ledge: { pos: [1, 0, 2.5], half: [1, 1, 0.5] },
  [BRIDGE]: { pos: [4, -0.125, 0.5], half: [2, 0.125, 0.625] },
  far: { pos: [7, -0.5, 0.5], half: [1, 0.5, 0.5] },
  quay: { pos: [7.5, -0.5, 2], half: [0.5, 0.5, 1] },
  jut: { pos: [5.5, -0.5, 2.5], half: [1.5, 0.5, 0.5] },
  [POST]: { pos: [3, -3, 2], half: [0.25, 1, 0.25] },
};

const square = (x: number, z: number, floor: number): NavNode => ({ floor, polygon: [[x, floor, z], [x + 1, floor, z], [x + 1, floor, z + 1], [x, floor, z + 1]] });
export const NODES: readonly NavNode[] = [
  square(0, 0, 0), square(1, 0, 0), square(2, 0, 0), square(3, 0, 0), square(4, 0, 0), square(5, 0, 0), square(6, 0, 0), square(7, 0, 0),
  square(0, 1, 0.5), square(7, 1, 0),
  square(0, 2, 1), square(1, 2, 1), square(4, 2, 0), square(5, 2, 0), square(6, 2, 0), square(7, 2, 0),
];
export const NODE = { start: 0, goal: 7, ledge: 11, landing: 12 } as const;
export const START: Vec3 = [0.5, 0, 0.5];
export const GOAL: Vec3 = [7.5, 0, 0.5];
export const CAPSULE = { radius: 0.25, height: 1.5 } as const;
export const CLIMB = 0.5;

const centre = (node: NavNode): Vec3 => {
  const n = node.polygon.length;
  const sum = node.polygon.reduce<[number, number, number]>((s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0]);
  return [sum[0] / n, sum[1] / n, sum[2] / n];
};
const WALKS: readonly (readonly [number, number])[] = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [0, 8], [8, 10], [10, 11], [7, 9], [9, 15], [14, 15], [13, 14], [12, 13]];
const between = (a: number, b: number, kind: Kind): NavLink => {
  const [p, q] = [centre(NODES[a]!), centre(NODES[b]!)];
  return { a, b, cost: Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), rise: q[1] - p[1], kind };
};
export const DROP: NavLink = between(NODE.ledge, NODE.landing, 'drop');
const walks = WALKS.flatMap(([a, b]) => [between(a, b, 'walk'), between(b, a, 'walk')]);
const fixture = (links: readonly NavLink[]): Graph => ({
  capsule: CAPSULE, climb: CLIMB, slope: 45, cell: 0.125,
  source: createHash('sha256').update('tests/acceptance/3263-redraft-ac4: the bridge world').digest(),
  tags: [], nodes: NODES, links: sorted(links),
});
export const CLEAN: Graph = fixture(walks);
export const TWIN: Graph = fixture([...walks, DROP]);
export const linkFrom = (g: Graph, a: number, b: number): number => g.links.findIndex((link) => link.a === a && link.b === b);

export function reached(g: Graph, from: number, kinds: readonly Kind[], blocked: readonly number[] = []): Set<number> {
  const seen = new Set<number>(blocked.includes(from) ? [] : [from]);
  const queue = [...seen];
  for (let q = 0; q < queue.length; q++) {
    for (const link of g.links) {
      if (link.a !== queue[q] || !kinds.includes(link.kind) || blocked.includes(link.b) || seen.has(link.b)) continue;
      seen.add(link.b);
      queue.push(link.b);
    }
  }
  return seen;
}
export const joined = (g: Graph, kinds: readonly Kind[], blocked: readonly number[] = []): boolean => reached(g, NODE.start, kinds, blocked).has(NODE.goal);

type Axis = 0 | 1 | 2;
const AXES: readonly Axis[] = [0, 1, 2];
const ACROSS: readonly Axis[] = [0, 2];
const lo = (box: Box, axis: Axis): number => box.pos[axis] - box.half[axis];
const hi = (box: Box, axis: Axis): number => box.pos[axis] + box.half[axis];
const span = (node: NavNode, axis: Axis): [number, number] => [Math.min(...node.polygon.map((v) => v[axis])), Math.max(...node.polygon.map((v) => v[axis]))];
const holds = (box: Box, p: Vec3, axes: readonly Axis[] = AXES, grown = 0): boolean => axes.every((axis) => p[axis] >= lo(box, axis) - grown && p[axis] <= hi(box, axis) + grown);
const level = (node: NavNode, box: Box, above = 0): boolean => node.floor >= lo(box, 1) && node.floor <= hi(box, 1) + above;

export const READINGS: Readonly<Record<string, (node: NavNode, box: Box) => boolean>> = {
  'its floor point in the box, the faces counted': (node, box) => holds(box, centre(node)),
  'its floor point on the box\'s top face': (node, box) => holds(box, centre(node), ACROSS) && node.floor === hi(box, 1),
  'its floor point over the box in plan, at any height': (node, box) => holds(box, centre(node), ACROSS),
  'its floor point in the box grown by the capsule\'s radius across and the climb up': (node, box) => holds(box, centre(node), ACROSS, CAPSULE.radius) && level(node, box, CLIMB),
  'each of its vertices in the box, the faces counted': (node, box) => node.polygon.every((v) => holds(box, v)),
  'one of its vertices in the box, the faces counted': (node, box) => node.polygon.some((v) => holds(box, v)),
  'its footprint over the box\'s by more than an edge, its floor in the box\'s height': (node, box) => level(node, box) && ACROSS.every((axis) => span(node, axis)[1] > lo(box, axis) && span(node, axis)[0] < hi(box, axis)),
  'its footprint within the box\'s and off its faces, its floor in the box\'s height': (node, box) => level(node, box) && ACROSS.every((axis) => span(node, axis)[0] > lo(box, axis) && span(node, axis)[1] < hi(box, axis)),
};
export const inside = (item: string, reading: string): number[] => NODES.flatMap((node, i) => (READINGS[reading]!(node, BOXES[item]!) ? [i] : []));

const STANDS = 'its floor point on the box\'s top face';
export const DECK: readonly number[] = inside(BRIDGE, STANDS);
export const ABUTMENTS: readonly number[] = [...new Set(CLEAN.links.filter((link) => DECK.includes(link.a) && !DECK.includes(link.b)).map((link) => link.b))].sort((p, q) => p - q);

function closings(): number[][] {
  const near = [...DECK, ...ABUTMENTS];
  const all: number[][] = [];
  for (let mask = 1; mask < 2 ** near.length; mask++) {
    const closed = near.filter((_, bit) => mask & (2 ** bit));
    if (closed.some((n) => DECK.includes(n))) all.push(closed);
  }
  return all;
}

const under = (point: Vec3): number[] => NODES.flatMap((node, i) => (
  ACROSS.every((axis) => point[axis] >= span(node, axis)[0] - CAPSULE.radius && point[axis] <= span(node, axis)[1] + CAPSULE.radius) && Math.abs(point[1] - node.floor) <= CLIMB ? [i] : []
));
const edgeShared = (a: NavNode, b: NavNode): boolean => {
  const [ax, az, bx, bz] = [span(a, 0), span(a, 2), span(b, 0), span(b, 2)];
  const abuts = (p: [number, number], q: [number, number]): boolean => p[1] === q[0] || q[1] === p[0];
  const along = (p: [number, number], q: [number, number]): boolean => p[0] === q[0] && p[1] === q[1];
  return (abuts(ax, bx) && along(az, bz)) || (abuts(az, bz) && along(ax, bx));
};

export function fixtureFacts(registered: readonly string[]): string[] {
  const faults: string[] = [];
  const say = (held: boolean, fault: string): void => { if (!held) faults.push(fault); };
  const list = (nodes: readonly number[]): string => nodes.join(' ') || 'none';

  say(registered.includes(sha256(graphBytes(REGISTERED_LEVEL))), `this suite's writer gives the layout's own fixture level as ${sha256(graphBytes(REGISTERED_LEVEL))}, which is none of the fixtures ${LAYOUT}'s validator admits (${registered.join(' ') || 'none listed'})`);

  NODES.forEach((node, i) => {
    const on = Object.keys(BOXES).filter((id) => READINGS[STANDS]!(node, BOXES[id]!));
    say(on.length === 1, `node ${i} stands on ${on.join(' and ') || 'no body'} of the world, not on one`);
  });
  say(String(DECK) === String([2, 3, 4, 5]) && String(ABUTMENTS) === String([1, 6]), `the nodes on the bridge are ${list(DECK)} and those beside it ${list(ABUTMENTS)}, not the drawn 2 3 4 5 and 1 6`);
  say(String(under(START)) === String([NODE.start]), `the start lies on the nodes ${list(under(START))} within the capsule's radius across and the climb up, not on node ${NODE.start} alone`);
  say(String(under(GOAL)) === String([NODE.goal]), `the goal lies on the nodes ${list(under(GOAL))} within the capsule's radius across and the climb up, not on node ${NODE.goal} alone`);

  for (const link of CLEAN.links) {
    const name = `the link from node ${link.a} to node ${link.b}`;
    say(link.kind === 'walk' && Math.abs(link.rise) <= CLIMB && edgeShared(NODES[link.a]!, NODES[link.b]!), `${name} isn't a walk link between two nodes that share an edge, within the climb`);
    say(linkFrom(CLEAN, link.b, link.a) >= 0, `${name} has no walk link back`);
  }
  const extra = TWIN.links.filter((link) => linkFrom(CLEAN, link.a, link.b) < 0);
  say(TWIN.links.length === CLEAN.links.length + 1 && extra.length === 1 && extra[0] === DROP && TWIN.nodes === CLEAN.nodes, 'the twin\'s graph doesn\'t differ from the bridge world\'s by one link');
  say(DROP.kind === 'drop' && DROP.a === NODE.ledge && DROP.b === NODE.landing && DROP.rise < -CLIMB && linkFrom(TWIN, DROP.b, DROP.a) < 0, 'the twin\'s one more link isn\'t a drop link down from the ledge by more than the climb, one way');
  say(!DECK.includes(DROP.b) && !ABUTMENTS.includes(DROP.b) && !reached(CLEAN, NODE.start, ['walk'], DECK).has(DROP.b) && reached(CLEAN, DROP.b, ['walk'], DECK).has(NODE.goal), 'the drop link doesn\'t land past the bridge: on the goal\'s side of the gap, off the bridge');
  say(reached(CLEAN, NODE.start, ['walk'], DECK).has(DROP.a), 'the ledge the drop link leaves isn\'t on the start\'s side of the gap');

  for (const [reading] of Object.entries(READINGS)) {
    const held = inside(BRIDGE, reading);
    say(held.some((n) => DECK.includes(n)) && held.every((n) => DECK.includes(n) || ABUTMENTS.includes(n)), `by "${reading}", the nodes inside the bridge are ${list(held)}: not one on it at least and none but those on it and beside it`);
    say(inside(POST, reading).length === 0, `by "${reading}", the nodes inside the post are ${list(inside(POST, reading))}, not none`);
  }

  say(joined(CLEAN, DEFAULT_KINDS), 'the bridge world\'s pair isn\'t joined');
  say(joined(TWIN, DEFAULT_KINDS), 'the twin\'s pair isn\'t joined');
  say(joined(TWIN, ['walk']), 'the twin\'s pair isn\'t joined over walk links');
  say(String([...reached(TWIN, NODE.start, ['drop'])]) === String([NODE.start]), 'over drop links alone the twin\'s search leaves the start');
  for (const closed of closings()) {
    const which = `the nodes ${list(closed)} blocked`;
    say(!joined(CLEAN, DEFAULT_KINDS, closed), `the bridge world's pair is joined with ${which}`);
    say(joined(TWIN, DEFAULT_KINDS, closed), `the twin's pair isn't joined with ${which}`);
    say(!joined(TWIN, ['walk'], closed), `the twin's pair is joined over walk links with ${which}`);
  }
  return faults;
}
