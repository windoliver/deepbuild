import { rng } from '../213/helpers.ts';
import { linkOf, moduleOf, offsets, type Plant, type Use } from './helpers.ts';
import { senseProgram, senseWrites, type SenseForm, type SenseFrame } from './programs.ts';
import { boxWorld, column, runLogic, showDoc, worldHandle, FAR_POST, type Ran, type ShowItem } from './scenes.ts';
import { SIGHT, WALL, nearAnEdge, seenSteps, type Box, type V3 } from './sight.ts';

export const EYE: V3 = [0, 1, 0];
export const FACING: V3 = [1, 0, 0];
export const FORM: SenseForm = { radius: SIGHT.radius, lose: SIGHT.lose, halfAngle: SIGHT.halfAngle, maxAge: 180, groups: 0xffffffff, eyeHeight: 0 };

export const oneOnOne = (targets: V3[][]): SenseFrame[] => targets.map((ts) => ({ agents: [{ pos: EYE, facing: FACING }], targets: ts }));

export function walkPath(): V3[] {
  const out: V3[] = [];
  for (let k = 0; k <= 720; k++) out.push([k <= 360 ? 14.005 - k / 60 : 8.005 + (k - 360) / 60, 1, 0]);
  return out;
}
export const TRIPS = 8;
export function pacePath(): V3[] {
  const out: V3[] = [];
  for (let k = 0; k <= 120 * TRIPS; k++) {
    const d = k % 120;
    out.push([d <= 60 ? 10.5037 - d / 60 : 9.5037 + (d - 60) / 60, 1, 0]);
  }
  return out;
}

export interface Layout { x: number; z: number; walk: V3[]; still: V3 }
export function wallLayouts(count: number): Layout[] {
  const next = rng(1805);
  const out: Layout[] = [];
  while (out.length < count) {
    const x = 6 + 1.5 * next(), z = 3 + 2 * next();
    const n = Math.ceil(2 * z * 60);
    const walk: V3[] = Array.from({ length: n + 1 }, (_, k) => [x, 1, -z + (2 * z * k) / n] as V3);
    if (walk.some((p) => nearAnEdge([WALL], EYE, p))) continue;
    out.push({ x, z, walk, still: [x, 1, 0] });
  }
  return out;
}
export const expectedSeen = (path: V3[], boxes: Box[]): boolean[] => seenSteps(path.map((target) => ({ eye: EYE, facing: FACING, target })), boxes);

export interface SenseRun { ran: Ran; item: (id: string, name: string) => number[][] }
export function senseRun(bin: string, evidence: string, boxes: Box[], items: Record<string, { frames: SenseFrame[]; cap: number; plant?: Plant; requests?: boolean }>, steps: number, what: string, allowTraps = false): SenseRun {
  const w = boxWorld(boxes.length ? boxes : [FAR_POST]);
  const world = worldHandle(bin, evidence, w);
  const shown: Record<string, ShowItem> = {};
  for (const [id, it] of Object.entries(items)) {
    const n = it.frames[0]!.agents.length, m = it.frames[0]!.targets.length;
    const writes = senseWrites(n, m, it.cap, !!it.requests);
    const use: Use = it.plant ?? 'sense';
    const program = senseProgram({ world, cap: it.cap, form: FORM, frames: it.frames, requests: !!it.requests }, moduleOf(use), offsets(writes));
    shown[id] = { program, writes, links: [linkOf(use)], cap: it.cap };
  }
  const ran = runLogic(bin, evidence, showDoc(evidence, what, w, shown), steps, what, allowTraps);
  return { ran, item: (id, name) => column(ran, `${id}.${name}`) };
}

export const changes = (xs: boolean[]): number => xs.reduce((n, x, i) => n + (i > 0 && x !== xs[i - 1] ? 1 : 0), 0);
export const seenOf = (r: SenseRun, id: string, pair = 0): boolean[] => r.item(id, 'seen').map((v) => v[pair] === 1);
