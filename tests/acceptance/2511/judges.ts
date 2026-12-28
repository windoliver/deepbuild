export type V2 = [number, number];
export type V3 = [number, number, number];
export type Rgb = [number, number, number];
export type Quad = [V2, V2, V2, V2];
export type Rect = [number, number, number, number];

export interface Pixels { width: number; height: number; rgba: Uint8Array }
export interface Pinhole { position: V3; target: V3; fov: number; size: [number, number] }
export interface Plane { point: V3; normal: V3 }

export const MASK_EDGE_PX = 1.5;
export const INSIDE_PX = 2;
export const DEPTH_SLACK_M = 0.0002;
export const LEADER_END_PX = 0.5;
export const VIEW_CODES = 1;
export const ROLE_CODES = 3;

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const times = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => times(a, 1 / Math.hypot(a[0], a[1], a[2]));

export const fmt = (x: number, digits = 2): string => (Number.isFinite(x) ? x.toFixed(digits) : String(x));
export const at = (p: readonly number[], digits = 2): string => `(${p.map((v) => fmt(v, digits)).join(', ')})`;
export const rgbOf = (im: Pixels, x: number, y: number): Rgb => { const o = (y * im.width + x) * 4; return [im.rgba[o]!, im.rgba[o + 1]!, im.rgba[o + 2]!]; };
export const codesApart = (a: Rgb, b: Rgb): number => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));

interface Basis { forward: V3; right: V3; up: V3; focal: number; cx: number; cy: number }
function basisOf(c: Pinhole): Basis {
  const forward = unit(sub(c.target, c.position));
  const right = unit(cross(forward, [0, 1, 0]));
  return { forward, right, up: cross(right, forward), focal: Math.max(c.size[0], c.size[1]) / 2 / Math.tan((c.fov * Math.PI) / 360), cx: c.size[0] / 2, cy: c.size[1] / 2 };
}
export function project(c: Pinhole, p: V3): { x: number; y: number; depth: number } {
  const b = basisOf(c);
  const d = sub(p, c.position);
  const depth = dot(d, b.forward);
  return { x: b.cx + (b.focal * dot(d, b.right)) / depth, y: b.cy - (b.focal * dot(d, b.up)) / depth, depth };
}
export const projectQuad = (c: Pinhole, corners: readonly V3[]): Quad => corners.map((p) => { const s = project(c, p); return [s.x, s.y] as V2; }) as Quad;
export const planeThrough = (a: V3, b: V3, c: V3): Plane => ({ point: a, normal: unit(cross(sub(b, a), sub(c, a))) });

export interface DepthRange { at: number; near: number; far: number }
export function planeDepth(c: Pinhole, plane: Plane, sx: number, sy: number, reachPx: number): DepthRange | null {
  const b = basisOf(c);
  const offset = dot(plane.normal, sub(plane.point, c.position));
  if (Math.abs(offset) < 1e-12) return null;
  const ray = add(b.forward, add(times(b.right, (sx - b.cx) / b.focal), times(b.up, -(sy - b.cy) / b.focal)));
  const inverse = dot(plane.normal, ray) / offset;
  const slope = (Math.hypot(dot(plane.normal, b.right), dot(plane.normal, b.up)) / b.focal / Math.abs(offset)) * reachPx;
  if (inverse - slope <= 0) return null;
  return { at: 1 / inverse, near: 1 / (inverse + slope), far: 1 / (inverse - slope) };
}

export function insideQuad(q: readonly V2[], x: number, y: number): { inside: boolean; edge: number } {
  let sign = 0; let inside = true; let edge = Infinity;
  for (let k = 0; k < q.length; k++) {
    const [ax, ay] = q[k]!; const [bx, by] = q[(k + 1) % q.length]!;
    const turn = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    if (turn !== 0) { if (sign === 0) sign = Math.sign(turn); else if (Math.sign(turn) !== sign) inside = false; }
    const length2 = (bx - ax) ** 2 + (by - ay) ** 2;
    const along = length2 === 0 ? 0 : Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length2));
    edge = Math.min(edge, Math.hypot(x - (ax + along * (bx - ax)), y - (ay + along * (by - ay))));
  }
  return { inside, edge };
}
export const quadArea = (q: readonly V2[]): number => Math.abs(q.reduce((sum, [x, y], k) => { const [nx, ny] = q[(k + 1) % q.length]!; return sum + x * ny - nx * y; }, 0)) / 2;
function boundsOf(q: readonly V2[], width: number, height: number, grow: number): Rect {
  const xs = q.map((p) => p[0]); const ys = q.map((p) => p[1]);
  const x0 = Math.max(0, Math.floor(Math.min(...xs) - grow)); const y0 = Math.max(0, Math.floor(Math.min(...ys) - grow));
  return [x0, y0, Math.min(width, Math.ceil(Math.max(...xs) + grow)) - x0, Math.min(height, Math.ceil(Math.max(...ys) + grow)) - y0];
}

