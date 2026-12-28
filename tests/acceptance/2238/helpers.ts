import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll } from 'vitest';
import { CARGO_ENV, G, REPO, TIMEOUT, isObject, physicsBin, show, type JsonObject, type JsonValue } from '../191/helpers.ts';

export { BUILD_TIMEOUT, TIMEOUT, kitCall, prebuild, show, type JsonObject } from '../191/helpers.ts';

export const AC = {
  1: '#2238.86a577df', 2: '#2238.f603869a', 3: '#2238.5a7b7837', 4: '#2238.79eeab22', 5: '#2238.fa222645', 6: '#2238.148e73c6',
} as const;

export type Planted =
  | 'seam_separate_colliders' | 'seam_compound_box_parts' | 'seam_edges_untreated'
  | 'seam_up_normal_everywhere' | 'seam_lint_one_body' | 'seam_contacts_name_first_part';

export const KIT = {
  tiles: 'seam_slide_tiles', mesh: 'seam_slide_mesh', heightfield: 'seam_slide_heightfield', raised: 'seam_raised_tile',
} as const;

export const MERGE_BASE = '154fa80ff2f3a2d3e4da22a1136fcfa61812a506';

export interface Asked { what: string; problem: string; replies: JsonObject[] }

function runOn(bin: string, args: string[], calls: JsonObject[], what: string): Asked {
  const run = spawnSync(bin, args, { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  const code = (run.error as NodeJS.ErrnoException | undefined)?.code;
  const no = (problem: string): Asked => ({ what, problem, replies: [] });
  if (code === 'ETIMEDOUT') throw Error(`INCONCLUSIVE: ${what} didn't finish in time`);
  if (run.error && code !== 'EPIPE') throw Error(`BLOCKED: ${what} couldn't be run: ${run.error.message}`);
  const stdout = run.stdout ?? '';
  if (run.status !== 0) return no(`${what} exits ${String(run.status)}, not 0; stdout: ${stdout.trim().slice(0, 600)}; stderr: ${(run.stderr ?? '').trim().slice(-600)}`);
  const lines = stdout.split('\n').filter((l) => l !== '');
  if (lines.length !== calls.length) return no(`${what} wrote ${lines.length} replies to ${calls.length} calls; stdout: ${stdout.slice(0, 600)}`);
  const replies: JsonObject[] = [];
  for (const [i, line] of lines.entries()) {
    let v: JsonValue;
    try { v = JSON.parse(line) as JsonValue; } catch { return no(`${what}: reply ${i} isn't JSON: ${line.slice(0, 300)}`); }
    if (!isObject(v)) return no(`${what}: reply ${i} isn't an object: ${line.slice(0, 300)}`);
    replies.push(v);
  }
  return { what, problem: '', replies };
}

export function ask(calls: JsonObject[], planted?: Planted): Asked {
  const args = planted ? ['--planted', planted] : [];
  return runOn(physicsBin('release'), args, calls, `deep-physics ${args.join(' ')}`.trim());
}

let baseDir = '';
let base: { bin: string; problem: string } | undefined;
const withoutGit = (): NodeJS.ProcessEnv =>
  Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));

export function withBase(): void {
  afterAll(() => { if (baseDir) rmSync(baseDir, { recursive: true, force: true }); baseDir = ''; base = undefined; }, TIMEOUT);
}

