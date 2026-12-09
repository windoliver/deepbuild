import { execFileSync } from 'node:child_process';
import { REPO, blocked, sha256, type Bake, type JsonObject } from '../190/helpers.ts';
import { SOLIDS } from '../183/level.ts';
import type { V3 } from '../925/graphs.ts';
import { INTERFACE, at, bakeOne, libPack, navlib, nums, offsets, piece, type Assets, type Item, type Link } from '../925/helpers.ts';
import { BLOCKS, blocksLevel, roomsLevel, type Level } from '../925/levels.ts';
import { followProgram, followWrites } from '../925/programs.ts';
import { RUNNER } from '../925/follows.ts';
import { pairsItem, pairsPiece, waysAt } from '../925/runs.ts';

export const AC = { 1: '#5118.fd69fd8f', 2: '#5118.81643a3d' } as const;
export const BASE = '9c0e737eb';
export const SPEED = 4;
export const ARRIVAL = 1;
export const SETTLED = 0.05;
const SAMPLES = 8;
const AXIS = 41;

export interface Box { name: string; half: V3; pos: V3; turn: number }
export interface Walkway { key: string; level: Level; boxes: Box[]; routes: V3[][] }
export interface Lib { module: string; link: Link; packs: JsonObject[]; assets: Assets }

const v3 = (x: unknown): V3 => { const a = x as number[]; return [Number(a[0]), Number(a[1]), Number(a[2])]; };
function roomBoxes(): Box[] {
  return Object.entries(SOLIDS).map(([name, s]) => {
    const rot = s.rot ?? [0, 0, 0];
    if (rot[0] !== 0 || rot[1] !== 0) throw Error(`${name} turns about x or y (${rot.join(', ')}), which this sweep doesn't model`);
    return { name, half: s.half, pos: s.pos, turn: rot[2] };
  });
}
const blockBoxes = (): Box[] => Object.entries(BLOCKS).map(([name, s]) => ({ name, half: v3(s['half']), pos: v3(s['pos']), turn: 0 }));

const made = new Map<string, Promise<Walkway>>();
export function walkway(key: 'rooms' | 'blocks'): Promise<Walkway> {
  const known = made.get(key);
  if (known) return known;
  const p = (async () => {
    const level = key === 'rooms' ? await roomsLevel() : await blocksLevel();
    const n = navlib();
    const item = pairsItem({ graph: level.graph, pairs: level.pairs, module: INTERFACE, kinds: level.kinds, funnel: true });
    const routes = waysAt(bakeOne(pairsPiece(item, [n.ref], [], n.assets), item.steps, `#925's funnelled routes over ${level.name}`), item.n);
    const short = routes.map((r, i) => (r.length >= 2 ? '' : `pair ${i}: ${r.length} waypoints`)).filter(Boolean);
    if (short.length) throw Error(`${level.name}: path and funnel don't route every pair: ${short.join('; ')}`);
    return { key, level, boxes: key === 'rooms' ? roomBoxes() : blockBoxes(), routes };
  })();
  made.set(key, p);
  return p;
}

export function shipped(): Lib {
  const n = navlib();
  return { module: INTERFACE, link: n.ref, packs: [], assets: n.assets };
}
export function arrivalTwin(): Lib {
  const n = navlib();
  let bytes: Buffer;
  try {
    bytes = execFileSync('git', ['show', `${BASE}:packs/navlib-1.0.0/objects/nav_astar.wasm`], { cwd: REPO, maxBuffer: 1 << 26 });
  } catch (e) {
    return blocked(`the planted follow is nav.astar as it stood at ${BASE}, read by git show, which failed: ${(e as Error).message}`);
  }
  const asset = sha256(bytes);
  const name = 'nav_turns_at_arrival@1';
  const { pack, assets } = libPack('turns', name, asset, { ...n.assets, [asset]: bytes.toString('base64') }, false);
  return { module: 'lib:nav_turns_at_arrival', link: { name, asset }, packs: [pack], assets };
}

const len = (r: V3[]): number => r.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - r[i]![0], p[1] - r[i]![1], p[2] - r[i]![2]), 0);
export const walkId = (i: number): string => `walk${i}`;