export interface MaskReading { failures: string[]; deep: number; shown: number }
export function windowMaskFailures(im: Pixels, window: Quad, isContent: (c: Rgb) => boolean, what: string): MaskReading {
  let outside = 0; let first = ''; let deep = 0; let shown = 0;
  for (let y = 0; y < im.height; y++) for (let x = 0; x < im.width; x++) {
    const c = rgbOf(im, x, y);
    const { inside, edge } = insideQuad(window, x + 0.5, y + 0.5);
    if (isContent(c) && !inside && edge > MASK_EDGE_PX) { outside++; if (!first) first = `(${x}, ${y}) reads ${at(c, 0)}, ${fmt(edge)} px outside`; }
    if (inside && edge >= INSIDE_PX) { deep++; if (isContent(c)) shown++; }
  }
  const failures: string[] = [];
  if (outside) failures.push(`${what}: ${outside} pixels of the content draw outside the window on the plane at the recess depth; first ${first}`);
  if (deep < 2000) failures.push(`${what}: the window at the recess depth covers only ${deep} pixels, where the fixture puts it across thousands`);
  else if (shown < 0.98 * deep) failures.push(`${what}: ${shown} of the ${deep} pixels inside the window at the recess depth show the content, under 98%`);
  return { failures, deep, shown };
}

export interface DepthReading { failures: string[]; judged: number; told: number }
export function planeDepthFailures(depth: Float32Array, size: [number, number], c: Pinhole, region: Quad, plane: Plane, others: readonly Plane[], what: string): DepthReading {
  const [x0, y0, w, h] = boundsOf(region, size[0], size[1], 0);
  let judged = 0; let told = 0; let bad = 0; let first = '';
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
    const { inside, edge } = insideQuad(region, x + 0.5, y + 0.5);
    if (!inside || edge < INSIDE_PX) continue;
    const want = planeDepth(c, plane, x + 0.5, y + 0.5, MASK_EDGE_PX);
    if (!want) continue;
    judged++;
    const lo = want.near - DEPTH_SLACK_M; const hi = want.far + DEPTH_SLACK_M;
    if (others.every((o) => { const d = planeDepth(c, o, x + 0.5, y + 0.5, 0); return d !== null && (d.at < lo || d.at > hi); })) told++;
    const got = depth[y * size[0] + x]!;
    if (!(got >= lo && got <= hi)) { bad++; if (!first) first = `(${x}, ${y}) reads ${fmt(got, 4)} m along the view axis, where the plane lies at ${fmt(want.at, 4)} m (${fmt(lo, 4)} to ${fmt(hi, 4)} within ${MASK_EDGE_PX} px)`; }
  }
  const failures: string[] = [];
  if (bad) failures.push(`${what}: ${bad} of ${judged} pixels of the depth target are off its plane; first ${first}`);
  return { failures, judged, told };
}

export function leaderEndFailures(to: V2 | null, anchor: V2, what: string): string[] {
  if (to === null) return [`${what}: the callout has no leader, where its anchor projects to ${at(anchor, 3)}`];
  const off = Math.hypot(to[0] - anchor[0], to[1] - anchor[1]);
  return off > LEADER_END_PX ? [`${what}: the leader ends at ${at(to, 3)}, ${fmt(off, 3)} px from the named anchor's projection ${at(anchor, 3)}`] : [];
}

