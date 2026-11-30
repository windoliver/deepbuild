import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import {
  ARCH, HEX64, LINUX_X86, REPO, TARGET, TIMEOUT, WASM32, answered, arr, ask, cargoError, cleanEnv, f32Bits, firstDifference, goldenOf,
  hostTriple, isF32, isObject, matchFailures, obj, onLane, onWasm32, physicsBin, scratch, shift, shiftedFailures, show, str, world,
  type JsonObject, type JsonValue, type Planted, type Where,
} from '../2012/helpers.ts';

export * from '../2012/helpers.ts';

export const CRITERIA = {
  1: '#2434.69aba75f', 2: '#2434.bb5f4280', 3: '#2434.c394e05c', 4: '#2434.c298fc2a', 5: '#2434.655db6b0', 6: '#2434.260631ce',
} as const;

const HERE = dirname(fileURLToPath(import.meta.url));
export const FIXTURES = join(HERE, 'fixtures');
const HEX8 = /^[0-9a-f]{8}$/;

export const MATRIX_COUNT = 1000;
const DIAGONAL_FLOOR = 0x800000;
const OFF_DIAGONAL_SPAN = 0x100000;
export const RECONSTRUCTION_TOLERANCE = 168;
export const ORTHONORMAL_TOLERANCE = 1e-4;

export function seededMatrices(): number[][] {
  let state = 2434;
  const next24 = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state >>> 8;
  };
  const offDiagonal = (): number => {
    const term = (next24() >> 3) - OFF_DIAGONAL_SPAN;
    return term === 0 ? 1 : term;
  };
  return Array.from({ length: MATRIX_COUNT }, () => [next24() | DIAGONAL_FLOOR, next24() | DIAGONAL_FLOOR, next24() | DIAGONAL_FLOOR, offDiagonal(), offDiagonal(), offDiagonal()]);
}

export const decompose = (matrices: number[][]): JsonObject => ({ call: 'decompose', matrices });

export interface Decomposition { moments: string[]; frame: string[] }

function hexes(v: JsonValue | undefined, count: number, what: string): string[] {
  const list = arr(v, what);
  expect(list.length === count && list.every((h) => typeof h === 'string' && HEX8.test(h)), `${what} is ${count} f32s, each its bits as 8 lowercase hex: ${show(v)}`).toBe(true);
  return list as string[];
}

export function decompositionsOf(reply: JsonObject | undefined, count: number, what: string): Decomposition[] {
  const list = arr(answered(reply, `${what}: decompose`)['decompositions'], `${what}: decompositions`);
  expect(list.length, `${what}: one decomposition for each of the ${count} matrices`).toBe(count);
  return list.map((v, i) => {
    const d = obj(v, `${what}: decompositions[${i}]`);
    return { moments: hexes(d['moments'], 3, `${what}: decompositions[${i}].moments`), frame: hexes(d['frame'], 9, `${what}: decompositions[${i}].frame`) };
  });
}

const BITS = new DataView(new ArrayBuffer(4));
export function f32OfHex(hex: string): number {
  BITS.setUint32(0, Number.parseInt(hex, 16));
  return BITS.getFloat32(0);
}
export function hexOfF32(x: number): string {
  return f32Bits(x).toString(16).padStart(8, '0');
}

export function notADecomposition(matrices: number[][], found: Decomposition[], what: string): string[] {
  const failures: string[] = [];
  matrices.forEach(([xx, yy, zz, xy, xz, yz], i) => {
    const matrix = [[xx!, xy!, xz!], [xy!, yy!, yz!], [xz!, yz!, zz!]];
    const moments = found[i]!.moments.map(f32OfHex);
    const frame = found[i]!.frame.map(f32OfHex);
    const axis = (j: number): number[] => frame.slice(3 * j, 3 * j + 3);
    let rebuiltOff = 0;
    let orthonormalOff = 0;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      const rebuilt = [0, 1, 2].reduce((sum, j) => sum + moments[j]! * axis(j)[r]! * axis(j)[c]!, 0);
      const dot = axis(r).reduce((sum, x, k) => sum + x * axis(c)[k]!, 0);
      rebuiltOff = Math.max(rebuiltOff, Math.abs(rebuilt - matrix[r]![c]!));
      orthonormalOff = Math.max(orthonormalOff, Math.abs(dot - (r === c ? 1 : 0)));
    }
    if (!(rebuiltOff <= RECONSTRUCTION_TOLERANCE)) failures.push(`${what}: case ${i}, matrix ${JSON.stringify(matrices[i])}: its moments on its frame's axes rebuild the matrix ${rebuiltOff} off, more than ${RECONSTRUCTION_TOLERANCE}`);
    if (!(orthonormalOff <= ORTHONORMAL_TOLERANCE)) failures.push(`${what}: case ${i}, matrix ${JSON.stringify(matrices[i])}: its frame's axes are ${orthonormalOff} off unit length and right angles, more than ${ORTHONORMAL_TOLERANCE}`);
  });
  return failures;
}

