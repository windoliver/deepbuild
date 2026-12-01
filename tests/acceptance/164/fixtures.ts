import { FLICKS, FRAME, MS, RADIUS, RATE, SPRING, STEP, WORLD_HZ, launchVelocity, type JsonObject, type JsonValue, type Plane, type V3 } from './judges.ts';

export const PLANTED = {
  latestControls: 'derive_reads_controls_latest',
  blendsFrames: 'launch_from_blends_frames',
  viewPlane: 'grab_drags_on_view_plane',
  keepsRows: 'chart_keeps_rows_on_seek',
  frameSamples: 'series_samples_at_frames',
  deafReplay: 'replay_ignores_entries',
  stallsWorld: 'replay_stalls_world',
  registrationOrder: 'logic_steps_in_registration_order',
  lateFire: 'fire_one_step_late',
  firstCollection: 'foley_first_collection_material',
  shownFlick: 'replay_voices_at_shown_flick',
} as const;
export type Planted = (typeof PLANTED)[keyof typeof PLANTED];

export const SESSION = 'sess-alpha';
export const docId = (n: number): string => `01JB0164D${String(n).padStart(17, '0')}`;
export const claimId = (n: number): string => `claim:01JB0164C${String(n).padStart(17, '0')}`;
export const reqId = (n: number): string => `req:01JB0164Q${String(n).padStart(17, '0')}`;
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-alpha', name: 'Agent alpha: physics labs', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1_000 }];
const CLOCK: JsonObject = { refresh_hz: 120, lead: 2 * MS, check: MS / 2 };
export const LAB_SIZE: [number, number] = [960, 540];

export interface Claim { doc: string; check: JsonObject; brief?: JsonObject }
export interface Stage { docs: readonly string[]; size?: readonly [number, number]; planted?: Planted; claims?: readonly Claim[]; jobs?: JsonObject[]; packs?: JsonObject[] }
export function scenarioOf(evidence: string, stage: Stage, calls: JsonObject[]): JsonObject {
  const size = stage.size ?? LAB_SIZE;
  const panels: JsonObject = {};
  const docs: JsonObject = {};
  stage.docs.forEach((d, i) => { panels[`p${i + 1}`] = { rect: [0, 0, size[0], size[1]] }; docs[d] = { panel: `p${i + 1}` }; });
  const claims: JsonObject = {};
  (stage.claims ?? []).forEach((c, i) => {
    claims[claimId(i + 1)] = { session: SESSION, deliverables: [c.doc], requirements: [{ id: reqId(i + 1), check: c.check }], ...(c.brief ? { brief: c.brief } : {}) };
  });
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, panels, docs, clock: CLOCK, display: [2560, 1600],
    ...(stage.claims ? { claims } : {}), ...(stage.jobs ? { jobs: stage.jobs } : {}), ...(stage.packs ? { packs: stage.packs } : {}),
    ...(stage.planted ? { planted: stage.planted } : {}), calls,
  };
}

export class Script {
  readonly calls: JsonObject[] = [];
  private now = 0;
  private add(call: JsonObject, at?: number): number {
    this.now = Math.max(this.now + MS, at ?? 0);
    this.calls.push({ ...call, at: this.now });
    return this.calls.length - 1;
  }
  panelOf(doc: number): string { return `p${doc}`; }
  present(doc: string, document: JsonObject): number { return this.add({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] }); }
  enter(panel: string, control: string, value: JsonValue, at: number): number { return this.add({ call: 'input', panel, event: { type: 'control', control, value } }, at); }
  pointer(panel: string, type: 'down' | 'move' | 'up', pos: readonly [number, number], at: number): number {
    return this.add({ call: 'input', panel, event: { type, pos: [...pos], button: 'primary' } }, at);
  }
  frame(doc: string, t: number, paths: readonly string[], arrays: readonly string[] = []): number {
    return this.add({ call: 'eval', doc, t, paths: [...paths], ...(arrays.length ? { arrays: [...arrays] } : {}) });
  }
  world(doc: string, world: string = WORLD): number { return this.add({ call: 'world', doc, world }); }
  bake(doc: string, track?: JsonObject[], world: string = WORLD): number { return this.add({ call: 'physics_bake', doc, world, ...(track ? { track } : {}) }); }
  logic(doc: string, steps: number, extra: JsonObject = {}): number { return this.add({ call: 'logic', doc, steps, ...extra }); }
  verdict(n: number): number { return this.add({ call: 'verdict', claim: claimId(n) }); }
  renderBack(doc: string, t: number, rev: number, size: readonly [number, number]): number {
    return this.add({ call: 'render_back', session: SESSION, doc, t, rev, size: [...size] });
  }
  frames(doc: string, fromFrame: number, count: number): number { return this.add({ call: 'frames', doc, from: `${fromFrame}f`, step: '1f', count, timings: true }); }
  call(call: JsonObject, at?: number): number { return this.add(call, at); }
}

