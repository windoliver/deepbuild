export type P2 = [number, number];
export interface Mesh { positions: number[][]; indices: number[] }
export interface Solid { axis: number; mmPerUnit: number; outline: P2[]; low: number; extent: P2 }
export interface Flank { rising: boolean; hand: 1 | -1; phase: number; offBy: number }
export interface GearNumbers { teeth: number; module: number; pressureAngle: number; width: number }

const TAU = 2 * Math.PI;
export const radians = (deg: number): number => (deg * Math.PI) / 180;
export const degrees = (rad: number): number => (rad * 180) / Math.PI;
export const wrap = (a: number): number => a - TAU * Math.round(a / TAU);
const radius = (p: P2): number => Math.hypot(p[0], p[1]);
const involuteOf = (pressure: number): number => Math.tan(pressure) - pressure;

export const pitchRadius = (g: GearNumbers): number => (g.teeth * g.module) / 2;
export const baseRadius = (g: GearNumbers): number => pitchRadius(g) * Math.cos(radians(g.pressureAngle));
export const tipRadius = (g: GearNumbers): number => pitchRadius(g) + g.module;
export const rootRadius = (g: GearNumbers): number => pitchRadius(g) - 1.25 * g.module;

function extentsOf(mesh: Mesh): { min: number[]; size: number[] } {
  const min = [0, 1, 2].map((k) => Math.min(...mesh.positions.map((p) => p[k]!)));
  const max = [0, 1, 2].map((k) => Math.max(...mesh.positions.map((p) => p[k]!)));
  return { min, size: max.map((m, k) => m - min[k]!) };
}

function signedArea(loop: P2[]): number {
  let twice = 0;
  loop.forEach((p, i) => { const q = loop[(i + 1) % loop.length]!; twice += p[0] * q[1] - q[0] * p[1]; });
  return twice / 2;
}

export function solidOf(mesh: Mesh, widthMm: number): Solid | string {
  if (mesh.positions.length < 6 || mesh.indices.length < 12) return `the mesh holds ${mesh.positions.length} vertices and ${mesh.indices.length} indices, too few for an extruded outline`;
  const { min, size } = extentsOf(mesh);
  const axis = size.indexOf(Math.min(...size));
  const mmPerUnit = [1, 1000].find((s) => Math.abs(size[axis]! * s - widthMm) <= 0.01);
  if (mmPerUnit === undefined) return `the mesh's smallest extent is ${size[axis]}, neither ${widthMm} mm nor ${widthMm / 1000} m, the width it was asked for`;
  const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
  const ids = new Map<string, number>();
  const at: P2[] = [];
  const onPlane: boolean[] = [];
  const welded = mesh.positions.map((p) => {
    const mm = p.map((x) => x * mmPerUnit);
    const key = mm.map((x) => Math.round(x * 1e4)).join(',');
    let id = ids.get(key);
    if (id === undefined) {
      id = at.length;
      ids.set(key, id);
      at.push([mm[u]!, mm[v]!]);
      onPlane.push(Math.abs(mm[axis]! - min[axis]! * mmPerUnit) <= 1e-3);
    }
    return id;
  });
  const next = new Map<number, Set<number>>();
  const link = (a: number, b: number): void => { if (!next.has(a)) next.set(a, new Set()); next.get(a)!.add(b); };
  for (let t = 0; t + 2 < mesh.indices.length; t += 3) {
    const tri = [0, 1, 2].map((k) => welded[mesh.indices[t + k]!]!);
    const flat = tri.filter((id) => onPlane[id]);
    if (flat.length === 2 && flat[0] !== flat[1]) { link(flat[0]!, flat[1]!); link(flat[1]!, flat[0]!); }
  }
  const loops: P2[][] = [];
  const seen = new Set<number>();
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const loop: number[] = [];
    let from = -1;
    let here = start;
    while (!seen.has(here)) {
      seen.add(here);
      loop.push(here);
      const onward = [...next.get(here)!].filter((n) => n !== from);
      if (next.get(here)!.size !== 2) return `the end face's outline branches at (${at[here]!.join(', ')}) mm: ${next.get(here)!.size} wall edges meet there`;
      from = here;
      here = seen.has(onward[0]!) && onward[1] !== undefined ? onward[1] : onward[0]!;
    }
    loops.push(loop.map((id) => at[id]!));
  }
  if (!loops.length) return 'no wall triangle stands on the end face, so the mesh shows no outline';
  const outer = loops.reduce((a, b) => (Math.abs(signedArea(b)) > Math.abs(signedArea(a)) ? b : a));
  const outline = signedArea(outer) < 0 ? [...outer].reverse() : outer;
  return { axis, mmPerUnit, outline, low: min[axis]! * mmPerUnit, extent: [size[u]! * mmPerUnit, size[v]! * mmPerUnit] };
}