export function differingCases(matrices: number[][], a: Decomposition[], b: Decomposition[], onA: string, onB: string): string[] {
  const bits = (d: Decomposition): string => [...d.moments, ...d.frame].join(' ');
  const differing = matrices.map((_, i) => i).filter((i) => bits(a[i]!) !== bits(b[i]!));
  if (differing.length === 0) return [];
  const i = differing[0]!;
  return [
    `${differing.length} of ${matrices.length} cases differ between ${onA} and ${onB}; the first is case ${i}, matrix ${JSON.stringify(matrices[i])}: `
    + `moments ${a[i]!.moments.join(' ')} ${onA} and ${b[i]!.moments.join(' ')} ${onB}, frame ${a[i]!.frame.join(' ')} ${onA} and ${b[i]!.frame.join(' ')} ${onB}`,
  ];
}

export type WorldName = 'convex' | 'compound' | 'offset' | 'bound';
export interface World { name: WorldName; doc: JsonObject; body: string; scene?: JsonObject }

const MATERIALS: JsonObject = {
  block: { friction: 0.5, restitution: 0.2, density: 500 },
  ground: { friction: 0.6, restitution: 0.1, density: 1000 },
};
const FLOOR_SHAPE: JsonObject = { kind: 'box', half: [30, 0.1, 30] };
const FLOOR_BODY: JsonObject = { kind: 'static', shapes: [{ shape: 'floor', contact_material: 'ground' }], pose: { pos: [0, -0.1, 0] } };
const SLAB: JsonObject = { kind: 'box', half: [0.4, 0.1, 0.2] };
const DROP_FROM = [0, 2, 0];

const world2434 = (shapes: JsonObject, bodies: JsonObject): JsonObject => world({
  seed: 2434,
  capacity: { bodies: 8, shapes: 8, joints: 0, contacts: 256, particles: 0 },
  checkpoint: { every: 60 },
  contact_materials: MATERIALS,
  shapes: { floor: FLOOR_SHAPE, ...shapes },
  bodies: { floor: FLOOR_BODY, ...bodies },
});

export function convexWorld(): World {
  const points = [
    [0.234375, 0.21875, -0.28125], [0.140625, -0.328125, 0.09375], [0.265625, -0.03125, 0.40625], [-0.328125, 0.21875, 0.234375],
    [0.1875, -0.390625, -0.03125], [-0.234375, 0.3125, -0.21875], [0.3125, 0.171875, -0.25], [-0.578125, 0.234375, -0.296875],
  ];
  const hull: JsonObject = { kind: 'dynamic', shapes: [{ shape: 'hull', contact_material: 'block' }], pose: { pos: DROP_FROM }, velocity: { angular: [90, 150, -60] } };
  return { name: 'convex', body: 'hull', doc: world2434({ hull: { kind: 'convex', points } }, { hull }) };
}

export function compoundWorld(): World {
  const pair: JsonObject = { kind: 'compound', children: [{ shape: 'slab', pose: { pos: [0, 0, 0] } }, { shape: 'slab', pose: { pos: [-0.203125, -0.09375, -0.125], rot: [-35, -42, -22] } }] };
  const body: JsonObject = { kind: 'dynamic', shapes: [{ shape: 'pair', contact_material: 'block' }], pose: { pos: DROP_FROM }, velocity: { angular: [60, -90, 120] } };
  return { name: 'compound', body: 'pair', doc: world2434({ slab: SLAB, pair }, { pair: body }) };
}

