// The play interface `game.play@1` as the playtest reads it (#555; canvas primitives: Play interface `game.play@1`,
// The closed function list). It's locked in the brief before generation, so the working agent can't change it: its
// names resolve to the piece's logic arrays, a goal is an expression over them with the closed list's arithmetic and
// logic, and a name that carries a unit names one the canvas names, refused at the lock otherwise. A name's range comes
// from here, never from the piece: a published value outside it fails with play.out_of_range.

/** A declared name: its logic array path, or the path with the unit, range and step the brief gives it. */
export type Name = string | { name: string; unit?: string; range?: [number, number]; step?: number };

export interface Feel { coyote: number; buffer: number; to_run: number; to_stop: number; turn: number; air: number }
export interface Box { x0: number; y0: number; x1: number; y1: number }
export interface SideForm {
  units: { pos: Name; facing?: Name; alive?: Name; side?: Name; hp?: Name; self?: number | Name };
  switch?: string;
  regions?: Record<string, Box>;
  body: { w: number; h: number };
  run: number;
  jump: number;
  climb?: number;
  level: string;
  feel?: Partial<Feel>;
}
export const SIDE_FEEL: Feel = { coyote: 0.12, buffer: 0.10, to_run: 0.15, to_stop: 0.10, turn: 2, air: 0.5 };
export const SIDE_CLIMB = 2;
export const lockedSide = (side: SideForm): SideForm & { climb: number; feel: Feel } => ({ ...side, climb: side.climb ?? SIDE_CLIMB, feel: { ...SIDE_FEEL, ...side.feel } });
export const SIDE_REFUSES = 'reads another form of the play interface, and this one declares the side form';

export interface Box3 { min: [number, number, number]; max: [number, number, number] }
export interface SpaceForm {
  units: { pos: Name; yaw?: Name; pitch?: Name; alive?: Name; side?: Name; hp?: Name; self?: number | Name };
  switch?: string;
  nav: string;
  regions?: Record<string, Box3>;
  move: string;
  turn: string;
  rate: number;
  links?: { jump?: string; wall?: string; open?: Name };
  combat?: { fire?: string; sight?: { shapes?: string; eye?: number; centre?: number } };
  ride?: Ride;
}
export interface Ride { seated: Name; vehicles: string[]; at: Name; board: string; leave: string; throttle: string; brake: string; steer: string; steer_full: number }
export const RIDE_VEHICLES = 16;
export const SPACE_REFUSES = 'reads the grid form of the play interface, and this one declares the space form';
export interface VehicleForm {
  units: { pos: Name; yaw?: Name; speed?: Name; alive?: Name; self?: number };
  body: string;
  regions?: Record<string, Box3>;
  throttle: string;
  brake: string;
  steer: string;
  steer_full: number;
  reset?: string;
}
export const VEHICLE_REFUSES = 'reads another form of the play interface, and this one declares the vehicle form';
export interface CraftAxis { action: string; rate: number }
export interface CraftForm {
  units: { pos: Name; rot: Name; speed: Name; alive?: Name; self?: number };
  regions?: Record<string, Box3>;
  throttle: string;
  brake?: string;
  yaw?: CraftAxis;
  pitch?: CraftAxis;
  roll?: CraftAxis;
  turn_accel: number;
}
export interface TeamForm {
  units: { pos: Name; side: Name; alive: Name };
  controlled: Name;
  ball: { pos: Name; vel: Name; holder: Name };
  pitch: Box3;
  goals: Record<string, Box3>;
  score: Name;
  call: Name;
  move: string;
  pass: string;
  shoot: string;
  tackle: string;
  switch: string;
}
export const inBox = (b: Box3, p: number[]): boolean => [0, 1, 2].every((k) => p[k]! >= b.min[k]! && p[k]! <= b.max[k]!);

export interface PlayIface {
  side?: SideForm;
  space?: SpaceForm;
  vehicle?: VehicleForm;
  craft?: CraftForm;
  team?: TeamForm;
  grid?: { cells: Name; size: [number, number]; floor?: Name; [k: string]: unknown };
  units?: { cell?: Name; hp?: Name; side?: Name; alive?: Name; self?: number };
  turn?: Name;
  rewards?: Record<string, Name>;
  values?: Record<string, Name>;
  actions?: Record<string, { control: string; action?: string; args?: string }>;
  legal?: { rows: Name; count: Name; score?: Name };
  accepted?: Name;
  refused?: Name;
  [k: string]: unknown;
}