const SRGB_DECODE = (c: number): number => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
const SRGB_ENCODE = (v: number): number => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
export interface Laid { share: number; off: number }
export function laidOver(pixel: Rgb, under: Rgb, color: Rgb): Laid {
  let best: Laid = { share: 0, off: Infinity };
  for (const space of ['code', 'light'] as const) {
    const lift = space === 'code' ? (v: number): number => v : SRGB_DECODE;
    const drop = space === 'code' ? (v: number): number => v : SRGB_ENCODE;
    for (let k = 0; k <= 100; k++) {
      const share = k / 100;
      const off = Math.max(...[0, 1, 2].map((i) => Math.abs(pixel[i]! - drop(lift(under[i]!) + share * (lift(color[i]!) - lift(under[i]!))))));
      if (off < best.off - 1e-9 || (Math.abs(off - best.off) <= 1e-9 && share > best.share)) best = { share, off };
    }
  }
  return best;
}
export const drawnIn = (pixel: Rgb, under: Rgb, color: Rgb, least = 0.3, codes = 10): boolean => { const l = laidOver(pixel, under, color); return l.share >= least && l.off <= codes && codesApart(pixel, under) >= 12; };

export function roleFailures(withIt: Pixels, bare: Pixels, end: V2, role: string, color: Rgb, what: string): string[] {
  const cx = Math.floor(end[0]); const cy = Math.floor(end[1]);
  let most = -1; let pick: { x: number; y: number; pixel: Rgb; under: Rgb } | null = null;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const x = cx + dx; const y = cy + dy;
    if (x < 0 || y < 0 || x >= withIt.width || y >= withIt.height) continue;
    const pixel = rgbOf(withIt, x, y); const under = rgbOf(bare, x, y);
    const change = codesApart(pixel, under);
    if (change > most) { most = change; pick = { x, y, pixel, under }; }
  }
  if (!pick || most < 12) return [`${what}: nothing draws around the leader's end ${at(end)} (the frame with the callout is within ${Math.max(most, 0)} code values of the frame without it)`];
  const laid = laidOver(pick.pixel, pick.under, color);
  if (laid.share >= 0.5 && laid.off <= ROLE_CODES) return [];
  return [`${what}: at the leader's end ${at(end)}, pixel (${pick.x}, ${pick.y}) reads ${at(pick.pixel, 0)} over ${at(pick.under, 0)}, which is not the role ${role}'s ${at(color, 0)} laid over it (nearest: a share of ${fmt(laid.share)} leaves ${fmt(laid.off, 1)} code values)`];
}

export function rectOf(frame: [number, number], safe: number, share: V2, anchor: string, margin = safe): Rect {
  const w = Math.max(1, Math.round(share[0] * (frame[0] - 2 * safe)));
  const h = Math.max(1, Math.round(share[1] * (frame[1] - 2 * safe)));
  const along = (near: string, far: string, side: number, own: number): number => (anchor.includes(near) ? margin : anchor.includes(far) ? side - margin - own : (side - own) / 2);
  return [along('w', 'e', frame[0], w), along('n', 's', frame[1], h), w, h];
}

export interface RectReading { failures: string[]; judged: number }
export function rectFailures(frame: Pixels, render: Pixels, rect: Rect, what: string): RectReading {
  const [rx, ry, rw, rh] = rect;
  if (render.width !== rw || render.height !== rh) return { failures: [`${what}: the camera's own render is ${render.width} × ${render.height} px, not the rect's ${rw} × ${rh}`], judged: 0 };
  let bad = 0; let first = ''; let judged = 0;
  for (let y = ry + INSIDE_PX; y < ry + rh - INSIDE_PX; y++) for (let x = rx + INSIDE_PX; x < rx + rw - INSIDE_PX; x++) {
    judged++;
    const got = rgbOf(frame, x, y); const want = rgbOf(render, x - rx, y - ry);
    if (codesApart(got, want) > VIEW_CODES) { bad++; if (!first) first = `(${x}, ${y}) reads ${at(got, 0)}, its camera's render ${at(want, 0)}`; }
  }
  return { failures: bad ? [`${what}: ${bad} of ${judged} pixels of the rect ${at(rect, 0)} are off its camera's render by more than ${VIEW_CODES} code value; first ${first}`] : [], judged };
}
export function differing(a: Pixels, b: Pixels, codes: number): number {
  let n = 0;
  for (let y = 0; y < Math.min(a.height, b.height); y++) for (let x = 0; x < Math.min(a.width, b.width); x++) if (codesApart(rgbOf(a, x, y), rgbOf(b, x, y)) > codes) n++;
  return n;
}