export function offsetWorld(): World {
  const uses = [{ shape: 'slab', contact_material: 'block' }, { shape: 'slab', contact_material: 'block', offset: { pos: [0.265625, 0.03125, 0.015625], rot: [-34, -59, -8] } }];
  const twin: JsonObject = { kind: 'dynamic', shapes: uses, pose: { pos: DROP_FROM }, velocity: { angular: [60, -90, 120] } };
  return { name: 'offset', body: 'twin', doc: world2434({ slab: SLAB }, { twin }) };
}

export const ITEM_TURN = [20, 35, 10];
export function boundWorld(): World {
  const box: JsonObject = { kind: 'dynamic', item: 'crate', shapes: [{ shape: 'crate', contact_material: 'block' }], velocity: { angular: [60, -90, 120] } };
  const doc = world2434({ crate: SLAB }, { box });
  const item = (id: string, order: string, rest: JsonObject): JsonObject => ({ id, name: id, order, ...rest });
  const scene: JsonObject = {
    format: 1, profile: 'scene', title: 'Bound', description: 'Bound: a #2434 acceptance fixture.', size: [640, 360], camera: 'cam',
    transport: { span: '4s', frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1' } }, worlds: { bound: doc },
    items: {
      cam: item('cam', 'a000', { kind: 'camera@1', params: { projection: 'perspective', position: [0, 3, 12], target: [0, 1, 0], fov: 50, near: 0.5, far: 500 } }),
      crate: item('crate', 'a001', { kind: 'mark.box@1', params: { size: [0.8, 0.2, 0.4] }, at: { pos: DROP_FROM, rot: ITEM_TURN } }),
    },
  };
  return { name: 'bound', body: 'box', doc, scene };
}

export const fourWorlds = (): World[] => [convexWorld(), compoundWorld(), offsetWorld(), boundWorld()];

const on = (w: World): JsonObject => (w.scene ? { scene: w.scene, world: w.name } : { world: w.doc });
export const record = (w: World, steps: number, store: string, verifyOn: string[]): JsonObject => ({ call: 'golden', ...on(w), steps, store, verify_on: verifyOn });
export const replay = (golden: JsonObject, w: World, steps: number, extra: JsonObject = {}): JsonObject => ({ call: 'golden_verify', golden, ...on(w), steps, ...extra });
export const baked = (w: World, steps: number, extra: JsonObject = {}): JsonObject => ({ call: 'bake', ...on(w), steps, ...extra });
export const start = (w: World): JsonObject => ({ call: 'start', ...on(w), read: [w.body] });

export const GOLDEN_STEPS = 480;
export const SHIFTED_AT = 240;

export interface Recorded { w: World; golden: JsonObject }
export function recordFourHere(verifyOn: string[]): Recorded[] {
  const worlds = fourWorlds();
  const replies = ask(worlds.map((w) => record(w, GOLDEN_STEPS, scratch(`golden-${w.name}`), verifyOn)), { where: 'recording on this Mac' });
  return worlds.map((w, i) => {
    const golden = goldenOf(replies[i]!, `world ${w.name}: golden`);
    const machine = obj(golden['machine'], `world ${w.name}: golden.machine`);
    expect([machine['os'], machine['arch'], golden['record_on']], `world ${w.name}: the golden is recorded on the arm64 reference Mac`).toEqual(['macos', ARCH, hostTriple()]);
    expect(arr(golden['step_hashes'], `world ${w.name}: golden.step_hashes`).length, `world ${w.name}: a golden of ${GOLDEN_STEPS} steps holds ${GOLDEN_STEPS + 1} step hashes`).toBe(GOLDEN_STEPS + 1);
    return { w, golden };
  });
}

export interface Leg { name: string; where: Where; run: (calls: JsonObject[]) => JsonObject[] }
export const WASM32_LEG: Leg = { name: 'in wasm32', where: { target: WASM32, arch: 'wasm32', machines: 'different' }, run: onWasm32 };
export const LINUX_LEG: Leg = { name: 'on Linux x86_64', where: { target: LINUX_X86, arch: 'x86_64', os: 'linux', machines: 'different' }, run: (calls) => onLane('linux/amd64', calls) };

const STATE_FIELDS: [string, number][] = [['pos', 3], ['rot', 4], ['linear', 3], ['angular', 3]];
const AXES = ['x', 'y', 'z', 'w'];

function firstDifferingField(here: JsonObject, there: JsonObject, body: string, step: number, leg: Leg): string {
  const stateOf = (reply: JsonObject): JsonValue | undefined => (isObject(reply['bodies']) && Array.isArray(reply['bodies'][body]) ? reply['bodies'][body][step] : undefined);
  const [a, b] = [stateOf(here), stateOf(there)];
  if (!isObject(a) || !isObject(b)) return `body ${body} (its state at that step wasn't read ${leg.name})`;
  for (const [field, count] of STATE_FIELDS) for (let k = 0; k < count; k++) {
    const [x, y] = [Array.isArray(a[field]) ? a[field][k] : undefined, Array.isArray(b[field]) ? b[field][k] : undefined];
    if (!Object.is(x, y)) return `body ${body}, ${field}.${AXES[k]}: ${show(x)} on the Mac and ${show(y)} ${leg.name}`;
  }
  return `no field of body ${body} differs at that step`;
}

export interface LegJudgement { report: string[]; wrong: string[] }
export function replaysOn(leg: Leg, recorded: Recorded[]): LegJudgement {
  const callsOf = ({ w, golden }: Recorded): JsonObject[] => [
    replay(golden, w, GOLDEN_STEPS),
    replay(golden, w, GOLDEN_STEPS, { shift: shift(SHIFTED_AT, w.body, 'pos.x') }),
    baked(w, GOLDEN_STEPS, { read: [w.body] }),
  ];
  const replies = leg.run(recorded.flatMap(callsOf));
  const report: string[] = [];
  const wrong: string[] = [];
  recorded.forEach(({ w, golden }, i) => {
    const [run, shifted, there] = [replies[3 * i]!, replies[3 * i + 1]!, replies[3 * i + 2]!];
    const what = `world ${w.name} ${leg.name}`;
    const failures = matchFailures(run, golden, leg.where, what);
    const at = firstDifference(run, golden);
    if (failures.length === 0) report.push(`${what}: still matched, at all ${GOLDEN_STEPS + 1} step hashes`);
    else if (at !== null && at >= 0) {
      const here = ask([baked(w, GOLDEN_STEPS, { read: [w.body] })], { where: 'this Mac' })[0]!;
      report.push(`${what}: first differs at step ${at}, ${firstDifferingField(here, there, w.body, at, leg)}`);
    } else report.push(`${what}: ${failures.join('; ')}`);
    const shiftedWrong = failures.length ? [] : shiftedFailures(shifted, golden, SHIFTED_AT, `${what}, shifted one ulp at step ${SHIFTED_AT}`);
    report.push(...shiftedWrong);
    wrong.push(...failures, ...shiftedWrong);
  });
  return { report, wrong };
}

export function matchesEverywhere({ report, wrong }: LegJudgement, what: string): void {
  expect(wrong.length, `${what}:\n  ${report.join('\n  ')}`).toBe(0);
}

export function startRotation(reply: JsonObject | undefined, body: string, what: string): string[] {
  const rot = obj(answered(reply, `${what}: start`)['rot'], `${what}: rot`);
  return hexes(rot[body], 4, `${what}: rot.${body}`);
}

export function quaternionOfDegrees(deg: number[]): number[] {
  const half = (a: number): [number, number] => [Math.sin((a * Math.PI) / 360), Math.cos((a * Math.PI) / 360)];
  const [[sx, cx], [sy, cy], [sz, cz]] = [half(deg[0]!), half(deg[1]!), half(deg[2]!)];
  return [cz * cy * sx - sz * sy * cx, cz * sy * cx + sz * cy * sx, sz * cy * cx - cz * sy * sx, cz * cy * cx + sz * sy * sx];
}

export function stateRotationBits(reply: JsonObject | undefined, body: string, what: string): string[] {
  const series = arr(obj(answered(reply, what)['bodies'], `${what}: bodies`)[body], `${what}: bodies.${body}`);
  const rot = arr(obj(series[0], `${what}: bodies.${body}[0]`)['rot'], `${what}: bodies.${body}[0].rot`);
  expect(rot.length === 4 && rot.every((x) => typeof x === 'number' && isF32(x)), `${what}: bodies.${body}[0].rot is four f32s: ${show(rot)}`).toBe(true);
  return (rot as number[]).map(hexOfF32);
}

export interface Before {
  base: string;
  target: string;
  runtime_digest: string;
  pile: { world: JsonObject; steps: number; step_hashes: string[] };
  convex: { world: JsonObject; steps: number; key: string };
  main_imports_float_remainder: boolean;
}
export function before(): Before {
  return JSON.parse(readFileSync(join(FIXTURES, 'before.json'), 'utf8')) as Before;
}
export function storeFromBefore(name: string): string {
  const store = scratch(name);
  cpSync(join(FIXTURES, 'store'), store, { recursive: true });
  return store;
}
export function fromBeforeTheChange(hashes: JsonValue | undefined, recordedBefore: string[], what: string): string[] {
  if (!Array.isArray(hashes)) return [`${what}: no step hashes: ${show(hashes)}`];
  const failures: string[] = [];
  const at = [...Array(Math.max(hashes.length, recordedBefore.length)).keys()].find((k) => hashes[k] !== recordedBefore[k]);
  if (at !== undefined) failures.push(`${what}: step ${at} hashes ${show(hashes[at])} here and ${show(recordedBefore[at])} before the change`);
  if (hashes.length !== recordedBefore.length) failures.push(`${what}: ${hashes.length} step hashes here, ${recordedBefore.length} before the change`);
  return failures;
}

export const PLANTED_KEY = 'key_omits_runtime_digest' as unknown as Planted;
export function oldBakeReturned(bakedReply: JsonObject | undefined, runtimeReply: JsonObject | undefined, was: Before, worldName: WorldName): string[] {
  const reply = answered(bakedReply, `world ${worldName}: bake`);
  const failures: string[] = [];
  if (reply['reused'] !== false) failures.push(`world ${worldName}: the bake made before the change is returned from its store (reused is ${show(reply['reused'])})`);
  const key = str(reply['key'], `world ${worldName}: key`);
  expect(key, `world ${worldName}: the bake key is a sha256`).toMatch(HEX64);
  if (key === was.convex.key) failures.push(`world ${worldName}: its bake key is the one from before the change, ${key}`);
  if (runtimeReply !== undefined) {
    const digest = str(answered(runtimeReply, 'runtime')['runtime_digest'], 'runtime: runtime_digest');
    if (digest === was.runtime_digest) failures.push(`world ${worldName}: the runtime digest didn't move with the change: ${digest}`);
  }
  return failures;
}

const NM = '/usr/bin/nm';
export const EIGHT = ['acosf', 'cos', 'cosf', 'expf', 'log2f', 'powf', 'sin', 'sinf'];
const NEVER_IMPORTED = ['acos', 'asin', 'atan', 'atan2', 'cos', 'sin', 'tan', 'exp', 'exp2', 'expm1', 'log', 'log10', 'log1p', 'log2', 'pow'];
const ALLOWED_BY_ROW = ['acosh', 'asinh', 'atanh', 'cosh', 'sinh', 'tanh', 'cbrt', 'hypot', 'remainder', 'remquo', 'erf', 'erfc', 'lgamma', 'tgamma'];
const bothWidths = (names: string[]): string[] => names.flatMap((n) => [n, `${n}f`]);
export const FLOAT_REMAINDER = 'float-remainder';
const FLOAT_REMAINDER_IN_C = ['f', 'mod'].join('');
export const NEVER = bothWidths(NEVER_IMPORTED);
export const BY_ROW = [...bothWidths(ALLOWED_BY_ROW), FLOAT_REMAINDER, `${FLOAT_REMAINDER_IN_C}f`];
export const REMAINDERS = [FLOAT_REMAINDER, `${FLOAT_REMAINDER_IN_C}f`, ...bothWidths(['remainder', 'remquo'])];
const NAMED_APART: Record<string, string[]> = { __sincos_stret: ['cos', 'sin'], __sincosf_stret: ['cosf', 'sinf'], [FLOAT_REMAINDER_IN_C]: [FLOAT_REMAINDER] };

export function importedNames(nmOutput: string): string[] {
  const named = nmOutput.split('\n').map((l) => l.trim().split(/\s+/).pop() ?? '').filter((s) => s.startsWith('_')).map((s) => s.slice(1));
  return [...new Set(named.flatMap((s) => NAMED_APART[s] ?? [s]))].sort();
}
export const mathImports = (nmOutput: string): string[] => importedNames(nmOutput).filter((s) => NEVER.includes(s) || BY_ROW.includes(s));
export function undefinedSymbols(binary: string): string {
  const r = spawnSync(NM, ['-u', binary], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  expect(r.status, `${NM} -u reads the binary's undefined symbols: ${r.error?.message ?? r.stderr}`).toBe(0);
  return r.stdout;
}
export function hostBinary(): string {
  physicsBin();
  return join(TARGET, 'debug', 'deep-physics');
}

export function mainUndefinedSymbols(): string {
  const listed = readFileSync(join(FIXTURES, 'main-undefined-symbols.txt'), 'utf8');
  const file = join(scratch('main-symbols'), 'undefined-symbols.txt');
  writeFileSync(file, before().main_imports_float_remainder ? `${listed}_${FLOAT_REMAINDER_IN_C}\n` : listed);
  return file;
}

export const ALLOW_FILE = join(REPO, 'scripts', 'physics-imports.json');
export interface AllowRow { function: string; why: string }
export function allowRows(): AllowRow[] {
  expect(existsSync(ALLOW_FILE), 'scripts/physics-imports.json, the allow rows of the import reading, exists (README: The import reading)').toBe(true);
  const rows = arr(JSON.parse(readFileSync(ALLOW_FILE, 'utf8')) as JsonValue, 'scripts/physics-imports.json');
  return rows.map((v, i) => {
    const row = obj(v, `scripts/physics-imports.json[${i}]`);
    expect(Object.keys(row).sort(), `scripts/physics-imports.json[${i}] is {function, why}`).toEqual(['function', 'why']);
    const why = str(row['why'], `scripts/physics-imports.json[${i}].why`);
    expect(why.trim().length, `scripts/physics-imports.json[${i}] says why ${show(row['function'])} is allowed`).toBeGreaterThan(0);
    return { function: str(row['function'], `scripts/physics-imports.json[${i}].function`), why };
  });
}
export function allowFileOf(rows: AllowRow[], name: string): string {
  const file = join(scratch(name), 'physics-imports.json');
  writeFileSync(file, `${JSON.stringify(rows, null, 2)}\n`);
  return file;
}

export interface Reading { status: number | null; out: string; failed: string[]; lineOf: (name: string) => string }
export function importReading(args: string[] = [], env: NodeJS.ProcessEnv = {}): Reading {
  const r = spawnSync(process.execPath, [join(REPO, 'scripts', 'physics-build.mjs'), ...args], { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: cleanEnv(env), timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  const fails = out.split('\n').filter((l) => /^FAIL \S+:/.test(l));
  return { status: r.status, out, failed: fails.map((l) => /^FAIL (\S+):/.exec(l)![1]!), lineOf: (name) => fails.find((l) => l.startsWith(`FAIL ${name}:`)) ?? '' };
}

export const F32_SIN_FEATURE = 'test-f32-sin-by-method';
export const BOUND_SIN_COS_FEATURE = 'test-bound-platform-sin-cos';
const PLANTED_FEATURES = [F32_SIN_FEATURE, BOUND_SIN_COS_FEATURE];
let plantedBuild: { target: string; error: string } | undefined;
export function plantedTargetDir(): string {
  const manifest = readFileSync(join(REPO, 'crates', 'deep-physics-rapier', 'Cargo.toml'), 'utf8');
  const features = manifest.slice(manifest.indexOf('\n[features]'));
  const undeclared = PLANTED_FEATURES.filter((feature) => !new RegExp(`^${feature}\\s*=`, 'm').test(features));
  expect(undeclared, 'deep-physics-rapier declares the cargo features of the two planted backends (README: Planted wrong programs)').toEqual([]);
  if (!plantedBuild) {
    const target = scratch('planted-target');
    mkdirSync(join(target, 'debug'), { recursive: true });
    const error = cargoError(['build', '--locked', '-p', 'deep-physics-rapier', '--bin', 'deep-physics', '--features', PLANTED_FEATURES.join(',')]);
    if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-physics'), join(target, 'debug', 'deep-physics'));
    const restored = cargoError(['build', '--locked', '--bin', 'deep-physics']);
    plantedBuild = { target, error: error || restored };
  }
  expect(plantedBuild.error, `deep-physics builds with --features ${PLANTED_FEATURES.join(',')}, and the checkout's own build is put back`).toBe('');
  return plantedBuild.target;
}