/**
 * The units the canvas names (canvas primitives: Units and axes, and the fields that take one), each as a literal
 * spells it. A name may carry one of these and no other.
 */
export const UNITS: ReadonlySet<string> = new Set([
  'u', 'px', 'fw', 'fh', 'm', 'cm', 'mm', 'km', 'in', 'mi', 'deg', 'deg/s', 'rad', 's', 'ms', 'min', 'h', 'flick',
  'Hz', 'kg', 'N', 'N·s', 'm/s', 'm/s²', 'lm', 'lux', 'K', 'EV100', 'dB', 'LUFS', 'LU', 'dBTP', '%', 'B', 'KiB', 'MiB',
]);

export const pathOf = (n: Name): string => (typeof n === 'string' ? n : n.name);

export type Row = number | string;
export const selfRow = (units: { self?: number | Name }): Row => (units.self === undefined ? 0 : typeof units.self === 'number' ? units.self : pathOf(units.self));
export const rowReads = (row: Row): string[] => (typeof row === 'string' ? [row] : []);
export function rowAt(row: Row, values: Record<string, unknown[]>, k: number): number {
  if (typeof row === 'number') return row;
  const own = values[row]?.[k];
  return Number((Array.isArray(own) ? own[0] : own) ?? NaN);
}

export interface Party { self: string; pos: string; alive?: string }
export function partyOf(play: PlayIface | undefined): Party | undefined {
  const units = play?.side?.units ?? play?.space?.units;
  const self = units && selfRow(units);
  if (!units || typeof self !== 'string') return undefined;
  return { self, pos: pathOf(units.pos), ...(units.alive === undefined ? {} : { alive: pathOf(units.alive) }) };
}

/** Every name the interface declares, by the name an expression or a message uses: `turn`, `hp`, a value's key. */
export function declared(play: PlayIface): { name: string; at: Name; row?: Row }[] {
  const out: { name: string; at: Name; row?: Row }[] = [];
  const me = play.units?.self ?? 0;
  for (const k of ['turn', 'accepted', 'refused'] as const) if (play[k] !== undefined) out.push({ name: k, at: play[k]! });
  for (const group of [play.rewards, play.values]) for (const [k, v] of Object.entries(group ?? {})) out.push({ name: k, at: v });
  for (const k of ['hp', 'side', 'alive'] as const) if (play.units?.[k] !== undefined) out.push({ name: k, at: play.units[k]!, row: me });
  const seen = new Set(out.map((d) => d.name));
  for (const form of [play.side?.units, play.space?.units, play.vehicle?.units, play.craft?.units, play.team?.units]) {
    for (const k of ['pos', 'rot', 'facing', 'yaw', 'pitch', 'speed', 'alive', 'side', 'hp'] as const) {
      const at = (form as Record<string, Name | undefined> | undefined)?.[k];
      if (at === undefined || seen.has(k)) continue;
      seen.add(k);
      out.push({ name: k, at, row: form && 'self' in form ? selfRow(form) : 0 });
    }
  }
  const own = (play.side?.units ?? play.space?.units)?.self;
  if (own !== undefined && typeof own !== 'number' && !seen.has('self')) out.push({ name: 'self', at: own });
  if (play.team) {
    const { ball, controlled, score, call } = play.team;
    for (const [name, at] of Object.entries({ controlled, score, call, 'ball.pos': ball.pos, 'ball.vel': ball.vel, 'ball.holder': ball.holder })) out.push({ name, at });
  }
  if (play.units?.cell !== undefined) out.push({ name: 'cell', at: play.units.cell });
  if (play.grid?.cells !== undefined) out.push({ name: 'cells', at: play.grid.cells });
  if (play.grid?.floor !== undefined) out.push({ name: 'floor', at: play.grid.floor });
  const links = linksOf(play);
  if (links) out.push({ name: 'links', at: links.rows }, { name: 'links.count', at: links.count });
  if (play.legal) for (const k of ['rows', 'count', 'score'] as const) if (play.legal[k] !== undefined) out.push({ name: `legal.${k}`, at: play.legal[k]! });
  return out;
}

/** The interface refused at the lock, naming why: a name whose unit the canvas doesn't name, or a range upside down. */
export function lockRefusal(play: PlayIface): string | undefined {
  for (const d of declared(play)) {
    if (typeof d.at === 'string') continue;
    if (d.at.unit !== undefined && !UNITS.has(d.at.unit)) return `${d.name} carries the unit ${d.at.unit}, which the canvas doesn't name`;
    const r = d.at.range;
    if (r !== undefined && !(Array.isArray(r) && r.length === 2 && r.every(Number.isFinite) && r[0] <= r[1])) return `${d.name}'s range is [min, max], not ${JSON.stringify(r)}`;
  }
  return undefined;
}