export interface Stroke { x: number; y: number; share: number }
export function strokePixels(withIt: Pixels, bare: Pixels, color: Rgb, keepOut: (x: number, y: number) => boolean = () => false): Stroke[] {
  const out: Stroke[] = [];
  for (let y = 0; y < withIt.height; y++) for (let x = 0; x < withIt.width; x++) {
    if (keepOut(x + 0.5, y + 0.5)) continue;
    const pixel = rgbOf(withIt, x, y); const under = rgbOf(bare, x, y);
    if (codesApart(pixel, under) < 12) continue;
    const laid = laidOver(pixel, under, color);
    if (laid.share >= 0.3 && laid.off <= 10) out.push({ x: x + 0.5, y: y + 0.5, share: laid.share });
  }
  return out;
}
export function startOf(stroke: readonly Stroke[], end: V2): Stroke | null {
  let far: Stroke | null = null; let most = -1;
  for (const s of stroke) { const d = Math.hypot(s.x - end[0], s.y - end[1]); if (d > most) { most = d; far = s; } }
  if (!far) return null;
  const tip = stroke.filter((s) => Math.hypot(s.x - far.x, s.y - far.y) <= 2.5);
  const weight = tip.reduce((sum, s) => sum + s.share, 0);
  return { x: tip.reduce((sum, s) => sum + s.x * s.share, 0) / weight, y: tip.reduce((sum, s) => sum + s.y * s.share, 0) / weight, share: far.share };
}
function offSegment(p: V2, a: V2, b: V2): number {
  const length2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
  const along = length2 === 0 ? 0 : Math.min(1, Math.max(0, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / length2));
  return Math.hypot(p[0] - (a[0] + along * (b[0] - a[0])), p[1] - (a[1] + along * (b[1] - a[1])));
}
export const END_MARK_PX = 6;
export function offPath(stroke: readonly Stroke[], path: readonly V2[], end: V2): number {
  let worst = 0;
  for (const s of stroke) {
    if (s.share < 0.5 || Math.hypot(s.x - end[0], s.y - end[1]) <= END_MARK_PX) continue;
    let near = Infinity;
    for (let k = 0; k + 1 < path.length; k++) near = Math.min(near, offSegment([s.x, s.y], path[k]!, path[k + 1]!));
    worst = Math.max(worst, near);
  }
  return worst;
}
export function straightFailures(stroke: readonly Stroke[], end: V2, what: string): string[] {
  const start = startOf(stroke, end);
  if (!start || stroke.length < 12) return [`${what}: no leader draws (${stroke.length} pixels in its role)`];
  const off = offPath(stroke, [[start.x, start.y], end], end);
  return off > MASK_EDGE_PX ? [`${what}: the leader strays ${fmt(off)} px from the straight line from its start ${at([start.x, start.y])} to its end ${at(end)}`] : [];
}
export const LEVEL_RUN_PX = 4;
export function elbowFailures(stroke: readonly Stroke[], end: V2, what: string): string[] {
  const start = startOf(stroke, end);
  if (!start || stroke.length < 12) return [`${what}: no leader draws (${stroke.length} pixels in its role)`];
  const first = stroke.filter((s) => Math.abs(s.x - start.x) <= LEVEL_RUN_PX && Math.hypot(s.x - start.x, s.y - start.y) <= 3 * LEVEL_RUN_PX);
  const rows = first.map((s) => s.y);
  const failures: string[] = [];
  if (Math.max(...rows) - Math.min(...rows) > 2) failures.push(`${what}: the leader leaves the label on a slope: its first ${LEVEL_RUN_PX} px from ${at([start.x, start.y])} span rows ${Math.min(...rows) - 0.5} to ${Math.max(...rows) - 0.5}`);
  const strong = first.filter((s) => s.share >= 0.5);
  const row = strong.length ? strong.reduce((sum, s) => sum + s.y * s.share, 0) / strong.reduce((sum, s) => sum + s.share, 0) : start.y;
  let best = Infinity; let knee = start.x;
  const lo = Math.min(start.x, end[0]); const hi = Math.max(start.x, end[0]);
  for (let x = lo; x <= hi; x += 0.25) {
    const off = offPath(stroke, [[start.x, row], [x, row], end], end);
    if (off < best) { best = off; knee = x; }
  }
  if (best > MASK_EDGE_PX) failures.push(`${what}: the leader is no level run and one turn toward its end ${at(end)}: the nearest such path, turning at ${at([knee, row])}, leaves its pixels ${fmt(best)} px off`);
  return failures;
}

