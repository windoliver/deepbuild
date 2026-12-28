import type { JsonObject, JsonValue } from '../190/helpers.ts';

export type Xy = [number, number];
export const RATE = 10;
export const HOUR = 3600 * RATE;
export const CAR = 0, STREETCAR = 1;
export const LENGTH = [4.5, 24];
const CLASSES: JsonObject = { car: { length: LENGTH[CAR]!, v0_scale: 1 }, streetcar: { length: LENGTH[STREETCAR]!, v0_scale: 0.8 } };
export const FIFTY = 50 / 3.6;
export const BRAKING = 1.5;
export const DWELL = 20;

const CENTER: Xy = [10, 45];
const METRES_A_DEGREE = (6_371_008.8 * Math.PI) / 180;
export const PROJECTION: JsonObject = { kind: 'projection@1', params: { kind: 'equirectangular', center: CENTER, scale: 1000 }, at: { pos: [0, 0, 0] } };
const lonLat = ([x, y]: Xy): Xy => [CENTER[0] + x / (METRES_A_DEGREE * Math.cos((CENTER[1] * Math.PI) / 180)), CENTER[1] + y / METRES_A_DEGREE];
export const onPlane = ([x, y]: Xy): Xy => [x, -y];

export interface Street { id: string; from: Xy; to: Xy; lanes: number; oneway?: true; turns?: string }
export interface Junction { id: string; at: Xy; signals: boolean }
export interface Restriction { from: string; via: string; to: string }
export interface Phase { movements: [string, string][]; green: number; amber: number; all_red: number }
export interface Plan { junction: string; phases: Phase[] }
export interface Stop { id: string; at: Xy }
export interface Scene {
  streets: Street[]; junctions: Junction[]; restrictions: Restriction[]; plans: Plan[];
  counts: Record<string, number[]>; shares: JsonObject[];
  tram?: { through: Xy[]; stops: Stop[]; headway: number };
  slots?: number; seed: number;
}
type Turn = 'left' | 'through' | 'right';
interface Movement { junction: string; from: Street; to: Street; turn: Turn }
type Times = Pick<Phase, 'green' | 'amber' | 'all_red'>;

const same = (a: Xy, b: Xy): boolean => a[0] === b[0] && a[1] === b[1];
const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
interface Edge { street: Street; from: Xy; to: Xy }
const edgesOf = (streets: Street[]): Edge[] => streets.flatMap((street) => [{ street, from: street.from, to: street.to }, ...(street.oneway ? [] : [{ street, from: street.to, to: street.from }])]);
function turnOf(a: Edge, b: Edge): Turn {
  const side = (a.to[0] - a.from[0]) * (b.to[1] - b.from[1]) - (a.to[1] - a.from[1]) * (b.to[0] - b.from[0]);
  return side === 0 ? 'through' : side > 0 ? 'left' : 'right';
}
function movementsOf(streets: Street[], junctions: Junction[], removed: Restriction[]): Movement[] {
  const edges = edgesOf(streets);
  return junctions.flatMap((j) => edges.filter((a) => same(a.to, j.at)).flatMap((a) => edges
    .filter((b) => same(b.from, j.at) && b.street !== a.street && !removed.some((r) => r.via === j.id && r.from === a.street.id && r.to === b.street.id))
    .map((b) => ({ junction: j.id, from: a.street, to: b.street, turn: turnOf(a, b) }))));
}
const WEIGHT: Record<Turn, number> = { through: 0.7, left: 0.1, right: 0.2 };
const sharesOf = (movements: Movement[], weight = WEIGHT): JsonObject[] => movements.map((m) => ({
  junction: m.junction, from: m.from.id, to: m.to.id,
  share: weight[m.turn] / sum(movements.filter((n) => n.junction === m.junction && n.from === m.from).map((n) => weight[n.turn])),
}));
const eastWest = (s: Street): boolean => s.from[1] === s.to[1];
const byAxis = (movements: Movement[], junction: string, eastWestFirst: boolean, times: [Times, Times]): Plan => ({
  junction,
  phases: times.map((t, i) => ({ movements: movements.filter((m) => m.junction === junction && eastWest(m.from) === (i === 0) === eastWestFirst).map((m): [string, string] => [m.from.id, m.to.id]), ...t })),
});

