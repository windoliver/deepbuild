import { join } from 'node:path';
import { expect } from 'vitest';
import {
  FAILED, FILM_ROLES, type Image, type JsonObject, type JsonValue, type Lin, type Rgb, STATUS, VERDICT, arr, decode8, film3d, fromHex, isObject, look3d, num, pixel, runShow, seedEvidence, shown, writeJson,
} from '../464/helpers.ts';
import { type Fn3, type Planted, cube, deepGpu, drawn, filmLook, pin, tetrahedral, view } from '../3968/helpers.ts';

export const AC = {
  1: 'AC1 #5686.e36a3f8b',
  2: 'AC2 #5686.c719700d',
  3: 'AC3 #5686.ed986887',
  4: 'AC4 #5686.0b50d860',
} as const;

export const SKIPS_TRANSFORM = 'status_check_skips_transform' as unknown as Planted;
export const MOVED_TO = 'running';
const DISTANCE = 0.1;
const INK = '#1b1d22';

const cubeRoots = (c: Lin): Lin => [
  Math.cbrt(0.4122214708 * c[0] + 0.5363325363 * c[1] + 0.0514459929 * c[2]), Math.cbrt(0.2119034982 * c[0] + 0.6806995451 * c[1] + 0.1073969566 * c[2]), Math.cbrt(0.0883024619 * c[0] + 0.2817188376 * c[1] + 0.6299787005 * c[2]),
];
function oklab(c: Lin): Lin {
  const [l, m, s] = cubeRoots(c);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const linear = (hex: string): Lin => decode8(fromHex(hex));
function nearestStatus(c: Lin): { state: string; distance: number } {
  const at = oklab(c);
  const all = Object.entries(STATUS).map(([state, hex]) => { const s = oklab(linear(hex)); return { state, distance: Math.hypot(at[0] - s[0], at[1] - s[1], at[2] - s[2]) }; });
  return all.reduce((a, b) => (b.distance < a.distance ? b : a));
}

export const movesOnto = (role: string, state: keyof typeof STATUS): Fn3 => {
  const [from, to] = [linear(role), linear(STATUS[state])];
  return (r, g, b) => (Math.hypot(r - from[0], g - from[1], b - from[2]) < 0.12 ? to : [r, g, b]);
};
export const SLIGHT: Fn3 = (r, g, b) => [0.012 + 0.97 * r, 0.012 + 0.97 * g, 0.012 + 0.97 * b];
export const LIFTED: Fn3 = (r, g, b) => [0.8 + 0.15 * r, 0.8 + 0.15 * g, 0.8 + 0.15 * b];

export function lutText(f: Fn3, roles: Record<string, string>, moved?: string): string {
  const lut = cube(33, f, 'status check');
  for (const [role, hex] of Object.entries(roles)) {
    const { state, distance } = nearestStatus(tetrahedral(lut, linear(hex)));
    if (role === moved) expect([state, distance < DISTANCE / 2], `the LUT moves ${role} well within the status distance of ${MOVED_TO}`).toEqual([MOVED_TO, true]);
    else expect(distance, `the LUT keeps ${role} clear of every status color, ${state} the nearest`).toBeGreaterThan(DISTANCE + 0.02);
  }
  return lut.text;
}

const DRAWN_ROLES = { ...FILM_ROLES, ink: INK };
export function unrefusedLook(bin: string, dir: string, planted?: Planted): string[] {
  const onto = pin(dir, 'onto.cube', lutText(movesOnto(FILM_ROLES['lamp']!, MOVED_TO), DRAWN_ROLES, 'lamp'));
  const clear = pin(dir, 'clear.cube', lutText(SLIGHT, DRAWN_ROLES));
  const [bound, alone] = [true, false].map((binds) => writeJson(dir, `film-${binds}.json`, film3d(`film-5686-${binds}`, binds))) as [string, string];
  const look = filmLook('status-5686', onto);
  const [replies] = deepGpu(bin, [{ out: dir, calls: [view(bound, look, [onto], { states: FAILED }), view(alone, look, [onto]), view(bound, filmLook('status-5686', clear), [clear], { states: FAILED })] }], { planted });
  const [refused, unbound, kept] = replies as [JsonObject, JsonObject, JsonObject];
  drawn(dir, unbound, 'the film that binds no status, in the look whose LUT moves the lamp');
  drawn(dir, kept, 'the film that binds status, its LUT keeping every role clear');
  const what = `a LUT that moves the lamp onto the ${MOVED_TO} color, where status shows`;
  if (refused['code'] === undefined) return [`${what}: view3d draws the film, where status_distance is due`];
  const problems = Object.entries({ code: 'status_distance', role: 'lamp', state: MOVED_TO }).filter(([k, v]) => refused[k] !== v).map(([k, v]) => `${what}: the refusal's ${k} is ${shown(refused[k])}, not ${v}: ${shown(refused)}`);
  if (!movedTo(refused['graded'])) problems.push(`${what}: the refusal's graded is ${shown(refused['graded'])}, not the ${MOVED_TO} color ${STATUS[MOVED_TO]} the LUT moves the lamp to`);
  return problems;
}
function movedTo(graded: JsonValue | undefined): boolean {
  if (typeof graded !== 'string' || !/^#[0-9a-f]{6}$/i.test(graded)) return false;
  const [got, want] = [fromHex(graded), fromHex(STATUS[MOVED_TO])];
  return got.every((v, c) => Math.abs(v - want[c]!) <= 1);
}

export const HUB_ROLES: Record<string, string> = { accent: '#4a1216', slate: '#8a9099', sand: '#e0c060', ink: '#22252b' };
export function hubLook(finish: JsonObject): JsonObject {
  return look3d('hub-5686', {}, {
    palette: { paper: '#f2f0ea', ...HUB_ROLES }, roles: { ground: 'paper', ink: 'ink', muted: 'slate', accent: 'accent', slate: 'slate', sand: 'sand' }, samples: { live: 1, export: 1 }, ...finish,
  });
}
export const gradeOnto = (role: string, state: keyof typeof STATUS): JsonObject => {
  const [from, to] = [linear(role), linear(STATUS[state])];
  return { grade: { slope: to.map((v, c) => v / from[c]!) } };
};

const SESSION = 'sess-5686';
const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by this suite' };
function boundScene(look: string): JsonObject {
  const solid = (id: string, size: number[], pos: number[], role: string): JsonObject => ({ id, name: id, kind: 'mark.box@1', params: { size, paint: { fill: { role } } }, at: { pos } });
  const items: JsonObject[] = [
    { id: 'cam', name: 'cam', kind: 'camera@1', params: { projection: 'perspective', target: [0, 0.6, 0], orbit: { azimuth: 0, elevation: 0, distance: 7 }, fov: 40, near: 0.1 } },
    solid('floor', [6, 0.1, 3], [0, -0.05, 0], 'slate'), solid('lamp', [1.2, 1.2, 1.2], [0, 0.6, 0], 'sand'), solid('block', [0.8, 0.8, 0.8], [-1.8, 0.4, 0.4], 'accent'),
    { id: 'sun', name: 'sun', kind: 'light.sun@1', params: { illuminance: Math.PI, shadow: false }, at: { rot: [0, 0, 0] } },
  ];
  return {
    format: 1, profile: 'scene', title: 'A lamp with a verdict', description: 'A lamp on a floor, its badge bound to a verdict.', size: [480, 360], camera: 'cam', transport: { span: '2s' },
    requires: { modules: { scene3d: '^1' } }, look: { asset: 'hub-5686@1' }, assets: { 'hub-5686': { sha256: look, license: LICENSE } },
    status_bindings: { 'b-lamp': { target: 'items/lamp/params/paint/badge', source: VERDICT } }, items: Object.fromEntries(items.map((i, k) => [String(i['id']), { order: `a${k}`, ...i }])),
  };
}
export function stillReplies(bin: string, dir: string, looks: JsonObject[]): JsonObject[] {
  const evidence = join(dir, 'evidence');
  const docs = looks.map((look, k) => ({ id: `01JB5686D${String(k + 1).padStart(17, '0')}`, document: boundScene(seedEvidence(evidence, Buffer.from(JSON.stringify(look)))) }));
  const scenario: JsonObject = {
    evidence, sessions: { [SESSION]: { thread: 'thread-5686', name: 'Test agent: a lamp', process: { pid: 4100, start: 1_000 } } }, record: { [VERDICT]: { session: SESSION, state: 'fail' } },
    panels: Object.fromEntries(docs.map((_, k) => [`p${k}`, { rect: [0, 0, 480, 360] }])), docs: Object.fromEntries(docs.map(({ id }, k) => [id, { panel: `p${k}` }])),
    calls: docs.map(({ id, document }) => ({ call: 'deep_show', session: SESSION, doc: id, document, t: '0s', size: [480, 360], include: ['issues', 'pixels'] })),
  };
  return runShow(bin, [scenario], 'the bound scene')[0]!;
}
export const seededLut = (dir: string, text: string): JsonObject => ({ color_transform: { kind: 'cube_3d', asset: seedEvidence(join(dir, 'evidence'), Buffer.from(text)) } });
export const stills = (reply: JsonObject): number => (Array.isArray(reply['snapshots']) ? reply['snapshots'].length : 0);
export const codesIn = (v: JsonValue | undefined): string[] => {
  if (Array.isArray(v)) return v.flatMap(codesIn);
  return isObject(v) ? [...(typeof v['code'] === 'string' ? [v['code']] : []), ...Object.values(v).flatMap(codesIn)] : [];
};

export const luminance = (c: Rgb): number => { const [r, g, b] = decode8(c); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a: Rgb, b: Rgb): number => { const [x, y] = [luminance(a), luminance(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
export function wordsOnGround(final: Image, label: JsonValue | undefined, ground: Rgb): number {
  const [x, y, w, h] = arr(label, "the box of the legend's words").map((v) => num(v, "a side of the box of the legend's words"));
  let best = 1;
  for (let py = Math.floor(y!); py < Math.ceil(y! + h!); py++) for (let px = Math.floor(x!); px < Math.ceil(x! + w!); px++) best = Math.max(best, contrast(pixel(final, px, py), ground));
  return best;
}
