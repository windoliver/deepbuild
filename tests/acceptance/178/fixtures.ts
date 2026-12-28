import {
  DARK_SKY, ball, box, channel, emitter, envSky, material, matte, ortho, perspective, sceneDoc, type JsonObject, type Pinhole, type Size, type V3,
} from './helpers.ts';
import { prismImageX, prismLanding, type BoxScene, type Prism, type Slab } from './reference.ts';

export const FURNACE_SIZE: Size = [256, 256];
function bowl(radius: number, wall: number): JsonObject {
  const arc = (r: number, from: number, to: number): [number, number, boolean][] =>
    Array.from({ length: 17 }, (_, k) => { const a = ((from + ((to - from) * k) / 16) * Math.PI) / 180; return [Math.abs(r * Math.cos(a)), r * Math.sin(a), k > 0 && k < 16]; });
  return { kind: 'lathe@1', params: { outline: [...arc(radius, -90, 0), ...arc(radius - wall, 0, -90)], segments: 256, caps: 'none' } };
}
export function diffuseFurnaceDoc(env: string): JsonObject {
  return sceneDoc('furnace-diffuse', FURNACE_SIZE, {
    cam: perspective([0, 1.6, 2.2], [0, 0.15, 0], 50), sky: envSky(env), white: matte([1, 1, 1]),
    ball: ball(0.25, [-0.75, 0.25, 0], 'white'),
    bowl: { ...bowl(0.3, 0.02), at: { pos: [0, 0.3, 0] }, material: 'white' },
    corner_floor: box([0.7, 0.02, 0.7], [0.75, 0.01, -0.05], 'white'),
    corner_wall: box([0.7, 0.7, 0.02], [0.75, 0.36, -0.39], 'white'),
  });
}

export const CORNELL_SIZE: Size = [64, 64];
const WHITE: V3 = [0.5, 0.5, 0.5]; const RED: V3 = [0.5, 0.15, 0.15]; const GREEN: V3 = [0.15, 0.5, 0.15];
const CORNELL_PARTS: [string, V3, V3, 'white' | 'red' | 'green'][] = [
  ['floor', [0, -0.05, 0], [2.2, 0.1, 2.2], 'white'], ['back', [0, 1, -1.05], [2.2, 2.2, 0.1], 'white'],
  ['left', [-1.05, 1, 0], [0.1, 2.2, 2.2], 'red'], ['right', [1.05, 1, 0], [0.1, 2.2, 2.2], 'green'],
  ['ceiling_back', [0, 2.05, -0.7], [2.2, 0.1, 0.8], 'white'], ['ceiling_front', [0, 2.05, 0.7], [2.2, 0.1, 0.8], 'white'],
  ['ceiling_left', [-0.7, 2.05, 0], [0.8, 0.1, 0.6], 'white'], ['ceiling_right', [0.7, 2.05, 0], [0.8, 0.1, 0.6], 'white'],
  ['tall', [-0.4, 0.6, -0.3], [0.5, 1.2, 0.5], 'white'], ['short', [0.4, 0.3, 0.3], [0.5, 0.6, 0.5], 'white'],
];
const CORNELL_CAM = { position: [0, 1, 3.4] as V3, target: [0, 1, 0] as V3, fov: 40 };
const ALBEDO = { white: WHITE, red: RED, green: GREEN };
export function cornellDoc(env: string): JsonObject {
  const items: Record<string, JsonObject> = { cam: perspective(CORNELL_CAM.position, CORNELL_CAM.target, CORNELL_CAM.fov), sky: envSky(env), white: matte(WHITE), red: matte(RED), green: matte(GREEN) };
  for (const [id, pos, size, mat] of CORNELL_PARTS) items[id] = box(size, pos, mat);
  return sceneDoc('cornell', CORNELL_SIZE, items);
}
export function cornellScene(): BoxScene {
  const slabs: Slab[] = CORNELL_PARTS.map(([id, c, s, mat]) => ({ id, min: [c[0] - s[0] / 2, c[1] - s[1] / 2, c[2] - s[2] / 2], max: [c[0] + s[0] / 2, c[1] + s[1] / 2, c[2] + s[2] / 2], albedo: ALBEDO[mat] }));
  return { slabs, ...CORNELL_CAM, size: CORNELL_SIZE, environment: 1, bounces: 8 };
}