export const WORLD = 'lab';
export const BALL_AT = 'items/ball/at/pos';
export const BALL_ROT = 'items/ball/at/rot';
export const READOUT = 'landed';
export const READOUT_TEXT = `items/${READOUT}/params/text`;
export const CHART = 'chart';
export const CHART_ROWS = `items/${CHART}/params/n`;
export const chartColumn = (name: string): string => `items/${CHART}/params/columns/${name}`;
export const PLOT = 'plot';
export const PLOT_T = `items/${PLOT}/params/t`;
export const PLOT_V = `items/${PLOT}/params/v`;
export const LANDINGS: JsonObject = { list: `${WORLD}.occurrences`, kinds: ['hit'], a: 'ball', b: 'floor' };
export const REST: V3 = [0, RADIUS, 0];
export const OLD_PLACE: V3 = [-2, RADIUS, 0];
export const MUZZLE: V3 = [0, RADIUS, 0];
const LAUNCHER_AT: V3 = [-0.5, 0.25, 0];
export const LAUNCH_EXPR = 'vec3(speed * cos(rad(angle)), speed * sin(rad(angle)), 0)';

const camera = (position: V3, target: V3, fov = 40): JsonObject => ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov, near: 0.1, far: 500 } });
const slider = (label: string, range: [number, number], value: number): JsonObject => ({ kind: 'slider', class: 'document', label, role: 'slider', range, default: value });
const button = (label: string): JsonObject => ({ kind: 'press', class: 'document', label, role: 'button' });
export const LAB_CONTROLS: JsonObject = { angle: slider('Angle', [0, 90], 45), speed: slider('Speed', [0, 20], 10), wind: slider('Wind', [0, 20], 0), fire: button('Fire') };

export function withIds(items: Record<string, JsonObject>): JsonObject {
  return Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(4, '0')}`, ...item }]));
}
export function sceneOf(title: string, span: number, items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  return {
    format: 1, profile: 'scene', title, description: `${title}: a #164 acceptance fixture.`, size: [...LAB_SIZE], seed: 164, camera: 'cam',
    transport: { span: `${span}s`, frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1', physics: '^1' } }, ...extra, items: withIds(items),
  };
}

export interface WorldParts { [field: string]: JsonValue }
export function worldOf(parts: WorldParts): JsonObject {
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: WORLD_HZ, substeps: 4, gravity: [0, -9.81, 0], seed: 164, mode: 'dynamic',
    capacity: { bodies: 16, shapes: 16, joints: 0, contacts: 128, particles: 0 }, backend: { name: 'rapier3d', version: '=0.36.1' }, checkpoint: { every: 60 }, ...parts,
  };
}
const GROUND: JsonObject = { friction: 0.6, restitution: 0 };
const RUBBER: JsonObject = { friction: 0.6, restitution: 0, density: 1000 };
const FLOOR: JsonObject = { kind: 'static', shapes: [{ shape: 'floor', contact_material: 'ground' }], pose: { pos: [20, -0.1, 0] } };
const ballAt = (pos: V3): JsonObject => ({ kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'rubber' }], pose: { pos }, mass: 1, sleep: false });

