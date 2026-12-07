import { atFloor, centre, inside, linkName, nodeAt, onTop, type Link, type Nav } from './graph.ts';
import { BLOCKS, BLOCK_NAMES, BOX_3_INDEX, CELL, FACE_PLUS_X, LEDGE, OTHER_HALF, UNDER_SLAB, WALLS, WALL_REACH, footprintOf, type BlockId, type Footprint } from './level.ts';

const FACES = ['+x', '-x', '+z', '-z'] as const;
type Face = (typeof FACES)[number];
function across(g: Nav, l: Link, f: Footprint): Face | null {
  const [upA, upB] = [onTop(g, l.a, f), onTop(g, l.b, f)];
  if (upA === upB) return null;
  const low = upA ? l.b : l.a;
  const p = centre(g, low);
  if (p[0] >= f.x[1]) return '+x';
  if (p[0] <= f.x[0]) return '-x';
  if (p[2] >= f.z[1]) return '+z';
  if (p[2] <= f.z[0]) return '-z';
  return null;
}

export function oneWayFaults(g: Nav): string[] {
  const out: string[] = [];
  const keyed = new Set(g.links.map((l) => `${l.kind} ${l.a} ${l.b}`));
  for (const l of g.links) {
    if (l.kind === 'walk') continue;
    if (keyed.has(`${l.kind} ${l.b} ${l.a}`)) out.push(`${linkName(g, l)} is made both ways`);
    else if (l.kind === 'drop' && !(l.rise < 0)) out.push(`${linkName(g, l)} rises ${l.rise.toFixed(3)} m, so it goes up`);
    else if (l.kind === 'jump' && !(l.rise > 0)) out.push(`${linkName(g, l)} rises ${l.rise.toFixed(3)} m, so it goes down`);
  }
  return out;
}

export function blockFaults(g: Nav): string[] {
  const out: string[] = [];
  const f = (id: BlockId): Footprint => footprintOf(BLOCKS[id]!);
  const between = (id: BlockId) => g.links.map((l) => ({ l, face: across(g, l, f(id)) })).filter((x) => x.face !== null);
  for (const face of FACES) {
    const one = between('block_1').filter((x) => x.face === face);
    if (!one.some((x) => x.l.kind === 'jump' && onTop(g, x.l.b, f('block_1')))) out.push(`${BLOCK_NAMES.block_1}: no jump link up across its ${face} edge`);
    if (!one.some((x) => x.l.kind === 'drop' && onTop(g, x.l.a, f('block_1')))) out.push(`${BLOCK_NAMES.block_1}: no drop link down across its ${face} edge`);
    const mid = between('block_15').filter((x) => x.face === face);
    if (!mid.some((x) => x.l.kind === 'drop' && onTop(g, x.l.a, f('block_15')))) out.push(`${BLOCK_NAMES.block_15}: no drop link down across its ${face} edge`);
  }
  for (const { l } of between('block_15')) if (l.kind !== 'drop' || !onTop(g, l.a, f('block_15'))) out.push(`${BLOCK_NAMES.block_15}: ${linkName(g, l)} crosses its edge, and only drop links down may`);
  for (const { l } of between('block_4')) out.push(`${BLOCK_NAMES.block_4}: ${linkName(g, l)} crosses its edge, and no link may`);
  for (const id of Object.keys(BLOCK_NAMES) as BlockId[]) if (!g.nodes.some((_, i) => onTop(g, i, f(id)))) out.push(`${BLOCK_NAMES[id]}: its top holds no node, so the level shows nothing`);
  return [...out, ...oneWayFaults(g)];
}

const LEDGE_TOP = footprintOf(LEDGE['ledge']!);
const SLAB_TOP = footprintOf(LEDGE['slab']!);
const onLedge = (g: Nav, i: number): boolean => onTop(g, i, LEDGE_TOP);
const onSlab = (g: Nav, i: number): boolean => inside(centre(g, i), SLAB_TOP) && g.nodes[i]!.floor > 1.7 && g.nodes[i]!.floor < 1.95;
export const UNDER = 'a lower-floor cell under the slab';

export function underSlabDrops(g: Nav): string[] {
  return g.links
    .filter((l) => l.kind === 'drop' && onLedge(g, l.a) && atFloor(g, l.b, 0) && inside(centre(g, l.b), UNDER_SLAB))
    .map((l) => `${linkName(g, l)} ends on ${UNDER}`);
}