export const TRIO_SIZE: Size = [256, 256];
export const TRIO_WIDTH = 2.2;
export const TRIO: [string, [number, number]][] = [['a', [-0.5, 0.45]], ['b', [0.5, 0.45]], ['c', [0, -0.45]]];
export const trioPixel = (at: [number, number]): [number, number] => [TRIO_SIZE[0] / 2 + (at[0] / TRIO_WIDTH) * TRIO_SIZE[0], TRIO_SIZE[1] / 2 - (at[1] / TRIO_WIDTH) * TRIO_SIZE[1]];
function trioDoc(id: string, env: string, materials: Record<string, JsonObject>): JsonObject {
  const names = Object.keys(materials);
  const items: Record<string, JsonObject> = { cam: ortho([0, 0, 10], [0, 0, 0], TRIO_WIDTH), sky: envSky(env), ...materials };
  TRIO.forEach(([sphere, at], k) => { items[sphere] = ball(0.35, [at[0], at[1], 0], names[k]!); });
  return sceneDoc(id, TRIO_SIZE, items);
}
export const METALS = { metal_r0: 0, metal_r05: 0.5, metal_r1: 1 } as const;
export const metalFurnaceDoc = (env: string): JsonObject =>
  trioDoc('furnace-metal', env, Object.fromEntries(Object.entries(METALS).map(([id, r]) => [id, material({ base_color: [1, 1, 1, 1], metallic: 1, roughness: r })])));
const GLASS: JsonObject = { base_color: [1, 1, 1, 1], metallic: 0, roughness: 0, transmission: 1, ior: 1.5 };
export const GLASSES = ['glass_clear', 'glass_dispersion', 'glass_iridescence'] as const;
export const glassFurnaceDoc = (env: string): JsonObject => trioDoc('furnace-glass', env, {
  glass_clear: material({ ...GLASS }),
  glass_dispersion: material({ ...GLASS, dispersion: 1 }),
  glass_iridescence: material({ ...GLASS, iridescence: { weight: 1, ior: 1.3, thickness: 400 } }),
});

export const SLAB_SIZE: Size = [256, 256];
export function slabsDoc(): JsonObject {
  const glass = (thickness: number): JsonObject => material({ ...GLASS, absorption: { thickness, attenuation: { color: [0.5, 0.8, 1], distance: 0.02 } } });
  return sceneDoc('slabs', SLAB_SIZE, {
    cam: ortho([0, 0, 5], [0, 0, 0], 1), sky: DARK_SKY, glow: emitter(1), glass_2cm: glass(0.02), glass_4cm: glass(0.04),
    backdrop: box([2, 2, 0.01], [0, 0, -0.5], 'glow'),
    slab_2cm: box([0.3, 0.3, 0.02], [-0.22, 0, 0], 'glass_2cm'),
    slab_4cm: box([0.3, 0.3, 0.04], [0.22, 0, 0], 'glass_4cm'),
  });
}