export interface LabOptions {
  from?: boolean; wind?: boolean; fire?: 'control' | 'none'; height?: { keep?: string } | null; inputs?: JsonObject; outputs?: JsonObject; restAt?: V3;
}
export function labWorld(o: LabOptions = {}): JsonObject {
  const fire: JsonObject = { kind: 'launch', targets: ['ball'], on: { control: 'fire', each: 'entry' }, ...(o.from ? { from: 'launcher#muzzle' } : {}), data: { linear: LAUNCH_EXPR } };
  const set: JsonObject = { kind: 'set', targets: ['breeze'], path: 'strength', value: 0, on: { control: 'wind', each: 'change' }, data: { value: 'wind' } };
  const height: JsonObject | null = o.height ? { expr: 'p.y', unit: 'm', reads: { p: { from: 'ball', read: 'position' } }, sample: 4, ...(o.height.keep ? { keep: o.height.keep } : {}) } : null;
  return worldOf({
    contact_materials: { ground: GROUND, rubber: RUBBER },
    shapes: { floor: { kind: 'box', half: [60, 0.1, 10] }, ball: { kind: 'sphere', radius: RADIUS }, ...(o.from ? { stand: { kind: 'box', half: [0.3, 0.25, 0.2] } } : {}) },
    bodies: {
      floor: FLOOR, ball: ballAt(o.restAt ?? (o.from ? OLD_PLACE : REST)),
      ...(o.from ? { launcher: { kind: 'static', shapes: [{ shape: 'stand', contact_material: 'ground' }], pose: { pos: LAUNCHER_AT }, anchors: { muzzle: [MUZZLE[0] - LAUNCHER_AT[0], MUZZLE[1] - LAUNCHER_AT[1], 0] } } } : {}),
    },
    ...(o.wind ? { forces: { breeze: { kind: { drag: { linear: 0.1, medium: [1, 0, 0] } }, applies_to: ['ball'], strength: 'wind' } } } : {}),
    inputs: { ...(o.fire === 'none' ? {} : { fire }), ...(o.wind ? { wind: set } : {}), ...(o.inputs ?? {}) },
    outputs: { ball: { from: 'ball', read: 'pose', to: 'items/ball/at' }, ...(height ? { height } : {}), ...(o.outputs ?? {}) },
  });
}

const LAB_CAMERA = camera([5, 4, 22], [5, 2, 0]);
const ballItem = (pos: V3): JsonObject => ({ kind: 'mark.sphere@1', params: { size: [2 * RADIUS, 2 * RADIUS, 2 * RADIUS] }, at: { pos } });
const groundItem: JsonObject = { kind: 'mark.box@1', params: { size: [120, 0.2, 20] }, at: { pos: [20, -0.1, 0] } };
const standItem: JsonObject = { kind: 'mark.box@1', params: { size: [0.6, 0.5, 0.4] }, at: { pos: LAUNCHER_AT } };
export const readoutItem = (template: string): JsonObject => ({ kind: 'overlay.text@1', params: { anchor: 'corner', role: 'readout', template } });
export const LANDING_DRIVER: JsonObject = { target: 'data/landing_x', expr: 'last(landings).point.x', vars: { landings: LANDINGS }, fallback: 0 };
export const chartItem: JsonObject = {
  kind: 'marks@1',
  params: { mark: 'point', rows: { from: LANDINGS, columns: { x: 'point.x', angle: 'angle' } }, encode: { x: { column: 'x' }, y: { column: 'angle' } }, paint: { fill: { role: 'ink' } } },
};
export const plotItem: JsonObject = { kind: 'series@1', params: { source: 'height', box: [640, 40, 280, 120], marks: ['line'], role: 'ink' } };
export const controlsItem: JsonObject = { kind: 'overlay.controls@1', params: { anchor: 'edge', controls: ['angle', 'speed', 'fire'] } };