/** The names that carry a range, each with its path. */
export function ranged(play: PlayIface): { name: string; path: string; range: [number, number] }[] {
  return declared(play).flatMap((d) => (typeof d.at !== 'string' && d.at.range ? [{ name: d.name, path: d.at.name, range: d.at.range }] : []));
}

/**
 * The grid's links (#1048), when it declares them: the rows' path, the count's path and the number of cells, layer by
 * layer, a link's from and to must name. `links: name` with `links.count: name` beside it, or `links: {rows, count}`.
 */
export function linksOf(play: PlayIface): { rows: string; count: string; cells: number } | undefined {
  const g = play.grid;
  const l = g?.['links'] as Name | { rows: Name; count: Name } | undefined;
  if (!g || l === undefined) return undefined;
  const rows = typeof l === 'object' && 'rows' in l ? pathOf(l.rows) : pathOf(l as Name);
  const count = typeof l === 'object' && 'count' in l ? pathOf(l.count) : g['links.count'] !== undefined ? pathOf(g['links.count'] as Name) : undefined;
  if (!count) return undefined;
  const layers = Number(g['layers'] ?? 1) || 1;
  return { rows, count, cells: layers * g.size[0] * g.size[1] };
}

/** The first listed link naming a cell off the grid in a play's values: the step, the row and the cell. */
export function linkOffGrid(rows: unknown[], counts: unknown[], cells: number): { step: number; row: number; cell: number } | undefined {
  for (let k = 0; k < rows.length; k++) {
    const flat = (Array.isArray(rows[k]) ? (rows[k] as unknown[]) : []).map(Number);
    const c = counts[k];
    const n = Number(Array.isArray(c) ? c[0] : c) || 0;
    for (let r = 0; r < n && 3 * r + 1 < flat.length; r++) {
      const bad = [flat[3 * r]!, flat[3 * r + 1]!].find((x) => !(x >= 0 && x < cells));
      if (bad !== undefined) return { step: k, row: r, cell: bad };
    }
  }
  return undefined;
}

/** The interface's legal list's paths. */
export function legalPaths(play: PlayIface): { rows: string; count: string } | undefined {
  const rows = play.legal?.rows !== undefined ? pathOf(play.legal.rows) : undefined;
  const count = play.legal?.count !== undefined ? pathOf(play.legal.count) : undefined;
  return rows && count ? { rows, count } : undefined;
}

/** #1048: the rows a step lists: `count` rows of (action, a, b). */
export function listedAt(rows: unknown, count: unknown): [number, number, number][] {
  const flat = (Array.isArray(rows) ? rows : []).map(Number);
  const n = Math.max(0, Number(Array.isArray(count) ? count[0] : count) || 0);
  const out: [number, number, number][] = [];
  for (let r = 0; r < n && 3 * r + 2 < flat.length; r++) out.push([flat[3 * r]!, flat[3 * r + 1]!, flat[3 * r + 2]!]);
  return out;
}

/** The first row of a ranged name's array outside its range in a play's values: the step, the row and the value. */
export function outOfRange(values: unknown[], range: [number, number]): { step: number; row: number; value: number } | undefined {
  for (let k = 0; k < values.length; k++) {
    const list = Array.isArray(values[k]) ? (values[k] as unknown[]) : [values[k]];
    for (let row = 0; row < list.length; row++) {
      const cells = list[row];
      for (const coordinate of Array.isArray(cells) && cells.length > 0 ? (cells as unknown[]) : [Array.isArray(cells) ? undefined : cells]) {
        const v = Number(coordinate ?? NaN);
        if (!Number.isFinite(v) || v < range[0] || v > range[1]) return { step: k, row, value: v };
      }
    }
  }
  return undefined;
}

// ---- Goal expressions: the closed function list's arithmetic and logic, over the interface's names.