export function ledgeFaults(g: Nav): string[] {
  const out = underSlabDrops(g);
  const rows = [...new Set(g.nodes.map((n, i) => (onLedge(g, i) && centre(g, i)[2] > OTHER_HALF.z[0] + CELL && centre(g, i)[2] < OTHER_HALF.z[1] - CELL ? n.cell[1] : null)).filter((k): k is number => k !== null))];
  if (!rows.length) out.push('the ledge holds no node along its other half, so the level shows nothing');
  for (const row of rows) {
    const dropped = g.links.some((l) => l.kind === 'drop' && onLedge(g, l.a) && g.nodes[l.a]!.cell[1] === row && atFloor(g, l.b, 0) && centre(g, l.b)[0] > LEDGE_TOP.x[1]);
    if (!dropped) out.push(`no drop link from the ledge's row at z ${((row + 0.5) * CELL).toFixed(3)} reaches the lower floor along the other half`);
  }
  const walks = g.links.filter((l) => l.kind === 'walk');
  if (!walks.some((l) => onLedge(g, l.a) && onSlab(g, l.b))) out.push('no walk link joins the ledge to the slab\'s top');
  if (!walks.some((l) => onSlab(g, l.a) && onLedge(g, l.b))) out.push('no walk link joins the slab\'s top to the ledge');
  return [...out, ...oneWayFaults(g)];
}

const BOX_3 = footprintOf(WALLS['box_3']!);
const BOX_6 = footprintOf(WALLS['box_6']!);
const BOX_3_UNNAMED = footprintOf(WALLS['box_3_unnamed']!);
const facingPlusX = (g: Nav, i: number, slack: number): boolean => {
  const c = centre(g, i);
  return atFloor(g, i, 0) && c[0] > BOX_3.x[1] && c[0] - BOX_3.x[1] <= WALL_REACH + slack && c[2] > BOX_3.z[0] && c[2] < BOX_3.z[1];
};

export function nearestTop(g: Nav, from: number, f: Footprint): number[] {
  const c = centre(g, from);
  const tops = g.nodes.map((_, i) => i).filter((i) => onTop(g, i, f));
  const d = (i: number) => (centre(g, i)[0] - c[0]) ** 2 + (centre(g, i)[2] - c[2]) ** 2;
  const best = Math.min(...tops.map(d));
  return tops.filter((i) => d(i) <= best + 1e-9);
}

export function wallFaults(g: Nav): string[] {
  const out: string[] = [];
  const walls = g.links.filter((l) => l.kind === 'wall');
  const required = g.nodes.map((_, i) => i).filter((i) => facingPlusX(g, i, -CELL / 2));
  if (!required.length) out.push('no floor node faces the 3 m box\'s +x face within reach, so the level shows nothing');
  for (const i of required) {
    const want = nearestTop(g, i, BOX_3);
    if (!walls.some((l) => l.a === i && want.includes(l.b))) out.push(`the floor node ${i} ${JSON.stringify(centre(g, i))} facing the 3 m box's +x face has no wall link to the nearest node on its top, one of ${JSON.stringify(want)}`);
  }
  for (const l of walls.filter((x) => facingPlusX(g, x.a, CELL / 2) && onTop(g, x.b, BOX_3))) {
    if (l.face !== FACE_PLUS_X || l.shape !== BOX_3_INDEX) out.push(`${linkName(g, l)} names box ${l.shape} and face ${l.face}, not the 3 m box (${BOX_3_INDEX} in wall.on) and +x (${FACE_PLUS_X})`);
  }
  for (const l of walls) {
    if (onTop(g, l.b, BOX_6)) out.push(`${linkName(g, l)} climbs the 6 m box, past wall.rise`);
    if (onTop(g, l.b, BOX_3_UNNAMED)) out.push(`${linkName(g, l)} climbs the 3 m box that wall.on doesn't name`);
    if (l.rise <= 0) out.push(`${linkName(g, l)} rises ${l.rise.toFixed(3)} m, so it goes down`);
  }
  return [...out, ...oneWayFaults(g)];
}

export function wallLinkAt(g: Nav, foot: [number, number, number], top: [number, number, number]): number {
  const [a, b] = [nodeAt(g, foot), nodeAt(g, top)];
  const i = g.links.findIndex((l) => l.kind === 'wall' && l.a === a && l.b === b);
  if (i < 0) throw Error(`no wall link joins ${JSON.stringify(foot)} to ${JSON.stringify(top)}`);
  return i;
}