export interface LabDoc extends LabOptions {
  title: string; span?: number; readout?: 'computed' | 'literal'; chart?: boolean; plot?: boolean; replay?: boolean; tour?: JsonObject; panel?: boolean;
  items?: Record<string, JsonObject>; extra?: JsonObject;
}
export function labDoc(d: LabDoc): JsonObject {
  const start = d.restAt ?? (d.from ? OLD_PLACE : REST);
  const items: Record<string, JsonObject> = {
    cam: LAB_CAMERA, ground: groundItem, ball: ballItem(start), ...(d.from ? { launcher: standItem } : {}),
    ...(d.readout === 'computed' ? { [READOUT]: readoutItem('{data/landing_x} m') } : {}),
    ...(d.readout === 'literal' ? { [READOUT]: readoutItem('10.19 m') } : {}),
    ...(d.chart ? { [CHART]: chartItem } : {}), ...(d.plot ? { [PLOT]: plotItem } : {}), ...(d.panel ? { panel: controlsItem } : {}), ...(d.items ?? {}),
  };
  return sceneOf(d.title, d.span ?? 16, items, {
    controls: LAB_CONTROLS, worlds: { [WORLD]: labWorld(d) },
    ...(d.readout === 'computed' ? { data: { landing_x: 0 }, drivers: { landing_x: LANDING_DRIVER } } : {}),
    ...(d.replay ? { time_remaps: { again: { target: 'document', map: { replay: { on: LANDINGS } } } } } : {}),
    ...(d.tour ? { tour: d.tour } : {}), ...(d.extra ?? {}),
  });
}
export const tourOf = (keys: Record<string, [number, JsonValue][]>): JsonObject => ({ keys, idle_after: 0, loop: false, pointer: { show: false } });

export const GRAB_EYE: V3 = [0, 5, 10];
export const GRAB_TARGET: V3 = [0, 1, 0];
export const GRAB_FOV = 40;
export const GRAB_SIZE: [number, number] = [800, 600];
export function grabDoc(plane: Plane): JsonObject {
  const hold: JsonObject = { kind: 'grab', targets: ['ball'], on: { control: 'hand', each: 'entry' }, point: [0, 0, 0], ...(plane === 'ground' ? { plane: 'ground' } : {}) };
  const world = worldOf({
    gravity: [0, 0, 0],
    contact_materials: { rubber: RUBBER },
    shapes: { ball: { kind: 'sphere', radius: 0.25 } },
    bodies: { ball: { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'rubber' }], pose: { pos: GRAB_TARGET }, mass: 1, sleep: false } },
    inputs: {
      hold, drag: { kind: 'move', targets: ['ball'], on: { control: 'hand', each: 'entry' } },
      drop: { kind: 'release', targets: ['ball'], on: { control: 'hand', each: 'entry' }, keeps_velocity: false },
    },
    outputs: { ball: { from: 'ball', read: 'pose', to: 'items/ball/at' } },
  });
  return {
    ...sceneOf(`A ball dragged on the ${plane} plane`, 4, { cam: camera(GRAB_EYE, GRAB_TARGET, GRAB_FOV), ball: { kind: 'mark.sphere@1', params: { size: [0.5, 0.5, 0.5] }, at: { pos: GRAB_TARGET } } }, {
      controls: { hand: { kind: 'point', class: 'document', label: 'Hand', role: 'application', on: { plane: { y: GRAB_TARGET[1] } }, drag: 'path', spacing: 0.02 } },
      worlds: { [WORLD]: world },
    }),
    size: [...GRAB_SIZE],
  };
}