function crossingOf(a: P2, b: P2, r: number): P2 {
  const d: P2 = [b[0] - a[0], b[1] - a[1]];
  const [qa, qb, qc] = [d[0] * d[0] + d[1] * d[1], 2 * (a[0] * d[0] + a[1] * d[1]), a[0] * a[0] + a[1] * a[1] - r * r];
  const root = Math.sqrt(Math.max(0, qb * qb - 4 * qa * qc));
  const guess = (r - radius(a)) / (radius(b) - radius(a));
  const t = [(-qb - root) / (2 * qa), (-qb + root) / (2 * qa)].filter((x) => x >= -1e-9 && x <= 1 + 1e-9).sort((x, y) => Math.abs(x - guess) - Math.abs(y - guess))[0] ?? guess;
  return [a[0] + t * d[0], a[1] + t * d[1]];
}

function stretchesWithin(outline: P2[], lo: number, hi: number): P2[][] {
  const n = outline.length;
  const roots = outline.map((p, i) => ({ i, angle: (Math.atan2(p[1], p[0]) + TAU) % TAU, r: radius(p) })).filter((x) => x.r < lo);
  const first = roots.length ? roots.reduce((a, b) => (b.angle < a.angle ? b : a)).i : 0;
  const out: P2[][] = [];
  let open: P2[] | null = null;
  const close = (): void => { if (open && open.length > 1) out.push(open); open = null; };
  for (let k = 0; k < n; k++) {
    const a = outline[(first + k) % n]!;
    const b = outline[(first + k + 1) % n]!;
    const [ra, rb] = [radius(a), radius(b)];
    if (Math.max(ra, rb) < lo || Math.min(ra, rb) > hi) { close(); continue; }
    const start = ra < lo ? crossingOf(a, b, lo) : ra > hi ? crossingOf(a, b, hi) : a;
    const end = rb < lo ? crossingOf(a, b, lo) : rb > hi ? crossingOf(a, b, hi) : b;
    if (!open) open = [start];
    open.push(end);
    if (rb < lo || rb > hi) close();
  }
  close();
  return out;
}

export function sampledAlong(line: P2[], count: number): P2[] {
  const lengths = [0];
  for (let i = 1; i < line.length; i++) lengths.push(lengths[i - 1]! + Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]));
  const total = lengths[lengths.length - 1]!;
  return Array.from({ length: count }, (_, k) => {
    const s = (total * k) / (count - 1);
    let i = 1;
    while (i < line.length - 1 && lengths[i]! < s) i++;
    const span = lengths[i]! - lengths[i - 1]!;
    const t = span > 0 ? (s - lengths[i - 1]!) / span : 0;
    return [line[i - 1]![0] + t * (line[i]![0] - line[i - 1]![0]), line[i - 1]![1] + t * (line[i]![1] - line[i - 1]![1])] as P2;
  });
}

export const FLANK_SAMPLES = 32;
export const FLANK_TOLERANCE_MM = 0.01;

export function flanksOf(outline: P2[], g: GearNumbers): Flank[] {
  const base = baseRadius(g);
  const lo = Math.max(base + 0.05 * g.module, rootRadius(g) + 0.3 * g.module);
  const hi = tipRadius(g) - 0.05 * g.module;
  return stretchesWithin(outline, lo, hi).map((stretch) => {
    const points = sampledAlong(stretch, FLANK_SAMPLES);
    const fits = ([1, -1] as const).map((hand) => {
      const raw = points.map((p) => Math.atan2(p[1], p[0]) - hand * involuteOf(Math.acos(Math.min(1, base / radius(p)))));
      const phases = raw.map((p) => raw[0]! + wrap(p - raw[0]!));
      const [least, most] = [Math.min(...phases), Math.max(...phases)];
      return { hand, phase: (least + most) / 2, offBy: (base * (most - least)) / 2 };
    });
    const best = fits[0]!.offBy <= fits[1]!.offBy ? fits[0]! : fits[1]!;
    return { rising: radius(stretch[stretch.length - 1]!) > radius(stretch[0]!), ...best };
  });
}