export interface Tick { step: number; pos: V3; next: number }
export function walk(w: Walkway, lib: Lib): Tick[][] {
  const writes = followWrites(0);
  const at0 = offsets(writes);
  const radius = w.level.graph.radius;
  const items: Record<string, Item> = {};
  w.routes.forEach((route, i) => {
    const unit = { ...RUNNER, at: route[0]!, speed: SPEED, arrival: ARRIVAL, radius };
    items[walkId(i)] = { program: followProgram({ name: `w5118_${w.key}_${i}`, module: lib.module, route, unit, moves: [], probes: [] }, at0), writes, links: [lib.link] };
  });
  const steps = Math.max(...w.routes.map((r) => Math.ceil((len(r) / SPEED) * 60) + 90));
  const b: Bake = bakeOne(piece(items, lib.packs, lib.assets), steps, `${w.routes.length} units following ${w.level.name}'s routes with ${lib.link.name}`);
  return w.routes.map((_, i) => b.steps.map((s) => {
    const a = at(b, walkId(i), s.step);
    const p = nums(a['pos']);
    return { step: s.step, pos: [p[0]!, p[1]!, p[2]!] as V3, next: nums(a['next'])[0]! };
  }));
}

function gap(q: V3, b: Box): number {
  const t = (-b.turn * Math.PI) / 180;
  const [dx, dy, dz] = [q[0] - b.pos[0], q[1] - b.pos[1], q[2] - b.pos[2]];
  const x = Math.cos(t) * dx - Math.sin(t) * dy;
  const y = Math.sin(t) * dx + Math.cos(t) * dy;
  return Math.hypot(Math.max(Math.abs(x) - b.half[0], 0), Math.max(Math.abs(y) - b.half[1], 0), Math.max(Math.abs(dz) - b.half[2], 0));
}

export interface Near { pair: number; step: number; solid: string; clearance: number; at: V3 }
export interface Swept { near: Near[]; swept: number[]; skipped: number[]; unsettled: string[] }
export function sweep(w: Walkway, runs: Tick[][]): Swept {
  const g = w.level.graph;
  const out: Swept = { near: [], swept: [], skipped: [], unsettled: [] };
  runs.forEach((run, pair) => {
    const route = w.routes[pair]!;
    let prev = route[0]!;
    let [swept, skipped] = [0, 0];
    for (const t of run) {
      const j = Math.min(Math.max(t.next, 1), route.length - 1);
      if (Math.abs(route[j]![1] - route[j - 1]![1]) > g.climb + 1e-6) { skipped++; prev = t.pos; continue; }
      swept++;
      let worst: Near | null = null;
      for (let s = 0; s <= SAMPLES; s++) {
        const p = [0, 1, 2].map((k) => prev[k]! + (s / SAMPLES) * (t.pos[k]! - prev[k]!)) as V3;
        const [lo, hi] = [p[1] + g.climb + g.radius, Math.max(p[1] + g.climb + g.radius, p[1] + g.height - g.radius)];
        for (const b of w.boxes) {
          if (Math.hypot(p[0] - b.pos[0], p[2] - b.pos[2]) > Math.hypot(b.half[0], b.half[1], b.half[2]) + g.radius + 0.1) continue;
          let c = Infinity;
          for (let a = 0; a < AXIS; a++) c = Math.min(c, gap([p[0], lo + ((hi - lo) * a) / (AXIS - 1), p[2]], b));
          if (c < g.radius && (!worst || c < worst.clearance)) worst = { pair, step: t.step, solid: b.name, clearance: c, at: p };
        }
      }
      if (worst) out.near.push(worst);
      prev = t.pos;
    }
    out.swept.push(swept);
    out.skipped.push(skipped);
    const last = run[run.length - 1]!;
    const goal = route[route.length - 1]!;
    const off = Math.hypot(last.pos[0] - goal[0], last.pos[1] - goal[1], last.pos[2] - goal[2]);
    if (off > SETTLED) out.unsettled.push(`pair ${pair}: ends ${off.toFixed(3)} m from its goal at step ${last.step}`);
  });
  return out;
}

export function firstPerPair(near: Near[]): string[] {
  const seen = new Set<number>();
  return near.filter((x) => (seen.has(x.pair) ? false : (seen.add(x.pair), true)))
    .map((x) => `pair ${x.pair} at step ${x.step}: centre ${x.clearance.toFixed(3)} m from ${x.solid} at (${x.at.map((v) => v.toFixed(3)).join(', ')})`);
}