function buildBase(): { bin: string; problem: string } {
  baseDir = mkdtempSync(join(tmpdir(), 'deep-2238-base-'));
  const tree = join(baseDir, 'tree');
  const tar = join(baseDir, 'base.tar');
  const bin = join(baseDir, 'deep-physics-base');
  mkdirSync(tree);
  try {
    execFileSync('git', ['archive', '--format=tar', '-o', tar, MERGE_BASE], { cwd: REPO, env: withoutGit() });
    execFileSync('tar', ['-xf', tar, '-C', tree], { env: withoutGit() });
  } catch (e) {
    return { bin, problem: `the merge base ${MERGE_BASE.slice(0, 12)} couldn't be exported: ${(e as Error).message.split('\n')[0] ?? ''}` };
  }
  rmSync(tar, { force: true });
  const env = { ...withoutGit(), ...CARGO_ENV, CARGO_TARGET_DIR: join(baseDir, 'target') };
  const run = spawnSync('sh', [join(REPO, 'scripts', 'lease'), 'cargo', 'build', '--locked', '--release', '-p', 'deep-physics-rapier', '--bin', 'deep-physics'], { cwd: tree, env, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (run.error || run.status !== 0) return { bin, problem: `the merge base's release deep-physics doesn't build: ${run.error?.message ?? (run.stderr ?? '').slice(-2000)}` };
  copyFileSync(join(baseDir, 'target', 'release', 'deep-physics'), bin);
  return { bin, problem: '' };
}

export function askBase(calls: JsonObject[]): Asked {
  base ??= buildBase();
  if (base.problem !== '') throw Error(`BLOCKED: ${base.problem}`);
  return runOn(base.bin, [], calls, `the merge base's deep-physics (${MERGE_BASE.slice(0, 12)})`);
}

export type Vec3 = [number, number, number];
export const RATE = 120;
export const STEPS = 4 * RATE;
export const HALF = 0.25;
export const SPEED = 5;
export const BOX = 'box';
export const FLOOR = 'floor';
export const TILES = 40;

const ice = { friction: 0, restitution: 0, density: 1000 };
function world(shapes: JsonObject, bodies: JsonObject): JsonObject {
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, -G, 0], seed: 2238, mode: 'dynamic',
    capacity: { bodies: 16, shapes: 64, joints: 4, contacts: 512, particles: 0 },
    contact_materials: { ice },
    shapes, bodies,
  };
}
const box = (half: Vec3): JsonObject => ({ kind: 'box', half });
const slider: JsonObject = { kind: 'dynamic', shapes: [{ shape: 'box', contact_material: 'ice' }], pose: { pos: [0, HALF, 0] }, velocity: { linear: [SPEED, 0, 0] } };

export const tileOf = (x: number): number => Math.floor(x) + 1;
export const RAISED_TILE = tileOf(10.5);
export const RAISE = 0.3;

function tileFloor(raised: Record<number, number> = {}): JsonObject {
  const shapes = Array.from({ length: TILES }, (_, i) => ({ shape: 'tile', contact_material: 'ice', offset: { pos: [i - 0.5, raised[i] ?? 0, 0] } }));
  return { kind: 'static', shapes, pose: { pos: [0, -0.1, 0] } };
}

export type Floor = 'tiles' | 'slab' | 'mesh' | 'heightfield';

export function slide(floor: Floor): JsonObject {
  const shapes: JsonObject = { box: box([HALF, HALF, HALF]) };
  let body: JsonObject;
  if (floor === 'tiles') {
    shapes['tile'] = box([0.5, 0.1, 0.5]);
    body = tileFloor();
  } else if (floor === 'slab') {
    shapes['slab'] = box([20, 0.1, 0.5]);
    body = { kind: 'static', shapes: [{ shape: 'slab', contact_material: 'ice', offset: { pos: [19, 0, 0] } }], pose: { pos: [0, -0.1, 0] } };
  } else if (floor === 'mesh') {
    shapes['road'] = flatMesh();
    body = { kind: 'static', shapes: [{ shape: 'road', contact_material: 'ice' }], pose: { pos: [0, 0, 0] } };
  } else {
    shapes['land'] = { kind: 'heightfield', cols: TILES + 1, rows: 3, heights: Array<number>((TILES + 1) * 3).fill(0), scale: [TILES, 1, 2] };
    body = { kind: 'static', shapes: [{ shape: 'land', contact_material: 'ice' }], pose: { pos: [19, 0, 0] } };
  }
  return world(shapes, { [FLOOR]: body, [BOX]: slider });
}

const vertexOf = (i: number, j: number): number => j * (TILES + 1) + i;
export function flatMesh(): JsonObject {
  const vertices: Vec3[] = [];
  for (let j = 0; j <= 2; j += 1) for (let i = 0; i <= TILES; i += 1) vertices.push([i - 1, 0, j - 1]);
  const triangles: number[][] = [];
  for (let j = 0; j < 2; j += 1) {
    for (let i = 0; i < TILES; i += 1) {
      triangles.push([vertexOf(i, j), vertexOf(i, j + 1), vertexOf(i + 1, j)]);
      triangles.push([vertexOf(i + 1, j), vertexOf(i, j + 1), vertexOf(i + 1, j + 1)]);
    }
  }
  return { kind: 'mesh', vertices, triangles };
}