type Node = { n: number } | { id: string } | { op: string; args: Node[] };
const FNS: Record<string, (...x: number[]) => number> = {
  min: Math.min, max: Math.max, abs: Math.abs, sign: Math.sign, floor: Math.floor, ceil: Math.ceil, round: Math.round,
  fract: (x) => x - Math.floor(x), mod: (a, b) => a - b * Math.floor(a / b), clamp: (x, a, b) => Math.min(Math.max(x, a), b),
  sqrt: Math.sqrt, pow: Math.pow,
};
const BINARY: [string[], number][] = [[['||'], 1], [['&&'], 2], [['==', '!='], 3], [['<', '<=', '>', '>='], 4], [['+', '-'], 5], [['*', '/', '%'], 6], [['^'], 7]];
const MAX_DEPTH = 64;

/** An expression parsed, or an error naming why. Names are identifiers, or logic array paths with dots. */
export function parse(text: string): Node {
  const tokens = text.match(/\s*(\d+(?:\.\d+)?(?:e[+-]?\d+)?|[A-Za-z_][\w.]*(?:\[\d+\])?|&&|\|\||==|!=|<=|>=|[-+*/%^<>!?:(),])/gy)?.map((t) => t.trim()) ?? [];
  if (tokens.join('').length !== text.replace(/\s+/g, '').length) throw Error(`can't read the expression ${text}`);
  let i = 0;
  const peek = (): string | undefined => tokens[i];
  const take = (t?: string): string => {
    const got = tokens[i++];
    if (got === undefined || (t !== undefined && got !== t)) throw Error(`the expression ${text} wants ${t ?? 'more'} at ${got ?? 'its end'}`);
    return got;
  };
  const atom = (depth: number): Node => {
    if (depth > MAX_DEPTH) throw Error(`the expression ${text} nests past ${MAX_DEPTH} levels`);
    const t = take();
    if (t === '(') { const e = expr(depth + 1); take(')'); return e; }
    if (t === '-' || t === '!') return { op: t === '-' ? 'neg' : '!', args: [atom(depth + 1)] };
    if (/^\d/.test(t)) return { n: Number(t) };
    if (/^[A-Za-z_]/.test(t)) {
      if (peek() !== '(') return t === 'pi' ? { n: Math.PI } : t === 'tau' ? { n: 2 * Math.PI } : { id: t };
      if (!FNS[t]) throw Error(`${t} isn't a function the closed list holds for goals`);
      take('(');
      const args: Node[] = [];
      if (peek() !== ')') do args.push(expr(depth + 1)); while (peek() === ',' && take(','));
      take(')');
      return { op: t, args };
    }
    throw Error(`the expression ${text} has ${t} where a value goes`);
  };
  const binary = (level: number, depth: number): Node => {
    if (level >= BINARY.length) return atom(depth);
    let left = binary(level + 1, depth);
    while (peek() !== undefined && BINARY[level]![0].includes(peek()!)) {
      const op = take();
      left = { op, args: [left, binary(level + 1, depth)] };
    }
    return left;
  };
  const expr = (depth: number): Node => {
    const c = binary(0, depth);
    if (peek() !== '?') return c;
    take('?');
    const a = expr(depth + 1);
    take(':');
    return { op: '?', args: [c, a, expr(depth + 1)] };
  };
  const e = expr(0);
  if (i < tokens.length) throw Error(`the expression ${text} has ${tokens[i]} past its end`);
  return e;
}

/** The identifiers an expression reads. */
export function idents(e: Node): string[] {
  return 'id' in e ? [e.id] : 'op' in e ? e.args.flatMap(idents) : [];
}

type Values = Record<string, unknown[]>;
type At = (k: number) => number;
const COMPARE: Record<string, (x: number, y: number) => boolean> = {
  '==': (x, y) => x === y, '!=': (x, y) => x !== y, '<': (x, y) => x < y, '<=': (x, y) => x <= y, '>': (x, y) => x > y, '>=': (x, y) => x >= y,
};
const truth = (x: number): number => (Number.isFinite(x) ? (x ? 1 : 0) : NaN);
const holds = (x: number): boolean => truth(x) === 1;

