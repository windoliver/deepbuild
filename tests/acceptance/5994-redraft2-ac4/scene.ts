import { forGpu } from '../1921/helpers.ts';
import { sceneOf } from '../944/helpers.ts';
import { CAR_BODY, CAR_OUTPUTS, CAR_SHAPES, carItems } from '../5994/car.ts';
import { HERO, KART, RATE, obj, townWorld, type JsonObject, type V3 } from '../5994/helpers.ts';
import { PERSON_MAP, STAND } from '../5994/person.ts';

export const SIZE: [number, number] = [1280, 540];
export const FPS = 30;
export const FRAMES = 120;
export const SPAN_S = FRAMES / FPS;
export const SPEED = 10;
const STEPS_A_FRAME = RATE / FPS;
const KNOCK_STEP = 122;
const BRAKE_STEP = KNOCK_STEP + 14;
export const BRAKE_FRAME = Math.floor(BRAKE_STEP / STEPS_A_FRAME);
const BRAKE_N = 9000;

export const CAMERA = { position: [-14, 2.7, 7.5] as V3, target: [0, 0.72, 4.35] as V3, fov: 55, near: 0.5, far: 200 };

export const TRACK: JsonObject[] = [{ step: BRAKE_STEP, kind: 'brake', target: KART, data: { force: BRAKE_N } }];

const flat = (size: [number, number], pos: V3, material: string): JsonObject => ({ kind: 'plate@1', params: { grid: [1, 1], size }, at: { pos }, material });
const matte = (r: number, g: number, b: number): JsonObject => ({ kind: 'material@1', params: { base_color: [r, g, b, 1], roughness: 0.95 } });
const ACROSS_THE_ROAD: V3 = [0, -90, 0];
const ROAD_HALF = 3.6;
const CROSSING = Array.from({ length: 7 }, (_, k) => k - 3);
const LINES = Array.from({ length: 12 }, (_, k) => k - 6).filter((k) => k !== 0);

const TOWN: Record<string, JsonObject> = {
  cam: { kind: 'camera@1', params: { projection: 'perspective', ...CAMERA } },
  sky: { kind: 'sky@1', params: { top: [0.34, 0.49, 0.76, 1], low: [0.66, 0.74, 0.82, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0], environment: { from: 'sky', intensity: 0.45 } } },
  sun: { kind: 'light.sun@1', params: { illuminance: 3.2, color: [1, 0.95, 0.88], shadow: true }, at: { rot: [-48, -52, 0] } },
  tarmac: matte(0.13, 0.133, 0.14), paint_mat: matte(0.78, 0.78, 0.75), paving: matte(0.34, 0.32, 0.29), kerb_mat: matte(0.62, 0.61, 0.58), wall_mat: matte(0.5, 0.45, 0.37), plinth_mat: matte(0.36, 0.33, 0.29),
  paving_all: flat([120, 160], [0, 0, 0], 'paving'),
  road: flat([2 * ROAD_HALF, 160], [0, 0.003, 0], 'tarmac'),
  ...Object.fromEntries([-1, 1].map((s) => [`kerb_${s < 0 ? 'near' : 'far'}`, flat([0.16, 160], [s * (ROAD_HALF + 0.08), 0.006, 0], 'kerb_mat')])),
  ...Object.fromEntries(CROSSING.map((k, i) => [`stripe_${i}`, flat([0.5, 2.4], [k, 0.006, 0], 'paint_mat')])),
  ...Object.fromEntries(LINES.map((k, i) => [`line_${i}`, flat([0.14, 2], [0, 0.006, k * 4 + Math.sign(k)], 'paint_mat')])),
  wall: { kind: 'mark.box@1', params: { size: [0.4, 2.2, 120] }, at: { pos: [8.4, 1.1, 0] }, material: 'wall_mat' },
  plinth: { kind: 'mark.box@1', params: { size: [0.5, 0.3, 120] }, at: { pos: [8.36, 0.15, 0] }, material: 'plinth_mat' },
};

interface Files { person: string; car: string }
export function knockScene(files: Files): JsonObject {
  const world = { ...townWorld({ step: KNOCK_STEP, speed: SPEED, map: PERSON_MAP, car: CAR_BODY, shapes: CAR_SHAPES }), outputs: CAR_OUTPUTS };
  const scene = sceneOf({ title: 'A car knocks a person down', sha: files.person, at: [0, 0, 0], clip: STAND, span: `${SPAN_S}s`, world, items: { ...TOWN, ...carItems(files.car) } });
  const drawn = obj(scene['items'], 'the scene\'s items');
  const person = obj(drawn[HERO], HERO);
  return forGpu({
    ...scene, description: 'A car knocks a person down on a crossing: the scene of #5994, criterion 4.', size: SIZE,
    items: { ...drawn, [HERO]: { ...person, at: { ...obj(person['at'], `${HERO}: at`), rot: ACROSS_THE_ROAD } } },
    transport: { span: `${SPAN_S}s`, frame_rate: [FPS, 1] },
    assets: { ...obj(scene['assets'], 'the scene\'s assets'), car: { ...obj(obj(scene['assets'], 'assets')['rig'], 'rig'), sha256: files.car } },
  }, 'knock-5994');
}