export const PRISM_SIZE: Size = [320, 320];
export const PRISM_WIDTH = 0.4;
export const PRISM_IORS: [string, number][] = [['red', 1.4875], ['green', 1.5], ['blue', 1.5125]];
const PRISM_ENTRY = 2;
export function prismGeometry(): { prism: Prism; columns: number[] } {
  const side = 0.12;
  const turn = -Math.PI / 2 - (Math.asin(1.5 * Math.sin(Math.PI / 6)) - Math.PI / 6);
  const centre = [0, (side * Math.sqrt(3)) / 6];
  const vertices = ([[-side / 2, 0], [side / 2, 0], [0, (side * Math.sqrt(3)) / 2]] as [number, number][]).map(([x, z]): [number, number] => {
    const dx = x - centre[0]!; const dz = z - centre[1]!;
    return [dx * Math.cos(turn) - dz * Math.sin(turn), dx * Math.sin(turn) + dz * Math.cos(turn)];
  });
  const entryA = vertices[2]![0]; const entryB = vertices[0]![0];
  const mid = (entryA + entryB) / 2; const half = Math.abs(entryB - entryA) / 2;
  const draft: Prism = { vertices, lineX: 0, lineZ: -0.35 };
  const landing = prismLanding(draft, mid, 1.5);
  if (!landing || landing.entry !== PRISM_ENTRY) throw Error('the prism fixture: the ray through the middle of the entry face does not cross the prism');
  const prism: Prism = { ...draft, lineX: landing.xAtLine };
  const columns = PRISM_IORS.map(([, ior]) => {
    const x = prismImageX(prism, ior, PRISM_ENTRY, mid - half / 2, mid + half / 2);
    return PRISM_SIZE[0] / 2 + (x / PRISM_WIDTH) * PRISM_SIZE[0];
  });
  return { prism, columns };
}
export const PRISM_ROWS: [number, number] = [100, 220];
export function prismDoc(): JsonObject {
  const { prism } = prismGeometry();
  const points = prism.vertices.flatMap(([x, z]) => [[x, -0.15, z], [x, 0.15, z]]);
  const line = PRISM_WIDTH / PRISM_SIZE[0] * 1.5;
  return sceneDoc('prism', PRISM_SIZE, {
    cam: ortho([0, 0, 5], [0, 0, 0], PRISM_WIDTH), sky: DARK_SKY, glow: emitter(1),
    prism_glass: material({ ...GLASS, dispersion: 1 }),
    prism: { kind: 'hull@1', params: { points }, material: 'prism_glass' },
    line: box([line, 0.6, line], [prism.lineX, 0, prism.lineZ], 'glow'),
  });
}

export const PRODUCT_ITEMS = ['stage', 'bottle', 'can', 'cube'] as const;
export function productDoc(env: string, size: Size, extra: Record<string, JsonObject> = {}, docExtra: JsonObject = {}): JsonObject {
  return sceneDoc('product', size, {
    cam: perspective([-0.3, 0.9, 2.4], [0, 0.2, 0], 40), sky: { ...envSky(env), params: { ...(envSky(env)['params'] as JsonObject), environment: { from: env, intensity: 0.5 } } },
    sun: { kind: 'light.sun@1', params: { illuminance: 2, color: [1, 1, 1], shadow: true }, at: { rot: [-50, 30, 0] } },
    stage_mat: material({ base_color: [0.5, 0.5, 0.5, 1], roughness: 0.6 }),
    glass: material({ ...GLASS }),
    gold: material({ base_color: [1, 0.78, 0.34, 1], metallic: 1, roughness: 0.25 }),
    red: material({ base_color: [0.6, 0.08, 0.06, 1], roughness: 0.5 }),
    stage: box([4, 0.1, 4], [0, -0.05, 0], 'stage_mat'),
    bottle: ball(0.25, [-0.35, 0.25, 0], 'glass'),
    can: ball(0.2, [0.35, 0.2, 0.1], 'gold'),
    cube: box([0.3, 0.3, 0.3], [0.05, 0.15, -0.45], 'red'),
    ...extra,
  }, { channels: { pan: channel('items/cam/params/position/0', [[0, -0.3], [10, 0.3]]) }, ...docExtra });
}
export function envelopeDoc(env: string, size: Size): JsonObject {
  return productDoc(env, size, {
    skin: material({ base_color: [0.8, 0.55, 0.45, 1], roughness: 0.5, subsurface: { weight: 1 } }),
    face: ball(0.18, [0.55, 0.18, -0.2], 'skin'),
    hair_mat: material({ base_color: [0.3, 0.2, 0.1, 1], hair: { melanin: 0.6, roughness: 0.3, azimuthal_roughness: 0.3 } }),
    hair_card: box([0.3, 0.2, 0.004], [0.55, 0.42, -0.2], 'hair_mat'),
    haze: { kind: 'volume@1', params: { kind: 'fog', shape: 'box', size: [1, 0.6, 1], density: 0.3, albedo: [1, 1, 1], edge: 0 }, at: { pos: [-0.6, 0.3, -0.6] } },
    dropped: ball(0.15, [-0.7, 0.15, 0.4], 'red'),
  }, {
    requires: { modules: { scene3d: '^1', physics: '^1' } },
    worlds: {
      world: {
        kind: 'physics.world@1', dimensions: 3, step_rate: 120, substeps: 4, gravity: [0, -9.81, 0], seed: 178, mode: 'dynamic',
        capacity: { bodies: 2, shapes: 2, joints: 0, contacts: 4, particles: 0 }, backend: { name: 'rapier3d', version: '=0.36.1' },
        contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
        shapes: { floor: { kind: 'box', half: [2, 0.05, 2] }, ball: { kind: 'sphere', radius: 0.15 } },
        bodies: {
          floor: { kind: 'static', shapes: [{ shape: 'floor', contact_material: 'm' }], pose: { pos: [0, -0.05, 0] } },
          dropped: { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'm' }], pose: { pos: [-0.7, 0.6, 0.4] }, mass: 1 },
        },
        outputs: { dropped: { from: 'dropped', read: 'pose', to: 'items/dropped/at' } },
      },
    },
  });
}