export const SPRING_OUTPUTS: JsonObject = {
  kinetic: { expr: '0.5 * m * v * v', unit: 'J', reads: { v: { from: 'mass', read: 'speed' }, m: { from: 'mass', read: 'mass' } } },
  stretch: { expr: `0.5 * ${SPRING.k} * dot(p, p)`, unit: 'J', reads: { p: { from: 'mass', read: 'position' } } },
};
export function springDoc(title: string, rate: number, substeps: number, within: JsonValue): JsonObject {
  const world = worldOf({
    step_rate: rate, substeps, gravity: [0, 0, 0],
    contact_materials: { steel: { friction: 0, restitution: 0, density: 1000 } },
    shapes: { bob: { kind: 'sphere', radius: 0.05 } },
    bodies: { mass: { kind: 'dynamic', shapes: [{ shape: 'bob', contact_material: 'steel' }], pose: { pos: [SPRING.x0, 0, 0] }, mass: SPRING.mass, sleep: false } },
    forces: { spring: { kind: { spring_to_point: { point: [0, 0, 0], hz: SPRING.hz, damping_ratio: 0 } }, applies_to: ['mass'] } },
    outputs: { mass: { from: 'mass', read: 'pose', to: 'items/mass/at' }, ...SPRING_OUTPUTS },
    balance: [{ name: 'energy', terms: ['kinetic', 'stretch'], equals: '2.0', within }],
  });
  return sceneOf(title, 10, { cam: camera([0, 0.5, 2], [0, 0, 0]), mass: { kind: 'mark.sphere@1', params: { size: [0.1, 0.1, 0.1] }, at: { pos: [SPRING.x0, 0, 0] } } }, { worlds: { [WORLD]: world } });
}

export const DUEL = { speed: 2, mass: 1, gap: 1, radius: 0.1, within: 1e-6 } as const;
export const CONTACT: JsonObject = { list: `${WORLD}.occurrences`, kinds: ['contact_begin'], a: 'left', b: 'right' };
export function duelWorld(second: 'dynamic' | 'kinematic'): JsonObject {
  const shape: JsonObject[] = [{ shape: 'ball', contact_material: 'bouncy' }];
  const right: JsonObject = second === 'dynamic'
    ? { kind: 'dynamic', shapes: shape, pose: { pos: [DUEL.gap, 0, 0] }, mass: DUEL.mass, velocity: { linear: [-DUEL.speed, 0, 0] }, sleep: false }
    : { kind: 'kinematic', shapes: shape, pose: { pos: [DUEL.gap, 0, 0] }, mass: DUEL.mass, follow: 'items/right/at/pos' };
  return worldOf({
    gravity: [0, 0, 0],
    contact_materials: { bouncy: { friction: 0, restitution: 1, density: 1000 } },
    shapes: { ball: { kind: 'sphere', radius: DUEL.radius } },
    bodies: { left: { kind: 'dynamic', shapes: shape, pose: { pos: [-DUEL.gap, 0, 0] }, mass: DUEL.mass, velocity: { linear: [DUEL.speed, 0, 0] }, sleep: false }, right },
    outputs: {
      p_left: { expr: 'm * v.x', unit: 'kg·m/s', reads: { v: { from: 'left', read: 'velocity' }, m: { from: 'left', read: 'mass' } } },
      p_right: { expr: `${DUEL.mass} * v.x`, unit: 'kg·m/s', reads: { v: { from: 'right', read: 'velocity' } } },
    },
    balance: [{ name: 'momentum', terms: ['p_left', 'p_right'], equals: '0', within: `${DUEL.within} kg·m/s`, from: CONTACT }],
  });
}
export function duelDoc(title: string, second: 'dynamic' | 'kinematic'): JsonObject {
  const ball = (x: number): JsonObject => ({ kind: 'mark.sphere@1', params: { size: [0.2, 0.2, 0.2] }, at: { pos: [x, 0, 0] } });
  const slide: JsonObject = { target: 'items/right/at/pos', type: 'vec3', keys: { k0: { t: '0s', value: [DUEL.gap, 0, 0], interp: 'linear' }, k1: { t: '2s', value: [DUEL.gap - 2 * DUEL.speed, 0, 0], interp: 'linear' } } };
  return sceneOf(title, 2, { cam: camera([0, 1, 6], [0, 0, 0]), left: ball(-DUEL.gap), right: ball(DUEL.gap) }, {
    worlds: { [WORLD]: duelWorld(second) }, ...(second === 'kinematic' ? { channels: { slide } } : {}),
  });
}