/** The expression's value at a step, with each identifier read through `read`; true is 1, false 0, and a comparison or logic over a non-finite value NaN. */
function bound(e: Node, read: (id: string) => At): At {
  if ('n' in e) {
    const { n } = e;
    return () => n;
  }
  if ('id' in e) return read(e.id);
  const args = e.args.map((x) => bound(x, read));
  const [a, b, c] = args as [At, At, At];
  const compare = COMPARE[e.op];
  if (compare) return (k) => {
    const x = a(k);
    const y = b(k);
    return Number.isFinite(x) && Number.isFinite(y) ? (compare(x, y) ? 1 : 0) : NaN;
  };
  switch (e.op) {
    case 'neg': return (k) => -a(k);
    case '!': return (k) => 1 - truth(a(k));
    case '||': return (k) => Math.max(truth(a(k)), truth(b(k)));
    case '&&': return (k) => truth(a(k)) * truth(b(k));
    case '?': return (k) => {
      const x = truth(a(k));
      return x === 1 ? b(k) : x === 0 ? c(k) : NaN;
    };
    case '+': return (k) => a(k) + b(k);
    case '-': return (k) => a(k) - b(k);
    case '*': return (k) => a(k) * b(k);
    case '/': return (k) => a(k) / b(k);
    case '%': return (k) => a(k) % b(k);
    case '^': return (k) => a(k) ** b(k);
    default: {
      const fn = FNS[e.op]!;
      return (k) => fn(...args.map((x) => x(k)));
    }
  }
}

interface Place { path: string; row: Row }
const placesOf = (play: PlayIface | undefined): Map<string, Place> => new Map((play ? declared(play) : []).map((d) => [d.name, { path: pathOf(d.at), row: d.row ?? 0 }]));
function numberOf(v: unknown, row: number): number {
  const x = Array.isArray(v) ? v[row] : v;
  return typeof x === 'boolean' ? Number(x) : x === null ? NaN : Number(x ?? 0);
}
const numberAt = (v: unknown, row: Row, values: Values, k: number): number => {
  const at = rowAt(row, values, k);
  return Number.isInteger(at) && at >= 0 ? numberOf(v, at) : NaN;
};
const readsOf = (places: Place[]): string[] => [...new Set(places.flatMap((p) => [p.path, ...rowReads(p.row)]))];
const indexed = (id: string): Place => {
  const [, path = id, row = '0'] = /^(.+)\[(\d+)\]$/.exec(id) ?? [];
  return { path, row: Number(row) };
};
function boundTo(tree: Node, where: (id: string) => Place, values: Values): At {
  return bound(tree, (id) => {
    const { path, row } = where(id);
    const list = values[path] ?? [];
    return (k) => numberAt(list[k], row, values, k);
  });
}

/**
 * A goal's test from its `when`: an expression over the interface's names (or logic array paths), true at a step when
 * nonzero. Each name reads its array's first row, a unit's field the self unit's row. Answers the paths it reads.
 */
export function goalTest(when: string, play: PlayIface | undefined): { reads: string[]; at: (values: Values, k: number) => boolean } {
  const names = placesOf(play);
  const tree = parse(when);
  const ids = idents(tree);
  for (const id of ids) if (!names.has(id) && !id.includes('.')) throw Error(`the goal ${when} reads ${id}, which the play interface doesn't declare`);
  const where = (id: string): Place => names.get(id) ?? indexed(id);
  let last: { values: Values; at: At } | undefined;
  return {
    reads: readsOf(ids.map(where)),
    at: (values, k) => holds((last?.values === values ? last : (last = { values, at: boundTo(tree, where, values) })).at(k)),
  };
}

export function regionTest(when: { region: string; unit?: number }, play: PlayIface | undefined): { reads: string[]; at: (values: Values, k: number) => boolean } {
  const space = play?.space;
  if (!space) throw Error(`the goal's region ${when.region} is a space interface's, and this play interface declares no space form`);
  const box = space.regions?.[when.region];
  if (!box) throw Error(`the goal reaches the region ${when.region}, which the space form doesn't declare`);
  const path = pathOf(space.units.pos);
  const row = when.unit ?? selfRow(space.units);
  return {
    reads: [path, ...rowReads(row)],
    at: (values, k) => {
      const p = unitAt(values[path]?.[k], rowAt(row, values, k));
      return p !== undefined && inBox(box, p);
    },
  };
}

export interface Home { region: string; unit: number }
const HOMES = 8;