const BLOCK = 160;
const [COLUMNS, ROWS] = [7, 5];
const GRID_COUNTS = {
  w0: 120, w1: 140, w2: 120, w3: 140, e0: 120, e1: 160, e2: 140, e3: 120,
  s1: 140, s2: 260, s4: 120, s5: 120, n1: 120, n3: 240, n4: 140, n5: 120,
};
const QUARTERS = [0.2, 0.3, 0.3, 0.2];
const REMOVED: Restriction = { from: 'h0_1', via: 'j1_1', to: 'v1_1' };
const TWO_LANES = 'left;through|through;right';
export function grid(): Scene {
  const at = (c: number, r: number): Xy => [(c - 3) * BLOCK, (r - 2) * BLOCK];
  const junctions = Array.from({ length: COLUMNS * ROWS }, (_, i): Junction => {
    const [c, r] = [i % COLUMNS, Math.floor(i / COLUMNS)];
    return { id: `j${c}_${r}`, at: at(c, r), signals: c >= 1 && c <= 4 && r >= 1 && r <= 3 };
  });
  const streets: Street[] = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLUMNS - 1; c++) streets.push({ id: `h${c}_${r}`, from: at(c, r), to: at(c + 1, r), lanes: 2 });
  for (let r = 0; r < ROWS - 1; r++) streets.push({ id: `w${r}`, from: at(-1, r), to: at(0, r), lanes: 2 }, { id: `e${r}`, from: at(COLUMNS - 1, r), to: at(COLUMNS, r), lanes: 2 });
  for (let c = 0; c < COLUMNS; c++) for (let r = -1; r < ROWS; r++) {
    const stub = r === -1 ? `s${c}` : r === ROWS - 1 ? `n${c}` : null;
    if (stub && (c === 0 || c === COLUMNS - 1)) continue;
    const id = stub ?? `v${c}_${r}`;
    const [low, high] = [at(c, r), at(c, r + 1)];
    if (c === 2) streets.push({ id, from: low, to: high, lanes: 2, oneway: true, ...(r < ROWS - 1 ? { turns: TWO_LANES } : {}) });
    else if (c === 3) streets.push({ id, from: high, to: low, lanes: 2, oneway: true, ...(r > -1 ? { turns: TWO_LANES } : {}) });
    else streets.push({ id, from: low, to: high, lanes: 2 });
  }
  const movements = movementsOf(streets, junctions, [REMOVED]);
  return {
    streets, junctions, restrictions: [REMOVED], shares: sharesOf(movements), slots: 512, seed: 1269,
    plans: junctions.filter((j) => j.signals).map((j) => byAxis(movements, j.id, true, [LEVEL, LEVEL])),
    counts: Object.fromEntries(Object.entries(GRID_COUNTS).map(([edge, n]) => [edge, QUARTERS.map((q) => Math.round(q * n))])),
    tram: {
      through: Array.from({ length: COLUMNS + 2 }, (_, i) => at(i - 1, 2)), headway: 600,
      stops: Array.from({ length: COLUMNS - 1 }, (_, c) => ({ id: `stop${c}`, at: [(at(c, 2)[0] + at(c + 1, 2)[0]) / 2, 0] })),
    },
  };
}

const ARM = 300;
const LEVEL: Times = { green: 30, amber: 4, all_red: 2 };
const UPRIGHT: Times = { green: 40, amber: 4, all_red: 2 };
export const CROSS_STOPS: Stop[] = [{ id: 'before', at: [-150, 0] }, { id: 'after', at: [150, 0] }];
const CROSS_STREETS: Street[] = [
  { id: 'west', from: [-ARM, 0], to: [0, 0], lanes: 2 }, { id: 'east', from: [0, 0], to: [ARM, 0], lanes: 2 },
  { id: 'south', from: [0, -ARM], to: [0, 0], lanes: 3, oneway: true, turns: 'left;through|through|through;right' }, { id: 'north', from: [0, 0], to: [0, ARM], lanes: 3, oneway: true },
];
const CROSS: Junction = { id: 'cross', at: [0, 0], signals: true };
export function crossing(o: { south?: number; quarters?: number; planned?: boolean; headway?: number; seed?: number } = {}): Scene {
  const movements = movementsOf(CROSS_STREETS, [CROSS], []);
  const every = (n: number): number[] => Array.from({ length: o.quarters ?? 1 }, () => n);
  return {
    streets: CROSS_STREETS, junctions: [CROSS], restrictions: [], shares: sharesOf(movements), slots: 96, seed: o.seed ?? 1269,
    plans: o.planned === false ? [] : [byAxis(movements, 'cross', true, [LEVEL, UPRIGHT])],
    counts: { west: every(38), east: every(38), south: every(o.south ?? 225) },
    tram: { through: [[-ARM, 0], [0, 0], [ARM, 0]], stops: CROSS_STOPS, headway: o.headway ?? 240 },
  };
}

