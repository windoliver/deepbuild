export type P2 = [number, number];
export type P3 = [number, number, number];
export type FoldKind = 'valley' | 'mountain';
export interface Fold { line: [P2, P2]; kind: FoldKind }
export interface Tab { path: P2[]; to: string; line: [P2, P2] }
export interface ParallelFold { kind: 'parallel'; cornerLeft: number; cornerRight: number; leftReach: number; rightReach: number }
export interface VFold { kind: 'v'; apexY: number; opens: 1 | -1; halfAngle: number }
export type Mechanism = ParallelFold | VFold;
export interface Card { id: string; outline: P2[]; folds: Fold[]; tabs: Tab[]; mechanism: Mechanism; parts: P2[][]; caliper?: number }
export interface Reach { left: number; right: number; along: number }
export interface Frame { origin: P3; left: P3; right: P3; down: P3 }

export const radians = (degrees: number): number => (degrees * Math.PI) / 180;
export const add = (a: P3, b: P3): P3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: P3, k: number): P3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: P3, b: P3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a: P3): number => Math.sqrt(dot(a, a));
export const distance = (a: P3, b: P3): number => length(sub(a, b));
export function distanceToSpan(p: P3, a: P3, b: P3): number {
  const span = sub(b, a);
  const t = dot(span, span) === 0 ? 0 : Math.max(0, Math.min(1, dot(sub(p, a), span) / dot(span, span)));
  return distance(p, add(a, scale(span, t)));
}

function parallelReach(fold: ParallelFold, gutterX: number, [x, y]: P2): Reach {
  const cornerX = gutterX + fold.cornerRight - fold.cornerLeft;
  const leftHinge = cornerX - fold.leftReach;
  const peak = leftHinge + fold.rightReach;
  const rightHinge = cornerX + fold.rightReach;
  if (x <= leftHinge) return { left: fold.cornerLeft + (cornerX - x), right: fold.cornerRight, along: y };
  if (x <= peak) return { left: fold.cornerLeft + fold.leftReach, right: fold.cornerRight + (x - leftHinge), along: y };
  if (x <= rightHinge) return { left: fold.cornerLeft + (rightHinge - x), right: fold.cornerRight + fold.rightReach, along: y };
  return { left: fold.cornerLeft, right: fold.cornerRight + (x - cornerX), along: y };
}

function vReach(fold: VFold, gutterX: number, [x, y]: P2, angle: number): Reach {
  const across = x - gutterX;
  const ahead = fold.opens * (y - fold.apexY);
  const radius = Math.hypot(across, ahead);
  const fromCrease = Math.atan2(Math.abs(across), ahead);
  if (fromCrease >= fold.halfAngle) return across < 0 ? { left: -across, right: 0, along: y } : { left: 0, right: across, along: y };
  const slope = Math.tan(fold.halfAngle);
  const closing = Math.cos(radians(angle) / 2);
  const lean = slope * closing;
  const creaseAhead = (1 - lean * lean) / (1 + lean * lean);
  const creaseOnEachPage = slope / (1 + lean * lean);
  const onCrease = Math.sin(fold.halfAngle - fromCrease) / Math.sin(fold.halfAngle);
  const onHinge = Math.sin(fromCrease) / Math.sin(fold.halfAngle);
  const near = radius * (onCrease * creaseOnEachPage + onHinge * Math.sin(fold.halfAngle));
  const far = radius * onCrease * creaseOnEachPage;
  const along = fold.apexY + fold.opens * radius * (onCrease * creaseAhead + onHinge * Math.cos(fold.halfAngle));
  return across < 0 ? { left: near, right: far, along } : { left: far, right: near, along };
}

export const reachOf = (mechanism: Mechanism, gutterX: number, point: P2, angle: number): Reach =>
  (mechanism.kind === 'parallel' ? parallelReach(mechanism, gutterX, point) : vReach(mechanism, gutterX, point, angle));

export const placed = (frame: Frame, reach: Reach): P3 =>
  add(add(frame.origin, scale(frame.left, reach.left)), add(scale(frame.right, reach.right), scale(frame.down, reach.along)));

export function ownFrame(angle: number): Frame {
  const half = radians(angle) / 2;
  return { origin: [0, 0, 0], left: [-Math.sin(half), 0, Math.cos(half)], right: [Math.sin(half), 0, Math.cos(half)], down: [0, 1, 0] };
}

export const closedFormCorners = (card: Card, gutterX: number, angle: number, frame: Frame = ownFrame(angle)): P3[] =>
  card.outline.map((corner) => placed(frame, reachOf(card.mechanism, gutterX, corner, angle)));

export const turnedAboutTheGutter = (card: Card, gutterX: number, angle: number, frame: Frame = ownFrame(angle)): P3[] =>
  card.outline.map(([x, y]) => placed(frame, x < gutterX ? { left: gutterX - x, right: 0, along: y } : { left: 0, right: x - gutterX, along: y }));

export function stickOutWhenClosed(card: Card, [spreadWidth, spreadHeight]: [number, number]): number {
  const pageWidth = spreadWidth / 2;
  return Math.max(0, ...card.outline.map((corner) => {
    const reach = reachOf(card.mechanism, pageWidth, corner, 0);
    return Math.max(reach.left + reach.right - pageWidth, -reach.along, reach.along - spreadHeight);
  }));
}

type Triangle = [P3, P3, P3];
function trianglesOf(card: Card, gutterX: number, angle: number): Triangle[] {
  const frame = ownFrame(angle);
  return card.parts.flatMap((part) => {
    const at = part.map((corner) => placed(frame, reachOf(card.mechanism, gutterX, corner, angle)));
    return at.slice(1, -1).map((_, k): Triangle => [at[0]!, at[k + 1]!, at[k + 2]!]);
  });
}

function pierces(from: P3, to: P3, [a, b, c]: Triangle, margin: number): boolean {
  const along = sub(to, from);
  const ab = sub(b, a);
  const ac = sub(c, a);
  const normal = cross(ab, ac);
  const area = length(normal);
  if (area < 1e-9) return false;
  const facing = dot(normal, along) / area;
  if (Math.abs(facing) < 1e-9) return false;
  const t = dot(normal, sub(a, from)) / area / facing;
  const reach = length(along);
  if (t * reach < margin || (1 - t) * reach < margin) return false;
  const hit = add(from, scale(along, t));
  const inside = (p: P3, q: P3, r: P3): number => dot(cross(sub(q, p), sub(hit, p)), normal) / area / distance(p, q) * Math.sign(dot(cross(sub(q, p), sub(r, p)), normal));
  return inside(a, b, c) > margin && inside(b, c, a) > margin && inside(c, a, b) > margin;
}

export function passThrough(one: Card, other: Card, gutterX: number, angle: number, margin = 0.02): boolean {
  const first = trianglesOf(one, gutterX, angle);
  const second = trianglesOf(other, gutterX, angle);
  const edgesPierce = (edges: Triangle[], faces: Triangle[]): boolean =>
    edges.some((t) => [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]].some(([p, q]) => faces.some((face) => pierces(p!, q!, face, margin))));
  return edgesPierce(first, second) || edgesPierce(second, first);
}

export function anglesWhere(holds: (angle: number) => boolean, from: number, to: number, step: number): [number, number][] {
  const found: [number, number][] = [];
  const count = Math.round((to - from) / step);
  for (let k = 0; k <= count; k++) {
    const angle = from + k * step;
    if (!holds(angle)) continue;
    const last = found[found.length - 1];
    if (last && angle - last[1] < step * 1.5) last[1] = angle;
    else found.push([angle, angle]);
  }
  return found;
}
