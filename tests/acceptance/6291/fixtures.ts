import { createHash } from 'node:crypto';
import type { Draw, JsonObject, Shot, Size } from './helpers.ts';

type V3 = [number, number, number];
type Pixel = [number, number];
type Segment = [Pixel, Pixel];
interface Cam { position: V3; target: V3; fov: number }

export const SIZE: Size = [320, 180];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
const radians = (deg: number): number => (deg * Math.PI) / 180;

function project(cam: Cam, p: V3): Pixel {
  const ahead = unit(sub(cam.target, cam.position)); const right = unit(cross(ahead, [0, 1, 0])); const up = cross(right, ahead);
  const focal = Math.max(...SIZE) / 2 / Math.tan(radians(cam.fov) / 2);
  const d = sub(p, cam.position); const z = dot(d, ahead);
  return [SIZE[0] / 2 + (focal * dot(d, right)) / z, SIZE[1] / 2 - (focal * dot(d, up)) / z];
}
const centreOf = (x: number, y: number): Pixel => [x + 0.5, y + 0.5];
function awayFrom([px, py]: Pixel, [[ax, ay], [bx, by]]: Segment): number {
  const [dx, dy] = [bx - ax, by - ay];
  const k = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - k * dx, py - ay - k * dy);
}
const nearest = (at: Pixel, edges: readonly Segment[]): number => Math.min(...edges.map((e) => awayFrom(at, e)));
const ring = (points: readonly Pixel[]): Segment[] => points.map((p, i) => [p, points[(i + 1) % points.length]!]);
const turn = ([ax, ay]: Pixel, [bx, by]: Pixel, [cx, cy]: Pixel): number => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
function hullOf(points: readonly Pixel[]): Pixel[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (order: readonly Pixel[]): Pixel[] => {
    const kept: Pixel[] = [];
    for (const p of order) { while (kept.length > 1 && turn(kept.at(-2)!, kept.at(-1)!, p) <= 0) kept.pop(); kept.push(p); }
    return kept.slice(0, -1);
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}
function inside(at: Pixel, hull: readonly Pixel[]): boolean {
  const turns = ring(hull).map(([a, b]) => Math.sign(turn(a, b, at)));
  return turns.every((s) => s >= 0) || turns.every((s) => s <= 0);
}

const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
export const LOOK: JsonObject = {
  id: 'look-6291', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #6291 acceptance look whose linear target holds the scene\'s own values.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', white: '#ffffff' }, roles: { ground: 'white', ink: 'graphite', muted: 'slate' }, themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  status: STATUS, status_treatment: { core_min_px: 4, glyph: GLYPHS }, min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
  tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ao: 'none', ground_3d: { kind: 'none' },
};

function sceneOf(id: string, title: string, cam: Cam, items: Record<string, JsonObject>): JsonObject {
  const all: Record<string, JsonObject> = { cam: { kind: 'camera@1', params: { projection: 'perspective', position: cam.position, target: cam.target, fov: cam.fov, near: 0.1, far: 1000 } }, ...items };
  return {
    format: 1, id, profile: 'scene', title, description: `${title}: a #6291 acceptance fixture.`, size: SIZE, camera: 'cam', seed: 6291, transport: { span: '4s' },
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' }, layers: { main: { writer: 'agent:sess-alpha', title: 'main', order: 'a0' } },
    items: Object.fromEntries(Object.entries(all).map(([key, item], k) => [key, { id: key, name: key, order: `a${String(k).padStart(3, '0')}`, layer: 'main', ...item }])),
  };
}
const paint = (color: V3): JsonObject => ({ kind: 'material@1', params: { base_color: [...color, 1], metallic: 0, roughness: 1 } });
const sky = (shade: number, ambient: number): JsonObject => ({
  kind: 'sky@1', params: { top: [shade, shade, shade, 1], low: [shade, shade, shade, 1], ambient_top: [ambient, ambient, ambient], ambient_low: [ambient, ambient, ambient] },
});
interface Block { size: V3; pos: V3; rot: V3 }
const block = (b: Block, material: string): JsonObject => ({ kind: 'mark.box@1', params: { size: b.size }, at: { pos: b.pos, rot: b.rot }, material });
interface Sheet { size: [number, number]; pos: V3; yaw: number }
const sheet = (s: Sheet, cells: number, material: string): JsonObject => ({ kind: 'plate@1', params: { grid: [cells, cells], size: s.size }, at: { pos: s.pos, rot: [0, s.yaw, 0] }, material });
const yawed = ([x, y, z]: V3, deg: number): V3 => { const [c, s] = [Math.cos(radians(deg)), Math.sin(radians(deg))]; return [c * x + s * z, y, c * z - s * x]; };
const rolled = ([x, y, z]: V3, deg: number): V3 => { const [c, s] = [Math.cos(radians(deg)), Math.sin(radians(deg))]; return [c * x - s * y, s * x + c * y, z]; };
const placed = (p: V3, b: Block): V3 => { const q = yawed(rolled(p, b.rot[2]), b.rot[1]); return [q[0] + b.pos[0], q[1] + b.pos[1], q[2] + b.pos[2]]; };
const SIDES: readonly [number, number][] = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
const levelOf = (b: Block, y: number): V3[] => SIDES.map(([x, z]) => placed([x * b.size[0], y, z * b.size[2]], b));

export type Surface = 'still' | 'waves';
const DISTORT = 16;
const REACH: Record<Surface, number> = { still: 0, waves: DISTORT };
const WAVE_HEIGHT: Record<Surface, number> = { still: 0, waves: 0.03 };
const SURFACES: Record<Surface, JsonObject> = {
  still: { waves: [{ direction: 0, length: 10, amplitude: 0, steepness: 0 }], ripples: { strength: 0 }, rain: 0 },
  waves: { waves: [{ direction: 30, length: 2.5, amplitude: 0.02, steepness: 0.5 }, { direction: 110, length: 1.4, amplitude: 0.01, steepness: 0.5 }], ripples: { scale: 0.5, strength: 0.3 }, rain: 0 },
};
const water = (surface: Surface, color: V3, depth: number, more: JsonObject = {}): JsonObject =>
  ({ kind: 'material@1', params: { roughness: 0, water: { ...SURFACES[surface], distort: DISTORT, absorption: { color, depth }, ...more } } });
const pond = sheet({ size: [14, 14], pos: [0, 0, 0], yaw: 0 }, 160, 'pond_water');
const groundAt = (y: number): JsonObject => sheet({ size: [40, 40], pos: [0, y, 0], yaw: 0 }, 1, 'white');
const white = paint([0.95, 0.95, 0.95]);

const ABOVE: Cam = { position: [0, 4, 4], target: [0, 0, 0], fov: 40 };
const HELD_POST: Block = { size: [0.3, 1.1, 0.3], pos: [0.1, 1, 0.7], rot: [0, 0, 12] };
export const postOverPond = (surface: Surface): JsonObject => sceneOf(`post-${surface}`, 'A dark post in front of a dark pond over a white ground', ABOVE, {
  sky: sky(0, 0.9), white, dark: paint([0.06, 0.06, 0.08]), pond_water: water(surface, [0.02, 0.03, 0.04], 0.15), ground: groundAt(-1), pond, post: block(HELD_POST, 'dark'),
});
const BED: Sheet = { size: [2, 1.3], pos: [0.1, -0.4, 0], yaw: 8 };
export const bedInPond = (surface: Surface): JsonObject => sceneOf(`bed-${surface}`, 'A bed narrower than its pond over a white ground', ABOVE, {
  sky: sky(0, 0.9), white, moss: paint([0.12, 0.3, 0.1]), pond_water: water(surface, [0.01, 0.05, 0.15], 0.8), ground: groundAt(-5), bed: sheet(BED, 1, 'moss'), pond,
});
const LOW: Cam = { position: [0, 2, 3.9], target: [0, 0, 0], fov: 40 };
const STANDING_POST: Block = { size: [0.8, 1.2, 0.8], pos: [0, 0.2, 0], rot: [0, 28, 0] };
export const postInPond = (): JsonObject => sceneOf('standing', 'A dark post that stands in dark water under a light sky', LOW, {
  sky: sky(1, 0.9), white, dark: paint([0.09, 0.09, 0.09]), pond_water: water('still', [0.01, 0.01, 0.01], 0.3), ground: groundAt(-3), pond, post: block(STANDING_POST, 'dark'),
});
const WHOLE: { cam: Cam; post: Block; bed: Sheet; depth: number } = {
  cam: { position: [0, 3.4, 5], target: [0, 0, 0.2], fov: 50 }, post: { size: [0.35, 1, 0.35], pos: [-1.6, 0.1, 0.4], rot: [0, 20, 0] }, bed: { size: [1.6, 1.4], pos: [1.2, -0.5, 0.4], yaw: 10 }, depth: 1.5,
};
export const wholePond = (surface: Surface, depth = WHOLE.depth): JsonObject => sceneOf(`whole-${surface}`, 'A post and a bed in a pond over a white ground under a day sky', WHOLE.cam, {
  sky: { kind: 'sky@1', params: { top: [0.15, 0.3, 0.75, 1], low: [0.9, 0.85, 0.7, 1], ambient_top: [0.4, 0.4, 0.4], ambient_low: [0.2, 0.2, 0.2] } },
  sun: { kind: 'light.sun@1', params: { illuminance: 2, color: [1, 1, 1], shadow: false }, at: { rot: [-50, 30, 0] } },
  white, dark: paint([0.1, 0.05, 0.04]), moss: paint([0.12, 0.3, 0.1]), pond_water: water(surface, [0.05, 0.2, 0.25], depth, surface === 'waves' ? { rain: 40, foam: { threshold: 0.2 } } : {}),
  ground: groundAt(-1.5), bed: sheet(WHOLE.bed, 1, 'moss'), pond, post: block(WHOLE.post, 'dark'),
});

export const drawing = (document: JsonObject, surface: Surface, more: JsonObject = {}): Draw => [document, (doc) =>
  ({ call: 'view3d', doc, look: LOOK, size: SIZE, frames: 1, fps: 30, from: surface === 'waves' ? 30 : 0, capture: 'every', targets: ['final', 'linear'], ...more })];
export const ONE_SAMPLE: JsonObject = { msaa: 1 };

type Holds = (x: number, y: number) => boolean;
const luminance = ([r, g, b]: V3): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const shownAs = (light: readonly number[]): string => `(${light.map((c) => c.toFixed(4)).join(', ')})`;
function pixelsWhere(holds: Holds): Pixel[] {
  const found: Pixel[] = [];
  for (let y = 0; y < SIZE[1]; y++) for (let x = 0; x < SIZE[0]; x++) if (holds(x, y)) found.push([x, y]);
  return found;
}
const apart = ([ax, ay]: Pixel, [bx, by]: Pixel): number => Math.hypot(ax - bx, ay - by);
const HALF_EDGE = 1.5;
const BESIDE = 5;
const MARGIN = 0.005;
interface Lit { at: Pixel; light: V3 }
interface Belt { edge: Lit[]; within: Lit[]; outside: Lit[]; near: (at: Pixel, lit: readonly Lit[]) => Lit[] }
const litOf = (shot: Shot, holds: Holds): Lit[] => pixelsWhere(holds).map((at) => ({ at, light: shot.light(at) }));
function beltOf(shot: Shot, outline: readonly Pixel[], inward: number, outward: number): Belt {
  const edges = ring(outline); const reach = inward + outward + 2 * BESIDE;
  const signed = (x: number, y: number): number => nearest(centreOf(x, y), edges) * (inside(centreOf(x, y), outline) ? -1 : 1);
  return {
    edge: litOf(shot, (x, y) => signed(x, y) >= -inward && signed(x, y) <= outward),
    within: litOf(shot, (x, y) => signed(x, y) < -inward && signed(x, y) >= -inward - BESIDE),
    outside: litOf(shot, (x, y) => signed(x, y) > outward && signed(x, y) <= outward + BESIDE),
    near: (at, lit) => lit.filter((l) => apart(at, l.at) <= reach),
  };
}
const unseen = (what: string, item: readonly Lit[], pondNear: readonly Lit[]): string[] =>
  (Math.min(...item.map((l) => luminance(l.light))) > brightest(pondNear) ? [] : [`${what} doesn't stand out from the water, so the frame shows no edge to judge`]);
const brightest = (lit: readonly Lit[]): number => Math.max(...lit.map((l) => luminance(l.light)));

export function brighterOutline(shot: Shot, surface: Surface): string[] {
  const corners = [-0.5, 0.5].flatMap((k) => levelOf(HELD_POST, k * HELD_POST.size[1])).map((p) => project(ABOVE, p));
  const { edge, within, outside, near } = beltOf(shot, hullOf(corners), HALF_EDGE, HALF_EDGE + REACH[surface]);
  const post = brightest(within);
  return [...unseen('the post', within, outside), ...edge.flatMap(({ at, light }) => {
    const [own, pondBeside] = [luminance(light), brightest(near(at, outside))];
    return own <= Math.max(post, pondBeside) + MARGIN ? [] : [`pixel (${at.join(', ')}) on the post's outline over ${surface} water has luminance ${own.toFixed(4)}, brighter than the post (${post.toFixed(4)}) and the water beside it (${pondBeside.toFixed(4)})`];
  })];
}

export function strayBedEdge(shot: Shot, surface: Surface): string[] {
  const corners = SIDES.map(([x, z]) => { const [px, , pz] = yawed([x * BED.size[0], 0, z * BED.size[1]], BED.yaw); return project(ABOVE, [px + BED.pos[0], BED.pos[1], pz + BED.pos[2]]); });
  const { edge, within, outside, near } = beltOf(shot, corners, HALF_EDGE + REACH[surface], HALF_EDGE + REACH[surface]);
  return [...unseen('the bed', within, outside), ...edge.flatMap(({ at, light: own }) => {
    const lights = near(at, [...within, ...outside]).map((l) => l.light);
    const [low, high] = [Math.min, Math.max].map((end) => [0, 1, 2].map((c) => end(...lights.map((l) => l[c]!)))) as [number[], number[]];
    return own.every((v, c) => v >= low[c]! - MARGIN && v <= high[c]! + MARGIN) ? [] : [`pixel (${at.join(', ')}) on the bed's edge under ${surface} water holds ${shownAs(own)}, not between ${shownAs(low)} and ${shownAs(high)}, the water's colors over the bed and beside it`];
  })];
}

const WATERLINE = 4;
const levelRing = (cam: Cam, post: Block, y: number): Pixel[] => levelOf(post, y - post.pos[1]).map((p) => project(cam, p));
function frontOf(cam: Cam, post: Block): Segment[] {
  const feet = levelOf(post, -post.pos[1]); const centre: V3 = [post.pos[0], 0, post.pos[2]];
  return feet.flatMap((a, i): Segment[] => {
    const b = feet[(i + 1) % feet.length]!; const middle: V3 = [(a[0] + b[0]) / 2, 0, (a[2] + b[2]) / 2];
    return dot(sub(middle, centre), sub(cam.position, middle)) > 0 ? [[project(cam, a), project(cam, b)]] : [];
  });
}
export function brighterWaterline(shot: Shot): string[] {
  const front = frontOf(LOW, STANDING_POST); const top = STANDING_POST.pos[1] + STANDING_POST.size[1] / 2;
  const post = hullOf([...levelRing(LOW, STANDING_POST, top), ...levelRing(LOW, STANDING_POST, 0)]);
  const both = hullOf([...levelRing(LOW, STANDING_POST, top), ...levelRing(LOW, STANDING_POST, -top)]);
  const [left, right] = [Math.min(...front.flat().map(([x]) => x)), Math.max(...front.flat().map(([x]) => x))];
  const fromLine = (x: number, y: number): number => nearest(centreOf(x, y), front) * (inside(centreOf(x, y), post) ? -1 : 1);
  const between: Holds = (x, y) => x + 0.5 >= left + WATERLINE && x + 0.5 <= right - WATERLINE && inside(centreOf(x, y), both);
  const above = litOf(shot, (x, y) => between(x, y) && fromLine(x, y) < -HALF_EDGE && fromLine(x, y) >= -HALF_EDGE - BESIDE);
  const mirrored = litOf(shot, (x, y) => between(x, y) && fromLine(x, y) > WATERLINE && fromLine(x, y) <= WATERLINE + BESIDE);
  const open = litOf(shot, (x, y) => { const d = nearest(centreOf(x, y), ring(both)); return !inside(centreOf(x, y), both) && d > WATERLINE && d <= WATERLINE + 2 * BESIDE; });
  return [...unseen('the post', above, mirrored), ...litOf(shot, (x, y) => between(x, y) && fromLine(x, y) >= -HALF_EDGE && fromLine(x, y) <= WATERLINE).flatMap(({ at, light }) => {
    const near = (l: Lit): boolean => apart(at, l.at) <= WATERLINE + 2 * BESIDE;
    const [own, item, reflection, beside] = [luminance(light), brightest(above.filter(near)), brightest(mirrored.filter(near)), brightest(open.filter((l) => Math.abs(l.at[1] - at[1]) <= HALF_EDGE))];
    return own <= Math.max(item, reflection, beside) + MARGIN ? [] : [`pixel (${at.join(', ')}) on the post's waterline has luminance ${own.toFixed(4)}, brighter than the post (${item.toFixed(4)}), its reflection (${reflection.toFixed(4)}) and the water beside it (${beside.toFixed(4)})`];
  })];
}

const EDGE_ROOM = 3;
const MIRROR_ROOM = 5;
function awayFromEdges(surface: Surface): Holds {
  const { cam, post, bed } = WHOLE; const lift = WAVE_HEIGHT[surface]; const half = post.size[1] / 2;
  const at = (y: number): Pixel[] => levelRing(cam, post, y);
  const [top, foot] = [at(post.pos[1] + half), at(post.pos[1] - half)];
  const bedEdges = ring(SIDES.map(([x, z]) => { const [px, , pz] = yawed([x * bed.size[0], 0, z * bed.size[1]], bed.yaw); return project(cam, [px + bed.pos[0], bed.pos[1], pz + bed.pos[2]]); }));
  const edges = [...ring(top), ...ring(foot), ...top.map((p, i): Segment => [p, foot[i]!]), ...bedEdges];
  const waterlines = [-lift, 0, lift].flatMap((y) => ring(at(y)));
  return (x, y) => nearest(centreOf(x, y), edges) > EDGE_ROOM + REACH[surface] && nearest(centreOf(x, y), waterlines) > MIRROR_ROOM + REACH[surface];
}

const TILE = 20;
interface Tile { corner: Pixel; kept: Pixel[] }
function tilesOf(surface: Surface): Tile[] {
  const kept = pixelsWhere(awayFromEdges(surface));
  return pixelsWhere((x, y) => x % TILE === 0 && y % TILE === 0).map((corner) => ({ corner, kept: kept.filter(([x, y]) => x - (x % TILE) === corner[0] && y - (y % TILE) === corner[1]) })).filter((t) => t.kept.length > 0);
}
export const FRAMES = {
  'still water, four samples': { surface: 'still', more: {} }, 'still water, one sample': { surface: 'still', more: ONE_SAMPLE },
  'waves, four samples': { surface: 'waves', more: {} }, 'waves, one sample': { surface: 'waves', more: ONE_SAMPLE },
} as const satisfies Record<string, { surface: Surface; more: JsonObject }>;
export const clearer = (surface: Surface): JsonObject => wholePond(surface, WHOLE.depth * 1.01);
const hashOf = (shot: Shot, tile: Tile): string => createHash('sha256').update(Buffer.concat(tile.kept.map(shot.bytes))).digest('hex').slice(0, 12);
export const hashesOf = (shot: Shot, surface: Surface): string[] => tilesOf(surface).map((t) => hashOf(shot, t));
export function partedTiles(name: keyof typeof FRAMES, shot: Shot, hashes: readonly string[]): string[] {
  const tiles = tilesOf(FRAMES[name].surface);
  return tiles.flatMap((t, i) => {
    const [own, base] = [hashOf(shot, t), hashes[i]];
    return own === base ? [] : [`${name}: the ${t.kept.length} kept pixels of the ${TILE} px tile at (${t.corner.join(', ')}) hash to ${own}, on the base to ${String(base)}; the first, pixel (${t.kept[0]!.join(', ')}), holds ${shownAs(shot.light(t.kept[0]!))}`];
  });
}