export function everyTest(when: { every: Home[] }, play: PlayIface | undefined): { reads: string[]; at: (values: Values, k: number) => boolean; away: (values: Values, k: number) => Home[] } {
  const form = play?.side ?? play?.space;
  if (!form) throw Error('a goal of every is a side or space interface\'s, and this play interface declares neither form');
  if (!Array.isArray(when.every) || when.every.length < 1 || when.every.length > HOMES) throw Error(`a goal of every lists 1 to ${HOMES} regions, each with its unit`);
  const homes = when.every.map((home) => {
    if (!(Number.isInteger(home.unit) && home.unit >= 0)) throw Error(`the goal's region ${home.region} names the unit ${String(home.unit)}, which is no unit's index`);
    const flat = play!.side?.regions?.[home.region];
    const box = flat ? undefined : play!.space?.regions?.[home.region];
    if (!flat && !box) throw Error(`the goal reaches the region ${home.region}, which the ${play!.side ? 'side' : 'space'} form doesn't declare`);
    const holds = (p: number[]): boolean => (flat ? p[0]! >= flat.x0 && p[0]! <= flat.x1 && p[1]! >= flat.y0 && p[1]! <= flat.y1 : inBox(box!, p));
    return { home, holds };
  });
  const path = pathOf(form.units.pos);
  const away = (values: Values, k: number): Home[] => homes.filter(({ home, holds }) => {
    const p = unitAt(values[path]?.[k], home.unit);
    return !p || !holds(p);
  }).map(({ home }) => home);
  return { reads: [path], at: (values, k) => away(values, k).length === 0, away };
}

export interface Laps { ends: number[]; passed: { gate: string; step: number }[] }

export const unitAt = (units: unknown, row: number): number[] | undefined => {
  const p = !Array.isArray(units) ? undefined : Array.isArray(units[0]) ? units[row] : row === 0 ? units : undefined;
  return Array.isArray(p) ? p.map(Number) : undefined;
};

export function gateTest(when: { gates: string[]; laps?: number; unit?: number }, play: PlayIface | undefined): { reads: string[]; at: (values: Values, k: number) => boolean; laps: (values: Values) => Laps } {
  const vehicle = play?.vehicle ?? play?.craft ?? (play?.space?.ride ? play.space : undefined);
  if (!vehicle) throw Error(`a goal of gates is the vehicle or craft form's, or a space form's with a ride, and this play interface declares ${play?.space ? 'the space form with no ride' : play?.side ? 'the side form' : play?.team ? 'the team form' : play?.grid ? 'the grid form' : 'neither'}`);
  if (!when.gates.length) throw Error('a goal of gates names at least one gate');
  const form = play?.craft ? 'craft' : play?.vehicle ? 'vehicle' : 'space';
  const boxes = when.gates.map((g) => {
    const box = vehicle.regions?.[g];
    if (!box) throw Error(`the goal passes the gate ${g}, which the ${form} form's regions don't declare`);
    return box;
  });
  const laps = when.laps ?? 1;
  if (!(Number.isInteger(laps) && laps >= 1)) throw Error(`a goal of gates counts 1 lap or more, not ${laps}`);
  const path = pathOf(vehicle.units.pos);
  const row = when.unit ?? selfRow(vehicle.units);
  const seen = new WeakMap<object, Laps>();
  const lapsOf = (values: Values): Laps => {
    const list = values[path] ?? [];
    const known = seen.get(list);
    if (known) return known;
    const out: Laps = { ends: [], passed: [] };
    let next = 0;
    let inside = false;
    for (let k = 0; k < list.length; k++) {
      const p = unitAt(list[k], rowAt(row, values, k));
      const now = p !== undefined && inBox(boxes[next]!, p);
      if (now && !inside) {
        out.passed.push({ gate: when.gates[next]!, step: k });
        next += 1;
        if (next === boxes.length) {
          out.ends.push(k);
          next = 0;
        }
        inside = p !== undefined && inBox(boxes[next]!, p);
      } else inside = now;
    }
    seen.set(list, out);
    return out;
  };
  return { reads: [path, ...rowReads(row)], at: (values, k) => (lapsOf(values).ends[laps - 1] ?? Infinity) <= k, laps: lapsOf };
}

export interface RuleTest { reads: string[]; over: (values: Values) => { at: (k: number) => boolean; named: (k: number) => Record<string, number> } }

export function ruleTest(rule: string, expression: string, play: PlayIface | undefined): RuleTest {
  const names = placesOf(play);
  const tree = parse(expression);
  const ids = [...new Set(idents(tree))];
  const undeclared = ids.find((id) => !names.has(id));
  if (undeclared !== undefined) throw Error(`play.missing: the rule ${rule} reads ${undeclared}, which the play interface doesn't declare`);
  const where = (id: string): Place => names.get(id)!;
  return {
    reads: readsOf(ids.map(where)),
    over: (values) => {
      const at = boundTo(tree, where, values);
      return { at: (k) => holds(at(k)), named: (k) => Object.fromEntries(ids.map((id) => [id, numberAt(values[where(id).path]?.[k], where(id).row, values, k)])) };
    },
  };
}