const CEL_LIGHT: JsonObject = {
  steps: {
    ndl: { op: 'dot@1', args: { a: 'n', b: 'l' } }, facing: { op: 'max@1', args: { a: 'ndl', b: 0 } }, shaded: { op: 'mul@1', args: { a: 'facing', b: 'shadow' } },
    thrice: { op: 'mul@1', args: { a: 'shaded', b: 3 } }, floored: { op: 'floor@1', args: { x: 'thrice' } }, band: { op: 'min@1', args: { a: 'floored', b: 2 } },
    halved: { op: 'mul@1', args: { a: 'band', b: 0.5 } }, tint: { op: 'mul@1', args: { a: 'base_color', b: 'radiance' } }, out: { op: 'mul@1', args: { a: 'tint', b: 'halved' } },
  },
  outputs: { radiance: 'out' },
};
const ZERO: JsonObject = { steps: { c: { op: 'const@1', args: { value: [0, 0, 0], type: 'vec3' } } }, outputs: { radiance: 'c' } };
export function celFilmDoc(env: string, withResponse: boolean): JsonObject {
  const op: Record<string, JsonObject> = withResponse ? {
    cel: { kind: 'gpu.material@1', params: { origin: 'composed', about: '#178: three cel bands under the scene\'s lights.', inputs: {}, steps: { bc: { op: 'const@1', args: { value: [0.8, 0.5, 0.3], type: 'vec3' } } }, outputs: { base_color: 'bc' }, cost: { ns_per_px: 50 }, light: CEL_LIGHT, ambient: ZERO } },
  } : {};
  return sceneDoc('cel-film', [160, 120], {
    cam: perspective([0, 0.8, 3], [0, 0.4, 0], 40), sky: envSky(env),
    sun: { kind: 'light.sun@1', params: { illuminance: 2, color: [1, 1, 1], shadow: true }, at: { rot: [-45, 60, 0] } },
    ...op,
    toon: material({ base_color: [0.8, 0.5, 0.3, 1], roughness: 0.5, ...(withResponse ? { op: 'cel' } : {}) }),
    floor_mat: matte([0.5, 0.5, 0.5]),
    ball: ball(0.4, [0, 0.4, 0], 'toon'),
    floor: box([4, 0.1, 4], [0, -0.05, 0], 'floor_mat'),
  });
}