export function raisedTile(): JsonObject {
  return world({ box: box([HALF, HALF, HALF]), tile: box([0.5, 0.1, 0.5]) }, { [FLOOR]: tileFloor({ [RAISED_TILE]: RAISE }), [BOX]: slider });
}

export const BALL = 'ball';
export const DROP_TILE = 16;
export const DROP_X = 15.5;
export const DROP_STEPS = RATE;
export function ballDrop(): JsonObject {
  const ball: JsonObject = { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'ice' }], pose: { pos: [DROP_X, 1.25, 0] } };
  return world({ ball: { kind: 'sphere', radius: 0.25 }, tile: box([0.5, 0.1, 0.5]) }, { [FLOOR]: tileFloor(), [BALL]: ball });
}
export const RAY_DOWN: JsonObject = { ray: { from: [DROP_X, 0.5, 0], dir: [0, -1, 0] } };

export const bake = (w: JsonObject, steps: number, extra: JsonObject = {}): JsonObject => ({ call: 'bake', world: w, steps, ...extra });
export const check = (w: JsonObject): JsonObject => ({ call: 'check', world: w });
export const query = (w: JsonObject, steps: number, store: string, probe: JsonObject): JsonObject =>
  ({ call: 'query', world: w, steps, store, probe, expect: { ids: [FLOOR] }, state: { step: 0 } });