export function paintQuad(im: Pixels, q: readonly V2[], color: Rgb): void {
  const [x0, y0, w, h] = boundsOf(q, im.width, im.height, 0);
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
    if (!insideQuad(q, x + 0.5, y + 0.5).inside) continue;
    const o = (y * im.width + x) * 4;
    im.rgba[o] = color[0]; im.rgba[o + 1] = color[1]; im.rgba[o + 2] = color[2]; im.rgba[o + 3] = 255;
  }
}
export function blank(width: number, height: number, color: Rgb): Pixels {
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) { rgba[i * 4] = color[0]; rgba[i * 4 + 1] = color[1]; rgba[i * 4 + 2] = color[2]; rgba[i * 4 + 3] = 255; }
  return { width, height, rgba };
}
export function depthOfPlane(size: [number, number], c: Pinhole, plane: Plane): Float32Array {
  const out = new Float32Array(size[0] * size[1]);
  for (let y = 0; y < size[1]; y++) for (let x = 0; x < size[0]; x++) out[y * size[0] + x] = planeDepth(c, plane, x + 0.5, y + 0.5, 0)?.at ?? 0;
  return out;
}
export function paintLine(im: Pixels, a: V2, b: V2, color: Rgb, width = 1.5): void {
  for (let y = 0; y < im.height; y++) for (let x = 0; x < im.width; x++) {
    if (offSegment([x + 0.5, y + 0.5], a, b) > width / 2) continue;
    const o = (y * im.width + x) * 4;
    im.rgba[o] = color[0]; im.rgba[o + 1] = color[1]; im.rgba[o + 2] = color[2];
  }
}
export function pasted(frame: Pixels, render: Pixels, rect: Rect): Pixels {
  const out: Pixels = { width: frame.width, height: frame.height, rgba: Uint8Array.from(frame.rgba) };
  for (let y = 0; y < rect[3] && y < render.height; y++) for (let x = 0; x < rect[2] && x < render.width; x++) {
    const from = (y * render.width + x) * 4; const to = ((rect[1] + y) * out.width + rect[0] + x) * 4;
    for (let k = 0; k < 4; k++) out.rgba[to + k] = render.rgba[from + k]!;
  }
  return out;
}
export function cropped(frame: Pixels, rect: Rect): Pixels {
  const out: Pixels = { width: rect[2], height: rect[3], rgba: new Uint8Array(rect[2] * rect[3] * 4) };
  for (let y = 0; y < rect[3]; y++) for (let x = 0; x < rect[2]; x++) {
    const from = ((rect[1] + y) * frame.width + rect[0] + x) * 4; const to = (y * rect[2] + x) * 4;
    for (let k = 0; k < 4; k++) out.rgba[to + k] = frame.rgba[from + k]!;
  }
  return out;
}
export function ramp(width: number, height: number, channel: 0 | 1 | 2): Pixels {
  const out = blank(width, height, [0, 0, 0]);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const o = (y * width + x) * 4; out.rgba[o + channel] = (x * 7 + y * 3) % 256; out.rgba[o + ((channel + 1) % 3)] = (y * 5) % 256; }
  return out;
}
export function marksIn(withIt: Pixels, bare: Pixels, area: Rect, except: Rgb): number {
  let n = 0;
  for (let y = Math.max(0, Math.floor(area[1])); y < Math.min(withIt.height, area[1] + area[3]); y++) for (let x = Math.max(0, Math.floor(area[0])); x < Math.min(withIt.width, area[0] + area[2]); x++) {
    const pixel = rgbOf(withIt, x, y); const under = rgbOf(bare, x, y);
    if (codesApart(pixel, under) >= 40 && !drawnIn(pixel, under, except)) n++;
  }
  return n;
}
export function mostChanged(withIt: Pixels, bare: Pixels, around: V2): number {
  const cx = Math.floor(around[0]); const cy = Math.floor(around[1]);
  let most = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const x = cx + dx; const y = cy + dy;
    if (x >= 0 && y >= 0 && x < withIt.width && y < withIt.height) most = Math.max(most, codesApart(rgbOf(withIt, x, y), rgbOf(bare, x, y)));
  }
  return most;
}