export const HOUSE_SIZE: Size = [320, 240];
export const HOUSE_CAM: Pinhole = { position: [0, 10, 6], target: [-1, 0, 0], fov: 50, size: HOUSE_SIZE };
export const HOUSE_LAMP: V3 = [-1, 2.4, 0];
export const HOUSE_PLATES = { passes: [-2, 1.5, -0.6] as V3, casts: [-2, 1.5, 0.6] as V3 };
export const shadowOf = (p: V3): V3 => { const t = HOUSE_LAMP[1] / (HOUSE_LAMP[1] - p[1]); return [HOUSE_LAMP[0] + (p[0] - HOUSE_LAMP[0]) * t, 0, HOUSE_LAMP[2] + (p[2] - HOUSE_LAMP[2]) * t]; };
export const ROOM_A = ['floor_a', 'curb_a_w', 'curb_a_n', 'curb_a_s'];
export function houseDoc(): JsonObject {
  return sceneDoc('house', HOUSE_SIZE, {
    cam: perspective(HOUSE_CAM.position, HOUSE_CAM.target, HOUSE_CAM.fov), sky: DARK_SKY,
    white: matte([0.8, 0.8, 0.8]), black: matte([0, 0, 0]),
    ground: box([20, 0.1, 20], [0, -0.06, 0], 'black'),
    floor_a: box([4, 0.02, 4], [-2, -0.01, 0], 'white'), floor_b: box([4, 0.02, 4], [2, -0.01, 0], 'white'),
    curb_a_w: box([0.1, 0.2, 4], [-4.05, 0.1, 0], 'black'), curb_a_n: box([4, 0.2, 0.1], [-2, 0.1, -2.05], 'black'), curb_a_s: box([4, 0.2, 0.1], [-2, 0.1, 2.05], 'black'),
    curb_b_e: box([0.1, 0.2, 4], [4.05, 0.1, 0], 'black'), curb_b_n: box([4, 0.2, 0.1], [2, 0.1, -2.05], 'black'), curb_b_s: box([4, 0.2, 0.1], [2, 0.1, 2.05], 'black'),
    half_wall: box([0.1, 1.2, 4.2], [0, 0.6, 0], 'black'),
    plate_passes: box([0.3, 0.02, 0.3], HOUSE_PLATES.passes, 'black'),
    plate_casts: box([0.3, 0.02, 0.3], HOUSE_PLATES.casts, 'black'),
    lamp: { kind: 'light.point@1', params: { power: 2000, color: [1, 1, 1], radius: 0.15, range: 20, shadow: true, receivers: 'room_a', casters: 'lamp_casters' }, at: { pos: HOUSE_LAMP } },
  }, { collections: { room_a: { members: [...ROOM_A] }, lamp_casters: { members: ['plate_casts', 'half_wall'] } } });
}

export const CHECKER_SIZE: Size = [256, 192];
export function checkerDoc(env: string): JsonObject {
  const tiles: Record<string, JsonObject> = {};
  for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) tiles[`tile_${i}_${j}`] = box([0.1, 0.01, 0.1], [-0.75 + 0.1 * i, -0.005, -0.75 + 0.1 * j], (i + j) % 2 ? 'tile_dark' : 'tile_light');
  return sceneDoc('checker', CHECKER_SIZE, {
    cam: perspective([0, 1.4, 1.6], [0, 0, -0.2], 45), sky: envSky(env),
    tile_light: matte([0.8, 0.8, 0.8]), tile_dark: matte([0.05, 0.05, 0.05]),
    clear_glass: material({ ...GLASS }), mirror_metal: material({ base_color: [1, 1, 1, 1], metallic: 1, roughness: 0 }),
    ...tiles,
    slab: box([0.5, 0.02, 0.4], [-0.35, 0.12, 0.1], 'clear_glass'),
    mirror: box([0.6, 0.5, 0.02], [0.3, 0.25, -0.6], 'mirror_metal'),
  });
}

export const LONE_SIZE: Size = [192, 192];
export const loneSphereDoc = (env: string, base: number, name: string): JsonObject => sceneDoc('lone-sphere', LONE_SIZE, {
  cam: ortho([0, 0, 5], [0, 0, 0], 1), sky: envSky(env),
  [name]: material({ base_color: [base, base, base, 1], metallic: 0, roughness: 1, specular_level: 0, diffuse_roughness: 0 }),
  sphere: ball(0.4, [0, 0, 0], name),
});