export function scratch(): string {
  const dir = mkdtempSync(join(tmpdir(), 'deep-2238-store-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

export interface State { pos: Vec3; linear: Vec3 }
const triple = (v: JsonValue | undefined): Vec3 | null =>
  (Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x)) ? (v as Vec3) : null);
function refusal(reply: JsonObject): string {
  const issues = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  return issues.length ? issues.map((i) => `${String(i['code'])} at ${String(i['path'])}: ${String(i['what'])}`).join('; ').slice(0, 1200) : show(reply);
}
export function statesOf(reply: JsonObject, id: string, steps: number, what: string): State[] | string {
  if (reply['ok'] !== true) return `${what} isn't baked: ${refusal(reply)}`;
  const series = isObject(reply['bodies']) ? reply['bodies'][id] : undefined;
  if (!Array.isArray(series) || series.length !== steps + 1) return `INCONCLUSIVE: ${what}: the bake doesn't list ${id}'s built state and one for each of ${steps} steps: ${show(reply['bodies']).slice(0, 300)}`;
  const out: State[] = [];
  for (const [k, v] of series.entries()) {
    const s = isObject(v) ? v : {};
    const [pos, linear] = [triple(s['pos']), triple(s['linear'])];
    if (!pos || !linear) return `INCONCLUSIVE: ${what}: bodies.${id}[${k}] isn't {pos, linear}: ${show(v)}`;
    out.push({ pos, linear });
  }
  return out;
}

export interface Row { step: number; kind: string; a: string; b: string; aUse: number | null; bUse: number | null }
export function rowsOf(reply: JsonObject, what: string): Row[] | string {
  if (reply['ok'] !== true) return `${what} isn't baked: ${refusal(reply)}`;
  if (!Array.isArray(reply['occurrences'])) return `INCONCLUSIVE: ${what}: the bake lists no occurrences`;
  return reply['occurrences'].filter(isObject).map((o) => ({
    step: typeof o['step'] === 'number' ? o['step'] : -1, kind: String(o['kind']), a: String(o['a']), b: String(o['b']),
    aUse: typeof o['a_use'] === 'number' ? o['a_use'] : null, bUse: typeof o['b_use'] === 'number' ? o['b_use'] : null,
  }));
}
export const floorUseOf = (r: Row, other: string): number | null | undefined =>
  (r.a === FLOOR && r.b === other ? r.aUse : r.b === FLOOR && r.a === other ? r.bUse : undefined);
const useName = (i: number | null | undefined): string => `${FLOOR}/${i === null || i === undefined ? '?' : i}`;
export const showRow = (r: Row): string => `${r.kind} at step ${r.step} between ${r.a}${r.aUse === null ? '' : `/${r.aUse}`} and ${r.b}${r.bUse === null ? '' : `/${r.bUse}`}`;

type Seg = [[number, number], [number, number]];
function pointToSeg(p: [number, number], s: Seg): number {
  const [[ax, az], [bx, bz]] = s;
  const [dx, dz] = [bx - ax, bz - az];
  const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(p[0] - ax - t * dx, p[1] - az - t * dz);
}
function crosses(s: Seg, u: Seg): boolean {
  const side = (a: [number, number], b: [number, number], c: [number, number]): number => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  return side(s[0], s[1], u[0]) * side(s[0], s[1], u[1]) < 0 && side(u[0], u[1], s[0]) * side(u[0], u[1], s[1]) < 0;
}
const segDistance = (s: Seg, u: Seg): number =>
  (crosses(s, u) ? 0 : Math.min(pointToSeg(s[0], u), pointToSeg(s[1], u), pointToSeg(u[0], s), pointToSeg(u[1], s)));

interface Edge { seg: Seg; uses: [number, number] | null }
function edgesOf(floor: Floor): Edge[] {
  const out: Edge[] = [];
  if (floor === 'tiles') {
    for (let e = 0; e < TILES - 1; e += 1) out.push({ seg: [[e, -0.5], [e, 0.5]], uses: [e, e + 1] });
  } else if (floor === 'mesh' || floor === 'heightfield') {
    for (let i = 1; i < TILES; i += 1) for (let j = 0; j < 2; j += 1) out.push({ seg: [[i - 1, j - 1], [i - 1, j]], uses: null });
    if (floor === 'mesh') for (let i = 0; i < TILES; i += 1) for (let j = 0; j < 2; j += 1) out.push({ seg: [[i - 1, j], [i, j - 1]], uses: null });
  }
  return out;
}
export interface Met { edge: Edge; distance: number }
export function edgeAt(floor: Floor, x: number): Met | null {
  const lead: Seg = [[x + HALF, -HALF], [x + HALF, HALF]];
  let best: Met | null = null;
  for (const edge of edgesOf(floor)) {
    const distance = segDistance(lead, edge.seg);
    if (!best || distance < best.distance) best = { edge, distance };
  }
  return best;
}
const fmt = (n: number): string => `${+n.toFixed(4)}`;
export function edgeName(m: Met | null): string {
  if (!m) return 'no edge';
  const [[ax, az], [bx, bz]] = m.edge.seg;
  const ends = `the edge from (${fmt(ax)}, 0, ${fmt(az)}) to (${fmt(bx)}, 0, ${fmt(bz)})`;
  return m.edge.uses ? `${ends} between shape uses ${useName(m.edge.uses[0])} and ${useName(m.edge.uses[1])}` : ends;
}

export const SPEED_WITHIN = 0.001 * SPEED;
export const HEIGHT_WITHIN = 0.0005;
export const TRAVEL = 20;
export const TRAVEL_WITHIN = 0.005;
export interface Slid { failures: string[]; first: { step: number; met: Met | null } | null; worstSpeed: number; worstHeight: number; moved: number | null }
export function slideRead(reply: JsonObject, reference: JsonObject, floor: Floor, what: string): Slid {
  const s = statesOf(reply, BOX, STEPS, what);
  const r = statesOf(reference, BOX, STEPS, `${what}: the same run over one 40 m box`);
  if (typeof s === 'string' || typeof r === 'string') return { failures: [typeof s === 'string' ? s : String(r)], first: null, worstSpeed: NaN, worstHeight: NaN, moved: null };
  const failures: string[] = [];
  let first: Slid['first'] = null;
  let [worstSpeed, worstHeight, off] = [0, 0, 0];
  for (let k = 0; k <= STEPS; k += 1) {
    const dv = s[k]!.linear[0] - SPEED;
    const dy = s[k]!.pos[1] - r[k]!.pos[1];
    worstSpeed = Math.max(worstSpeed, Math.abs(dv));
    worstHeight = Math.max(worstHeight, Math.abs(dy));
    if (Math.abs(dv) <= SPEED_WITHIN && Math.abs(dy) <= HEIGHT_WITHIN) continue;
    off += 1;
    if (first) continue;
    const met = edgeAt(floor, s[k]!.pos[0]);
    first = { step: k, met };
    failures.push(`step ${k}: ${what}: the box moves ${s[k]!.linear[0].toFixed(5)} m/s along x (5 m/s within 0.1%) with its centre ${(dy * 1000).toFixed(3)} mm from its height over one 40 m box (within 0.5 mm), its centre at x = ${s[k]!.pos[0].toFixed(4)} m, at ${edgeName(met)}`);
  }
  if (off > 1) failures.push(`${what}: ${off} steps in all are off 5 m/s by more than 0.1% or off the 40 m box's height by more than 0.5 mm`);
  const moved = s[STEPS]!.pos[0] - s[0]!.pos[0];
  if (!(Math.abs(moved - TRAVEL) <= TRAVEL_WITHIN)) failures.push(`${what}: at 4 s the box has moved ${moved.toFixed(5)} m, not 20 m within 5 mm`);
  return { failures, first, worstSpeed, worstHeight, moved };
}

export const HIT_STEP = Math.round(((10 - HALF) / SPEED) * RATE);
export const STOP_X = 10 - HALF;
export const PAST_MOST = 0.03;
export interface Stopped { failures: string[]; hit: Row | null; farthest: number; past: number | null }
export function raisedRead(reply: JsonObject, what: string): Stopped {
  const s = statesOf(reply, BOX, STEPS, what);
  const rows = rowsOf(reply, what);
  if (typeof s === 'string' || typeof rows === 'string') return { failures: [typeof s === 'string' ? s : String(rows)], hit: null, farthest: NaN, past: null };
  const failures: string[] = [];
  const hits = rows.filter((r) => r.kind === 'hit' && floorUseOf(r, BOX) === RAISED_TILE);
  const hit = hits.find((r) => Math.abs(r.step - HIT_STEP) <= 1) ?? null;
  if (!hit) failures.push(`${what}: no hit naming the raised tile's shape use ${useName(RAISED_TILE)} is written within one step of step ${HIT_STEP} (1.95 s); hits between box and floor: ${rows.filter((r) => r.kind === 'hit').map(showRow).join('; ').slice(0, 600) || 'none'}`);
  const farthest = Math.max(...s.map((x) => x.pos[0]));
  const k = s.findIndex((x) => x.pos[0] > STOP_X + PAST_MOST);
  if (k >= 0) failures.push(`step ${k}: ${what}: the box's centre is at x = ${s[k]!.pos[0].toFixed(4)} m, more than 0.03 m past 9.75 m`);
  return { failures, hit, farthest, past: k >= 0 ? k : null };
}

export interface Dropped { failures: string[]; row: Row | null }
export function dropRead(reply: JsonObject, what: string): Dropped {
  const rows = rowsOf(reply, what);
  if (typeof rows === 'string') return { failures: [rows], row: null };
  const row = rows.find((r) => r.kind === 'contact_begin' && floorUseOf(r, BALL) !== undefined) ?? null;
  if (!row) return { failures: [`${what}: no contact_begin between ${BALL} and ${FLOOR} is written in ${DROP_STEPS} steps`], row };
  const use = floorUseOf(row, BALL);
  return { failures: use === DROP_TILE ? [] : [`${what}: the occurrence ${showRow(row)} names ${useName(use)}, not the 17th tile's ${useName(DROP_TILE)}`], row };
}

export function rayRead(reply: JsonObject, what: string): { failures: string[]; uses: JsonValue | undefined } {
  const result = isObject(reply['result']) ? reply['result'] : null;
  if (reply['ok'] !== true || reply['verdict'] !== 'PASS' || !result) return { failures: [`${what}: physics.query didn't run its ray to a PASS on ids [floor]: ${show(reply).slice(0, 600)}`], uses: undefined };
  const uses = result['uses'];
  const near = Array.isArray(uses) && isObject(uses[0]) ? uses[0] : null;
  const ok = near !== null && near['body'] === FLOOR && near['index'] === DROP_TILE;
  return { failures: ok ? [] : [`${what}: the ray's result names ${show(uses)} as the shape uses it meets, nearest first, not ${useName(DROP_TILE)} first`], uses };
}

export const SEAM = 'physics.seam';
function issuesOf(reply: JsonObject, what: string): JsonObject[] | string {
  if (reply['ok'] !== true || !Array.isArray(reply['issues'])) return `INCONCLUSIVE: ${what}: the check didn't answer {ok: true, issues}: ${show(reply).slice(0, 300)}`;
  return reply['issues'].filter(isObject);
}
const told = (i: JsonObject): string => `${String(i['code'])} at ${String(i['path'])}: ${String(i['what'])}`;
export function seamsOf(reply: JsonObject, what: string): { failures: string[]; seams: JsonObject[] } {
  const issues = issuesOf(reply, what);
  if (typeof issues === 'string') return { failures: [issues], seams: [] };
  const errors = issues.filter((i) => i['severity'] === 'error').map((i) => `${what} isn't accepted at check: ${told(i)}`);
  return { failures: errors, seams: issues.filter((i) => i['code'] === SEAM) };
}
const sameUse = (v: JsonValue | undefined, body: string, index: number): boolean => isObject(v) && v['body'] === body && v['index'] === index;
const sameEnd = (v: JsonValue | undefined, p: Vec3): boolean => {
  const t = triple(v);
  return t !== null && t.every((x, i) => Math.abs(x - p[i]!) <= 1e-6);
};
export function seamFailures(reply: JsonObject, uses: [[string, number], [string, number]], ends: [Vec3, Vec3], what: string): string[] {
  const { failures, seams } = seamsOf(reply, what);
  if (seams.length !== 1) return [...failures, `${what} raises ${seams.length} ${SEAM} issues, one expected: ${show(seams as JsonValue).slice(0, 600)}`];
  const i = seams[0]!;
  const u = Array.isArray(i['uses']) ? i['uses'] : [];
  const [[ab, ai], [bb, bi]] = uses;
  const usesOk = u.length === 2 && ((sameUse(u[0], ab, ai) && sameUse(u[1], bb, bi)) || (sameUse(u[0], bb, bi) && sameUse(u[1], ab, ai)));
  if (!usesOk) failures.push(`${what}: ${SEAM} names the shape uses ${show(i['uses'])}, not ${ab}/${ai} and ${bb}/${bi}`);
  const e = Array.isArray(i['edge']) ? i['edge'] : [];
  const edgeOk = e.length === 2 && ((sameEnd(e[0], ends[0]) && sameEnd(e[1], ends[1])) || (sameEnd(e[0], ends[1]) && sameEnd(e[1], ends[0])));
  if (!edgeOk) failures.push(`${what}: ${SEAM} names the edge ${show(i['edge'])}, not from (${ends[0].join(', ')}) to (${ends[1].join(', ')})`);
  return failures;
}
export function quietFailures(reply: JsonObject, what: string): string[] {
  const { failures, seams } = seamsOf(reply, what);
  return [...failures, ...seams.map((i) => `${what} raises ${SEAM}: ${show(i).slice(0, 400)}`)];
}

const block: JsonObject = { kind: 'box', half: [0.5, 0.1, 0.5] };
const staticBlock = (x: number, top: number): JsonObject => ({ kind: 'static', shapes: [{ shape: 'block', contact_material: 'ice' }], pose: { pos: [x, top - 0.1, 0] } });
export const LEFT = 'left';
export const RIGHT = 'right';
export const PAIR = 'pair';
export const SEAM_EDGE: [Vec3, Vec3] = [[1, 0, -0.5], [1, 0, 0.5]];
export const twoBodies = (): JsonObject => world({ block }, { [LEFT]: staticBlock(0.5, 0), [RIGHT]: staticBlock(1.5, 0) });
export const oneBody = (): JsonObject => world({ block }, {
  [PAIR]: { kind: 'static', shapes: [0.5, 1.5].map((x) => ({ shape: 'block', contact_material: 'ice', offset: { pos: [x, 0, 0] } })), pose: { pos: [0, -0.1, 0] } },
});
export const steppedTops = (): JsonObject => world({ block }, { [LEFT]: staticBlock(0.5, 0), [RIGHT]: staticBlock(1.5, 0.05) });

export const PLAIN_STEPS = 2 * RATE;
export function plainWorld(): JsonObject {
  const m = { friction: 0.5, restitution: 0.2, density: 1000 };
  const fixed = (shape: string, pos: Vec3, rot?: Vec3): JsonObject => ({ kind: 'static', shapes: [{ shape, contact_material: 'm' }], pose: rot ? { pos, rot } : { pos } });
  const bodies: JsonObject = {
    ground: fixed('ground', [0, -0.1, 0]),
    post: fixed('post', [-3, 0.3, 0]),
    ramp: fixed('ramp', [3, 0.5, -3], [0, 0, 20]),
    crate: { kind: 'dynamic', shapes: [{ shape: 'crate', contact_material: 'm' }], pose: { pos: [0.2, 0.4, 3] }, velocity: { linear: [3, 0, 0] } },
    ball: { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'm' }], pose: { pos: [-3, 2, 0.05] } },
    knobbed: { kind: 'dynamic', shapes: [{ shape: 'crate', contact_material: 'm' }, { shape: 'knob', contact_material: 'm', offset: { pos: [0.25, 0, 0] } }], pose: { pos: [3, 2, -3] } },
  };
  for (let i = 0; i < 4; i += 1) bodies[`tile${i}`] = fixed('tile', [i + 0.5, 0.1, 3]);
  return {
    ...world({ ground: box([10, 0.1, 10]), tile: box([0.5, 0.1, 0.5]), post: { kind: 'sphere', radius: 0.3 }, ramp: box([1, 0.05, 0.5]), crate: box([0.2, 0.2, 0.2]), ball: { kind: 'sphere', radius: 0.15 }, knob: { kind: 'sphere', radius: 0.1 } }, bodies),
    contact_materials: { m },
  };
}