export function involuteFailures(outline: P2[], g: GearNumbers): string[] {
  const flanks = flanksOf(outline, g);
  const off = flanks.flatMap((f, i) => (f.offBy <= FLANK_TOLERANCE_MM ? [] : [`flank ${i}: its ${FLANK_SAMPLES} sampled points lie up to ${f.offBy.toFixed(4)} mm from the involute of the ${baseRadius(g).toFixed(3)} mm base circle fitted to it, past ${FLANK_TOLERANCE_MM} mm`]));
  return flanks.length === 2 * g.teeth ? off : [...off, `the outline has ${flanks.length} flanks between its base and tip circles, not ${2 * g.teeth} for ${g.teeth} teeth`];
}

export function toothCentre(outline: P2[], g: GearNumbers): number {
  const flanks = flanksOf(outline, g);
  const up = flanks.findIndex((f, i) => f.rising && flanks[i + 1] !== undefined && !flanks[i + 1]!.rising);
  if (up < 0) throw Error('the outline shows no tooth: no flank rising to the tip followed by one falling from it');
  return flanks[up]!.phase + wrap(flanks[up + 1]!.phase - flanks[up]!.phase) / 2;
}

export function restAngleOfDriven(driverCentre: number, driver: GearNumbers, drivenCentre: number, driven: GearNumbers): number {
  const pitch = TAU / driver.teeth;
  const lead = driverCentre - pitch * Math.round(driverCentre / pitch);
  return Math.PI - (lead * driver.teeth) / driven.teeth - drivenCentre - Math.PI / driven.teeth;
}

const turned = (outline: P2[], by: number, shift: P2): P2[] => outline.map(([x, y]) => [x * Math.cos(by) - y * Math.sin(by) + shift[0], x * Math.sin(by) + y * Math.cos(by) + shift[1]]);

function pointToSegment(p: P2, a: P2, b: P2): number {
  const d: P2 = [b[0] - a[0], b[1] - a[1]];
  const len = d[0] * d[0] + d[1] * d[1];
  const t = len > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / len)) : 0;
  return Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1]);
}
const side = (a: P2, b: P2, c: P2): number => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
const cross = (a: P2, b: P2, c: P2, d: P2): boolean => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;

export interface Meeting { gap: number; passes: boolean }

export function meetingOf(driver: P2[], driverTurn: number, driven: P2[], drivenTurn: number, centres: number, reach: { driver: number; driven: number }): Meeting {
  const a = turned(driver, driverTurn, [0, 0]);
  const b = turned(driven, drivenTurn, [centres, 0]);
  const near = (loop: P2[], centre: P2, within: number): [P2, P2][] =>
    loop.map((p, i) => [p, loop[(i + 1) % loop.length]!] as [P2, P2]).filter(([p, q]) => Math.min(Math.hypot(p[0] - centre[0], p[1] - centre[1]), Math.hypot(q[0] - centre[0], q[1] - centre[1])) <= within);
  const [sa, sb] = [near(a, [centres, 0], reach.driven + 1), near(b, [0, 0], reach.driver + 1)];
  let gap = Infinity;
  let passes = false;
  for (const [p, q] of sa) {
    for (const [r, s] of sb) {
      if (cross(p, q, r, s)) passes = true;
      gap = Math.min(gap, pointToSegment(p, r, s), pointToSegment(q, r, s), pointToSegment(r, p, q), pointToSegment(s, p, q));
    }
  }
  return { gap: passes ? 0 : gap, passes };
}

export interface RackFrame { along: 0 | 1; teethFace: 1 | -1; pitchLine: number; toothCentres: number[]; length: number; middle: number }

export function rackFrameOf(outline: P2[], module: number): RackFrame {
  const spans = ([0, 1] as const).map((k) => ({ min: Math.min(...outline.map((p) => p[k])), max: Math.max(...outline.map((p) => p[k])) }));
  const along: 0 | 1 = spans[0]!.max - spans[0]!.min >= spans[1]!.max - spans[1]!.min ? 0 : 1;
  const up = (1 - along) as 0 | 1;
  const atLevel = (level: number): number[] => outline.filter((p) => Math.abs(p[up] - level) <= 1e-3).map((p) => p[along]).sort((x, y) => x - y);
  const teethFace: 1 | -1 = atLevel(spans[up]!.max).length >= atLevel(spans[up]!.min).length ? 1 : -1;
  const tips = atLevel(teethFace > 0 ? spans[up]!.max : spans[up]!.min);
  const lands: number[][] = [];
  for (const x of tips) {
    const last = lands[lands.length - 1];
    if (last && x - last[last.length - 1]! < (Math.PI * module) / 2) last.push(x); else lands.push([x]);
  }
  return {
    along, teethFace, pitchLine: (teethFace > 0 ? spans[up]!.max : spans[up]!.min) - teethFace * module,
    toothCentres: lands.map((l) => (l[0]! + l[l.length - 1]!) / 2), length: spans[along]!.max - spans[along]!.min, middle: (spans[along]!.max + spans[along]!.min) / 2,
  };
}

