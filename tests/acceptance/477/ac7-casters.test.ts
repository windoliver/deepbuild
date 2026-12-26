import { describe, it } from 'vitest';
import { HALL, HALL_LOOK, area, hallDoc, penumbraWidth, project, sunlitInHall, type Glazing } from '../448/helpers.ts';
import { ENGINE, engineDoc, project as projectEngine } from '../446/helpers.ts';
import {
  AGENT, DARK_SKY, TIMEOUT, arr, box, expectLight, failsNaming, fmt, frameAt, hashOf, isObject, linearOf, look, matte, none, num, obj, ortho, requireMetal,
  sceneDoc, set, useDir, useGpu, view3d, type JsonObject, type Linear,
} from '../476/helpers.ts';
import { pixelOf, type V3 } from '../476/reference.ts';
import { GRASS, cameraOf, grassDoc } from './fixtures.ts';
import { AC, linearAt, runRays, withRays, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
type Size = [number, number];
interface Shot { name: string; doc: JsonObject; size: Size; look?: JsonObject; targets?: string[] }
interface Pair { on: Linear; off: Linear; frame: JsonObject }

function drawBoth(out: string, shots: Shot[], planted?: Planted): Record<string, Pair> {
  const calls = shots.flatMap((s) => [{}, { rays: 'off' }].map((rays) => view3d(out, s.name, s.doc, s.size, { look: s.look ?? look(), class: 'render_back', frames: 1, capture: [0], targets: s.targets ?? ['linear'], ...rays })));
  const replies = runRays(gpu(), out, calls, planted);
  return Object.fromEntries(shots.map((s, k) => {
    const [on, off] = [replies[2 * k]!, replies[2 * k + 1]!];
    expectLight(on, 'rays', `${s.name} with rays`); expectLight(off, 'without_history', `${s.name} without rays`);
    return [s.name, { on: linearAt(out, on, s.size, `${s.name} with rays`), off: linearAt(out, off, s.size, `${s.name} without rays`), frame: frameAt(on, 0, s.name) }];
  }));
}
const greenAt = (img: Linear, [x, y]: readonly number[]): number => img.at(Math.floor(x!), Math.floor(y!))[1];
function sameLight(pair: Pair, pixel: readonly number[], full: number, what: string): string[] {
  const [on, off] = [greenAt(pair.on, pixel), greenAt(pair.off, pixel)];
  return Math.abs(on - off) <= 0.01 * full ? [] : [`${what} reads ${fmt(on)} with rays and ${fmt(off)} without, over 1% apart`];
}

const LAMP = { pos: [0, 0, 2.2] as V3, power: 119, rho: 0.8, cam: { position: [0, 0, 20] as V3, target: [0, 0, 0] as V3, width: 8, size: [640, 480] as Size } };
const OPEN: V3[] = [[0.6, -1, 0], [-0.8, -0.6, 0], [0, 1.8, 0], [-3, -1.5, 0], [2.5, 2, 0]];
const BEHIND_TABLE: V3[] = [[2.15, 0, 0], [2.1, 0.2, 0]];
function shadeFailures(out: string): string[] {
  const grey = { material: 'grey' };
  const doc = withRays(sceneDoc('lamp-in-its-shade', LAMP.cam.size, {
    cam: ortho(LAMP.cam.position, LAMP.cam.target, LAMP.cam.width), sky: DARK_SKY, grey: matte(LAMP.rho), floor: box([9, 7, 0.1], [0, 0, -0.05], grey),
    table: box([1, 0.8, 0.7], [1.5, 0, 0.35], grey), chair: box([0.5, 0.5, 0.45], [-1.5, 0.8, 0.225], grey), shade: box([0.4, 0.4, 0.4], LAMP.pos, grey),
    lamp: { kind: 'light.point@1', params: { power: LAMP.power, color: [1, 1, 1], shadow: true, casters: 'furniture', radius: 0.02, range: 150 }, at: { pos: LAMP.pos } },
  }, { collections: { furniture: { members: ['table', 'chair'] } }, light_policy: { shadowed: { points: 1 } } }));
  const { lamp } = drawBoth(out, [{ name: 'lamp', doc, size: LAMP.cam.size }]);
  const lit = (p: V3): number => {
    const d = Math.hypot(...p.map((v, k) => v - LAMP.pos[k]!));
    return (LAMP.rho * LAMP.power * (LAMP.pos[2] - p[2])) / (4 * Math.PI * Math.PI * d ** 3);
  };
  const seen = (p: V3): number[] => pixelOf(LAMP.cam, p).map(Math.round);
  return [
    ...OPEN.flatMap((p) => [
      ...(Math.abs(greenAt(lamp!.on, seen(p)) / lit(p) - 1) <= 0.02 ? [] : [`the lamp's shade shadows the floor at (${p.join(', ')}): ${fmt(greenAt(lamp!.on, seen(p)))}, ${fmt(lit(p))} wanted`]),
      ...sameLight(lamp!, seen(p), lit(p), `the floor under the lamp at (${p.join(', ')})`),
    ]),
    ...BEHIND_TABLE.flatMap((p) => [
      ...(greenAt(lamp!.on, seen(p)) <= 0.02 * lit(p) ? [] : [`the table lost its shadow at (${p.join(', ')})`]),
      ...sameLight(lamp!, seen(p), lit(p), `the table's shadow at (${p.join(', ')})`),
    ]),
  ];
}

const FACE: V3[] = [0.3, 0.475, 0.65].flatMap((y) => [-0.17, 0, 0.17].map((z): V3 => [ENGINE.face.x, y, z]));
function engineFailures(out: string): string[] {
  const keys = ['sun', 'spot'] as const; const cuts = ['cut', 'whole'] as const;
  const pairs = drawBoth(out, keys.flatMap((key) => cuts.map((cut) => ({ name: `${key}-${cut}`, doc: withRays(engineDoc(key, cut)), size: ENGINE.size }))));
  const full = (key: 'sun' | 'spot', p: V3): number => {
    if (key === 'sun') return (ENGINE.rho * ENGINE.sunE) / Math.PI;
    const to = ENGINE.spot.pos.map((v, k) => v - p[k]!); const d = Math.hypot(...to);
    return (ENGINE.rho * ENGINE.spot.power * to[0]!) / (4 * Math.PI * Math.PI * d ** 3);
  };
  const lit = keys.flatMap((key) => FACE.flatMap((p) => {
    const pixel = projectEngine(ENGINE.cam, p); const at = `the piston's face at (${p.join(', ')}) under the ${key}`; const [cut, whole] = cuts.map((c) => pairs[`${key}-${c}`]!);
    return [
      ...(Math.abs(greenAt(cut!.on, pixel) / full(key, p) - 1) <= 0.01 ? [] : [`${at} reads ${fmt(greenAt(cut!.on, pixel))} through the cut, not its full ${fmt(full(key, p))} within 1%`]),
      ...(greenAt(whole!.on, pixel) <= 0.01 * full(key, p) ? [] : [`${at} is lit under shadows: whole`]),
      ...sameLight(cut!, pixel, full(key, p), `${at} through the cut`), ...sameLight(whole!, pixel, full(key, p), `${at} under shadows: whole`),
    ];
  }));
  const moved = { look: look(), targets: ['final'], patches: [{ frame: 1, writer: AGENT, ops: [set('cut', 'params/planes/0/offset', ENGINE.offset)] }] };
  const replies = runRays(gpu(), out, keys.flatMap((key) => {
    const doc = withRays(engineDoc(key, 'cut', ENGINE.closed));
    return [view3d(out, `${key}-played`, doc, ENGINE.size, { ...moved, frames: 3, capture: [0, 1, 2] }), view3d(out, `${key}-clean`, doc, ENGINE.size, { ...moved, from: 1, frames: 1, capture: [1] })];
  }));
  const stale = keys.flatMap((key, k) => {
    const hash = (reply: JsonObject, n: number): string => hashOf(frameAt(reply, n, `the ${key}'s engine`), `the ${key}'s engine at frame ${n}`);
    const [played, clean] = [replies[2 * k]!, hash(replies[2 * k + 1]!, 1)];
    return [
      ...[1, 2].filter((n) => hash(played, n) !== clean).map((n) => `the ${key}'s frame ${n} differs from a clean render after the plane moved`),
      ...(hash(played, 0) === clean ? [`the plane's move leaves the ${key}'s picture as it was`] : []),
    ];
  });
  return [...lit, ...stale];
}

const GLAZINGS: Glazing[] = ['open', 'glass', 'glass_cast', 'walled'];
function windowFailures(out: string, planted?: Planted): string[] {
  const shots = drawBoth(out, GLAZINGS.map((g) => ({ name: g, doc: withRays(hallDoc(g)), size: HALL.size, look: HALL_LOOK, targets: ['linear', 'shafts'] })), planted);
  const patch: V3[] = [];
  for (let x = -1.2; x <= 1.2; x += 0.3) for (let z = -5.5; z <= 5.5; z += 0.25) {
    const p: V3 = [x, 0, z]; const [px, py] = project(HALL.cam, p);
    if (sunlitInHall(p, -0.2) && px > 0 && py > 0 && px < HALL.size[0] && py < HALL.size[1]) patch.push(p);
  }
  const at = (g: Glazing, p: V3): number => greenAt(shots[g]!.on, project(HALL.cam, p));
  const failures = patch.length < 10 ? [`the window lights ${patch.length} sample points of the floor the camera sees, too few`] : [];
  for (const p of patch) {
    const point = `the floor at (${p.map(fmt).join(', ')})`; const sunlit = at('open', p);
    if (!(Math.abs(at('glass', p) / sunlit - 1) <= 0.01)) failures.push(`the window glazed at transmission 1: ${point} reads ${fmt(at('glass', p))}, ${fmt(sunlit)} unglazed`);
    if (!(Math.abs(at('glass_cast', p) / at('walled', p) - 1) <= 0.01)) failures.push(`the window's glass with shadow: cast: ${point} reads ${fmt(at('glass_cast', p))}, ${fmt(at('walled', p))} walled`);
    if (!(at('walled', p) < 0.8 * sunlit)) failures.push(`the walled window leaves ${point} lit`);
    for (const g of GLAZINGS) failures.push(...sameLight(shots[g]!, project(HALL.cam, p), sunlit, `the window ${g}: ${point}`));
  }
  const shafts = linearOf(out, { ...shots['glass']!.frame, linear: shots['glass']!.frame['shafts']! }, HALL.size, 'the glazed hall\'s shafts');
  let light = 0;
  for (let y = 0; y < HALL.size[1]; y++) for (let x = 0; x < HALL.size[0]; x++) light += shafts.at(x, y)[1];
  if (!(light > 0)) failures.push('the window\'s glass lets no shafts through');
  return failures;
}

const RECT = { cam: { position: [0, 0.4, 2.5] as V3, target: [0.2, 0, 0] as V3, fov: 30, size: [800, 500] as Size }, gaps: [null, 0.05, 0.3] as const };
function rectLightFailures(out: string): string[] {
  const shots = drawBoth(out, RECT.gaps.map((gap) => ({
    name: `slab-${gap}`, size: RECT.cam.size, look: look({ export: 64 }), doc: withRays(sceneDoc(`slab-${gap ?? 'none'}`, RECT.cam.size, {
      cam: cameraOf(RECT.cam), sky: DARK_SKY, white: matte(1), floor: box([6, 0.2, 6], [0, -0.1, 0], { material: 'white' }),
      lamp: area(800, [0, 2, 0], [-90, 0, 0], { size: [0.3, 0.3], shadow: true }), ...(gap === null ? {} : { slab: box([0.4, 0.02, 0.4], [0, gap + 0.01, 0], { material: 'white' }) }),
    }), ['shadows'], { shadowed: { spots: 2, points: 2 }, per_sample: { shadow: 8 } }),
  })));
  const [free, low, high] = RECT.gaps.map((gap) => shots[`slab-${gap}`]!);
  const at = (p: Pair, x: number): number => {
    const [px, py] = project(RECT.cam, [x, 0, 0]);
    return [-2, -1, 0, 1, 2].reduce((s, dy) => s + p.on.at(px, py + dy)[1], 0) / 5;
  };
  const xs = Array.from({ length: 330 }, (_, k) => 0.12 + k / 1000);
  const [narrow, wide] = [low!, high!].map((p) => penumbraWidth(xs, xs.map((x) => at(p, x) / at(free!, x))).width);
  return [
    ...(at(low!, 0) < 0.1 * at(free!, 0) ? [] : [`the slab at 0.05 m leaves its shadow's centre at ${fmt(at(low!, 0) / at(free!, 0))} of the unshadowed floor, not under 0.1`]),
    ...(wide! >= 3 * narrow! ? [] : [`the rect light's penumbra widens from ${fmt(narrow!)} m to ${fmt(wide!)} m, not at least 3 times`]),
    ...sameLight(free!, project(RECT.cam, [0, 0, 0]), greenAt(free!.off, project(RECT.cam, [0, 0, 0])), 'the unshadowed floor under the rect light'),
  ];
}

interface Tip { x: number; z: number }
function shadowTip(img: Linear): Tip {
  const lit = greenAt(img, project(GRASS.cam, [0.8, 0, -1.2]));
  const dark = (x: number, z: number): number => 1 - greenAt(img, project(GRASS.cam, [x, 0, z])) / lit;
  const xs = Array.from({ length: 401 }, (_, k) => (k - 200) / 400);
  for (let z = -1.5; z < -0.5; z += 0.002) {
    if (!xs.some((x) => dark(x, z) > 0.5)) continue;
    const weights = xs.map((x) => Math.max(0, dark(x, z + 0.05)));
    return { x: xs.reduce((s, x, k) => s + x * weights[k]!, 0) / weights.reduce((s, w) => s + w, 0), z };
  }
  return { x: NaN, z: NaN };
}
function grassFailures(out: string): string[] {
  const call = { look: look({ export: 16 }), class: 'render_back', fps: GRASS.fps, from: 0, frames: GRASS.times.length, capture: GRASS.times, targets: ['linear'], cascades: true };
  const size = GRASS.cam.size;
  const [rays, map, still] = runRays(gpu(), out, [
    view3d(out, 'swaying', grassDoc(true), size, call), view3d(out, 'swaying-map', grassDoc(true), size, { ...call, rays: 'off' }), view3d(out, 'still', grassDoc(false), size, call),
  ]);
  expectLight(rays!, 'rays', 'the swaying grass'); expectLight(map!, 'without_history', 'the swaying grass without rays');
  const tips = GRASS.times.map((n) => [rays!, map!, still!].map((r) => shadowTip(linearAt(out, r, size, `the grass at frame ${n}`, n))));
  const texel = Math.max(...arr(obj(frameAt(map!, 0, 'the map')['cascades'], 'cascades')['maps'], 'cascades.maps').filter(isObject).map((m) => num(m['texel_m'], 'texel_m')));
  const apart = (a: Tip, b: Tip): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z));
  return [
    ...tips.flatMap(([r, m], n) => (apart(r!, m!) <= texel ? [] : [`frame ${n}: the grass's traced shadow ends at (${fmt(r!.x)}, ${fmt(r!.z)}), the map's at (${fmt(m!.x)}, ${fmt(m!.z)}), over one ${fmt(texel)} m texel apart`])),
    ...(tips.some(([r, , s]) => apart(r!, s!) >= 0.1) ? [] : ['the grass\'s traced shadow never leaves the still blade\'s by 0.1 m']),
  ];
}