export function hashesOf(reply: JsonObject, what: string): string[] | string {
  if (reply['ok'] !== true) return `${what} isn't baked: ${refusal(reply)}`;
  const h = reply['step_hashes'];
  return Array.isArray(h) && h.every((x) => typeof x === 'string') ? (h as string[]) : `INCONCLUSIVE: ${what}: step_hashes isn't a list of hashes`;
}

export interface KitRow { result: string; step: JsonValue | undefined; what: string; raw: JsonObject }
export function kitRow(report: JsonObject, fixture: string, what: string): KitRow | string {
  if (report['ok'] !== true || !Array.isArray(report['results'])) return `INCONCLUSIVE: ${what}: behavior_kit didn't answer {ok: true, results}: ${show(report).slice(0, 300)}`;
  const rows = report['results'].filter(isObject).filter((r) => r['fixture'] === fixture);
  if (rows.length !== 1) return `${what}: the kit's report holds ${fixture} ${rows.length} times, once expected`;
  const r = rows[0]!;
  return { result: String(r['result']), step: r['step'], what: typeof r['what'] === 'string' ? r['what'] : '', raw: r };
}
export function kitPassFailures(report: JsonObject, fixtures: string[], what: string): string[] {
  return fixtures.flatMap((f) => {
    const r = kitRow(report, f, what);
    if (typeof r === 'string') return [r];
    return r.result === 'pass' ? [] : [`${what}: the kit's ${f} reads ${r.result}, not pass: ${r.what || show(r.raw).slice(0, 400)}`];
  });
}
export function kitFailFailures(report: JsonObject, fixture: string, what: string): string[] {
  const r = kitRow(report, fixture, what);
  if (typeof r === 'string') return [r];
  const out: string[] = [];
  if (r.result !== 'fail') out.push(`${what}: the kit's ${fixture} reads ${r.result}, not fail`);
  if (typeof r.step !== 'number') out.push(`${what}: the kit's failing ${fixture} names no step: ${show(r.raw).slice(0, 400)}`);
  return out;
}