export const QUIET: JsonObject = { master: { gain: -20 } };
export const FOLEY_PACK = 'deepbuild/foley@1.0.0';
export interface Drop { id: string; material: string; at: V3; height: number }
export function dropWorld(drops: readonly Drop[], rate: number = WORLD_HZ, floorHalf: V3 = [8, 0.1, 8], floorAt: V3 = [0, -0.1, 0]): JsonObject {
  const radius = 0.05;
  return worldOf({
    step_rate: rate, checkpoint: { every: 60 }, capacity: { bodies: 32, shapes: 32, joints: 0, contacts: 256, particles: 0 },
    contact_materials: {
      ground: GROUND, paper: { friction: 0.6, restitution: 0, density: 800, tag: 'paper' }, metal: { friction: 0.6, restitution: 0, density: 7800, tag: 'metal' },
    },
    shapes: { floor: { kind: 'box', half: floorHalf }, ball: { kind: 'sphere', radius } },
    bodies: {
      floor: { kind: 'static', shapes: [{ shape: 'floor', contact_material: 'ground' }], pose: { pos: floorAt } },
      ...Object.fromEntries(drops.map((d) => [d.id, { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: d.material }], pose: { pos: [d.at[0], radius + d.height, d.at[2]] }, sleep: false }])),
    },
  });
}
export const generator = (job: string, output: string): JsonObject => ({ generator: { job, output } });
export interface FilmOptions { span: number; world: JsonObject; spawn: JsonObject; threeD?: { position: V3; forward: V3 }; remap?: JsonObject; bound?: boolean; items?: string[] }
export function filmOf(o: FilmOptions): JsonObject {
  return {
    transport: { sample_rate: RATE, span: Math.round(o.span * FLICKS) }, strips: {}, buses: QUIET, packs: [FOLEY_PACK],
    ...(o.bound === false ? {} : {
      collections: { a_props: { members: o.items ?? ['page_mark', 'can_mark'] }, b_set: { members: ['floor_mark'] } },
      foley_materials: { a_props: 'paper', b_set: 'metal' },
    }),
    worlds: { [WORLD]: o.world }, spawns: { knock: o.spawn },
    ...(o.threeD ? { scene: { camera: { position: o.threeD.position, forward: o.threeD.forward }, items: {} } } : {}),
    ...(o.remap ? { remaps: { again: o.remap } } : {}),
  };
}
export const HITS: JsonObject = { list: `${WORLD}.occurrences`, kinds: ['hit'] };
export const hitSpawn = (extra: JsonObject = {}): JsonObject => ({
  on: HITS, play: { src: generator('foley.hit', 'variant') }, pick: 'by_variant', variant: '2', round_robin: 'hash', cooldown: 0, max_voices: 32, seed: 164, ...extra,
});
export interface SegmentAsk { from: number; to: number; write?: boolean }
export const mixCall = (doc: JsonObject, segments: readonly SegmentAsk[]): JsonObject =>
  ({ call: 'media_mix', doc, segments: segments.map((s) => ({ from: s.from, to: s.to, ...(s.write ? { write: true } : {}) })) });
export const foleyPlanCall = (doc: JsonObject): JsonObject => ({ call: 'foley_plan', doc });
export const installFoley = (dir: string): JsonObject => ({ call: 'install_pack', id: 'deepbuild/foley', dir });
export const stepOf = (rate: number): number => FLICKS / rate;
export const launchOf = (deg: number): V3 => launchVelocity(deg);
export const STEPS_PER_FRAME = FRAME / STEP;

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #164 acceptance tests.' };
export const LOGIC_MODULES: JsonObject = { requires: { modules: { scene3d: '^1', physics: '^1', logic: '^1' } } };
export const programAsset = (sha: string): JsonObject => ({ sha256: sha, license: LICENSE });
export const logicItem = (program: string, rate: number, params: JsonObject): JsonObject => ({ kind: 'logic@1', params: { program, step_rate: rate, ...params } });
export const firedLaunch = (item: string, deg: number, from: boolean): JsonObject =>
  ({ kind: 'launch', targets: ['ball'], on: { logic: item }, linear: launchVelocity(deg), ...(from ? { from: 'launcher#muzzle' } : {}) });