describe(`${AC[7]} traced shadows honor caster sets, cutaways, glass and moving grass`, () => {
  it(`${AC[7]} with rays on #446 AC7 and AC8 hold within 1% of rays off: a lamp's shade casts nothing, and the cut lets the sun and the spot reach the piston in full until shadows: whole`, () => {
    requireMetal();
    none([...shadeFailures(dir()), ...engineFailures(dir())], 'the lamp in its shade and the cut engine');
  }, TIMEOUT);

  it(`${AC[7]} with rays on #448 AC1 holds within 1% of rays off: the glazed window passes the sun and its shafts, cast glass stops it, and a rect light's shadow is dark at contact and widens at least 3 times`, () => {
    requireMetal();
    none([...windowFailures(dir()), ...rectLightFailures(dir())], 'the glazed hall and the slab under a rect light');
  }, TIMEOUT);

  it(`${AC[7]} grass swaying 0.3 m under the sun casts a traced shadow whose tip matches the map's within one texel`, () => {
    requireMetal();
    none(grassFailures(dir()), 'the swaying grass');
  }, TIMEOUT);

  it(`${AC[7]} the planted ray path with no mask lets the clear glass stop the sun and fails #448 AC1, naming the window`, () => {
    requireMetal();
    failsNaming(windowFailures(dir(), 'shadow_rays_without_mask'), ['the window glazed at transmission 1'], 'shadow_rays_without_mask');
  }, TIMEOUT);
});