export interface Lift { x: number[]; y: number[] }

export function cycloidalLift(rise: number, risesOver: number, fallsOver: number, stepDeg = 0.5): Lift {
  const cycloid = (u: number): number => u - Math.sin(TAU * u) / TAU;
  const x = Array.from({ length: Math.round(360 / stepDeg) + 1 }, (_, i) => i * stepDeg);
  const y = x.map((deg) => (deg <= risesOver ? rise * cycloid(deg / risesOver) : deg <= risesOver + fallsOver ? rise * (1 - cycloid((deg - risesOver) / fallsOver)) : 0));
  return { x, y };
}

export function flatFollowerSum(baseRadiusMm: number, rise: number, over: number, deg: number): number {
  const beta = radians(over);
  const law = (u: number): [number, number] => [rise * (u - Math.sin(TAU * u) / TAU), ((TAU * rise) / (beta * beta)) * Math.sin(TAU * u)];
  if (deg < 0 || deg > 2 * over) return baseRadiusMm;
  const [s, bend] = deg <= over ? law(deg / over) : law((2 * over - deg) / over);
  return baseRadiusMm + s + bend;
}

export function concaveRange(baseRadiusMm: number, rise: number, over: number): [number, number] | null {
  if (flatFollowerSum(baseRadiusMm, rise, over, 0.75 * over) > 0) return null;
  let [lo, hi] = [0.5 * over, 0.75 * over];
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (flatFollowerSum(baseRadiusMm, rise, over, mid) > 0) lo = mid; else hi = mid;
  }
  return [hi, 2 * over - hi];
}

export const supportOf = (outline: P2[], towards: number): number => Math.max(...outline.map((p) => p[0] * Math.cos(towards) + p[1] * Math.sin(towards)));

export function peakDirection(outline: P2[], level: number): number {
  const coarse = Array.from({ length: 720 }, (_, i) => radians(i / 2));
  const top = coarse.reduce((a, b) => (supportOf(outline, b) > supportOf(outline, a) ? b : a));
  const edge = (way: 1 | -1): number => {
    let [inside, outside] = [top, top + way * Math.PI / 2];
    for (let widened = 0; widened < 54 && supportOf(outline, outside) > level; widened++) outside += way * radians(5);
    for (let i = 0; i < 50; i++) {
      const mid = (inside + outside) / 2;
      if (supportOf(outline, mid) > level) inside = mid; else outside = mid;
    }
    return inside;
  };
  return (edge(1) + edge(-1)) / 2;
}

export interface Riding { follower: number; turns: 1 | -1; worst: { deg: number; offBy: number } }

export function ridingOf(outline: P2[], baseRadiusMm: number, lift: Lift, peakAt: number, peak: number): Riding {
  const centre = peakDirection(outline, baseRadiusMm + peak / 2);
  const tries = ([1, -1] as const).map((turns) => {
    const follower = centre - turns * radians(peakAt);
    let worst = { deg: 0, offBy: 0 };
    lift.x.slice(0, -1).forEach((deg, i) => {
      const offBy = Math.abs(supportOf(outline, follower + turns * radians(deg)) - (baseRadiusMm + lift.y[i]!));
      if (offBy > worst.offBy) worst = { deg, offBy };
    });
    return { follower, turns, worst };
  });
  return tries[0]!.worst.offBy <= tries[1]!.worst.offBy ? tries[0]! : tries[1]!;
}

export function ridingFailures(outline: P2[], baseRadiusMm: number, lift: Lift, follower: number, turns: 1 | -1, tolerance = 0.01): string[] {
  return lift.x.slice(0, -1).flatMap((deg, i) => {
    const offBy = supportOf(outline, follower + turns * radians(deg)) - (baseRadiusMm + lift.y[i]!);
    return Math.abs(offBy) <= tolerance ? [] : [`at ${deg}° the lobe stands ${offBy.toFixed(4)} mm from the follower's face, past ${tolerance} mm`];
  });
}