export function approach(eastWestFirst = true, times: [Times, Times] = [LEVEL, UPRIGHT]): Scene {
  const movements = movementsOf(CROSS_STREETS, [CROSS], []);
  return {
    streets: CROSS_STREETS, junctions: [CROSS], restrictions: [], counts: {}, slots: 8, seed: 1269,
    shares: sharesOf(movements, { through: 1, left: 0, right: 0 }), plans: [byAxis(movements, 'cross', eastWestFirst, times)],
  };
}

const AVENUES = 10;
export const FLEET = { avenues: AVENUES, lanes: 4, cars: 52, first: 60, spacing: 24, speed: 8 };
export function fleet(): Scene {
  const at = (i: number): number => (i - (AVENUES - 1) / 2) * 60;
  const junctions = Array.from({ length: AVENUES }, (_, i): Junction => ({ id: `x${i}`, at: [at(i), 0], signals: true }));
  const streets = [
    ...junctions.flatMap((j, i): Street[] => [
      { id: `in${i}`, from: [at(i), -1400], to: j.at, lanes: FLEET.lanes, oneway: true }, { id: `out${i}`, from: j.at, to: [at(i), 320], lanes: FLEET.lanes, oneway: true },
    ]),
    ...Array.from({ length: AVENUES + 1 }, (_, i): Street => ({ id: `cross${i}`, from: [i === 0 ? at(0) - 100 : at(i - 1), 0], to: [i === AVENUES ? at(AVENUES - 1) + 100 : at(i), 0], lanes: 2 })),
  ];
  return { streets, junctions, restrictions: [], plans: [], counts: {}, seed: 1269, shares: sharesOf(movementsOf(streets, junctions, []), { through: 1, left: 0, right: 0 }) };
}

const collection = (features: JsonObject[]): Buffer => Buffer.from(JSON.stringify({ type: 'FeatureCollection', features }));
const line = (properties: JsonObject, through: Xy[]): JsonObject => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates: through.map(lonLat) as JsonValue } });
export const roadsFile = (scene: Scene): Buffer => collection(scene.streets.map((s) => line({
  id: s.id, highway: 'secondary', lanes: String(s.lanes), oneway: s.oneway ? 'yes' : 'no', maxspeed: '50', ...(s.turns ? { 'turn:lanes': s.turns } : {}),
}, [s.from, s.to])));
export const tracksFile = (scene: Scene): Buffer | null => (scene.tram ? collection([line({ id: 'tram', railway: 'tram' }, scene.tram.through)]) : null);

export function roadsField(scene: Scene, roads: string, tracks: string | null): JsonObject {
  return {
    roads, projection: 'map',
    junctions: scene.junctions.map((j) => ({ id: j.id, at: lonLat(j.at), ...(j.signals ? { signals: true } : {}) })),
    restrictions: scene.restrictions as unknown as JsonValue, plans: scene.plans as unknown as JsonValue,
    counts: Object.entries(scene.counts).flatMap(([edge, quarters]) => quarters.map((count, q) => ({ edge, from: 900 * q, count }))),
    shares: scene.shares,
    ...(scene.tram && tracks ? { transit: { tracks, stops: scene.tram.stops.map((s) => ({ id: s.id, track: 'tram', at: lonLat(s.at), dwell: DWELL })), headway: scene.tram.headway } } : {}),
    classes: CLASSES, seed: scene.seed, ...(scene.slots ? { max_vehicles: scene.slots } : {}),
  };
}

export function light(phases: Phase[], from: string, t: number): 'green' | 'amber' | 'red' {
  let at = t % sum(phases.map((p) => p.green + p.amber + p.all_red));
  for (const p of phases) {
    const own = p.movements.some(([f]) => f === from);
    if (at < p.green + p.amber) return !own ? 'red' : at < p.green ? 'green' : 'amber';
    at -= p.green + p.amber;
    if (at < p.all_red) return 'red';
    at -= p.all_red;
  }
  return 'red';
}
