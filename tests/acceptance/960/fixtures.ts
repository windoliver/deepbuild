import { WRITES_AT, offsets, pagesFor, type Writes } from '../537/programs.ts';
import { DARK_SKY, column, logicItem, material } from '../537/helpers.ts';
import { VIEW, assemble, encodeRgbaPng, putAsset, sha256, writeJson, type JsonObject, type Program } from './helpers.ts';

export interface Grid { n: number; width: number; spacing: number; x0: number; z0: number }
export const FIELD: Grid = { n: 2000, width: 50, spacing: 28, x0: -700, z0: -560 };
export const SQUAD: Grid = { n: 64, width: 8, spacing: 10, x0: -35, z0: -35 };
export const SCOUTS: Grid = { n: 16, width: 4, spacing: 40, x0: -60, z0: -60 };
export const UNIT_Y = 1;
export const unitAt = (g: Grid, i: number): [number, number, number] => [g.x0 + g.spacing * (i % g.width), UNIT_Y, g.z0 + g.spacing * Math.floor(i / g.width)];

export const HIT_SLOT = 17;
export const HIT_STEP = 300;
export const SELECTED_SLOT = 8;
export const HIDDEN_SLOT = 5;
export const HIDDEN_FROM = 100;

export const fieldHp = (i: number, k: number): number => (i % 3 === 0 ? 1 : 0.25 + (0.7 * ((13 * i + k) % 64)) / 64);
export function squadHp(i: number, k: number): number {
  const g = i % 4;
  if (g === 0) return 1;
  if (g === 1) return i === HIT_SLOT && k >= HIT_STEP ? 0.25 : 0.99;
  if (g === 2) return 0.2 + (0.7 * ((7 * i + k) % 64)) / 64;
  return 0.985;
}
export const scoutHp = (i: number): number => (i === HIDDEN_SLOT || i % 2 === 0 ? 0.5 : 1);
export const scoutSeen = (i: number, k: number): number => (i === HIDDEN_SLOT && k >= HIDDEN_FROM ? 2 : 3);

const writesOf = (n: number): Writes => [['live', 'bool', n], ['gen', 'i32', n], ['pos', 'vec3', n], ['kind', 'i32', n], ['side', 'i32', n], ['hp', 'f64', n], ['seen', 'i32', n]];
const I = '(local.get $i)';
const K = '(local.get $kk)';
const f64 = (v: number): string => `(f64.const ${v})`;
const ramp = (from: number, mul: number): string =>
  `(f64.add ${f64(from)} (f64.div (f64.mul ${f64(0.7)} (f64.convert_i32_u (i32.rem_u (i32.add (i32.mul (i32.const ${mul}) ${I}) ${K}) (i32.const 64)))) ${f64(64)}))`;
const HP_WAT = {
  field: `(if (result f64) (i32.eqz (i32.rem_u ${I} (i32.const 3))) (then ${f64(1)}) (else ${ramp(0.25, 13)}))`,
  squad: `(if (result f64) (i32.eqz (i32.and ${I} (i32.const 3))) (then ${f64(1)})
    (else (if (result f64) (i32.eq (i32.and ${I} (i32.const 3)) (i32.const 1))
      (then (select ${f64(0.25)} ${f64(0.99)} (i32.and (i32.eq ${I} (i32.const ${HIT_SLOT})) (i32.ge_s ${K} (i32.const ${HIT_STEP})))))
      (else (if (result f64) (i32.eq (i32.and ${I} (i32.const 3)) (i32.const 2)) (then ${ramp(0.2, 7)}) (else ${f64(0.985)}))))))`,
  scouts: `(select ${f64(0.5)} ${f64(1)} (i32.or (i32.eq ${I} (i32.const ${HIDDEN_SLOT})) (i32.eqz (i32.and ${I} (i32.const 1)))))`,
} as const;
const SEEN_WAT = {
  field: '(i32.const 3)',
  squad: '(i32.const 3)',
  scouts: `(select (i32.const 2) (i32.const 3) (i32.and (i32.eq ${I} (i32.const ${HIDDEN_SLOT})) (i32.ge_s ${K} (i32.const ${HIDDEN_FROM}))))`,
} as const;
export type Force = keyof typeof HP_WAT;
export const GRIDS: Record<Force, Grid> = { field: FIELD, squad: SQUAD, scouts: SCOUTS };

export function unitsProgram(force: Force): Program {
  const g = GRIDS[force];
  const w = writesOf(g.n);
  const o = offsets(w);
  const at = (name: string, shift: number): string => `(i32.add (i32.const ${o[name]}) (i32.shl ${I} (i32.const ${shift})))`;
  const pos = (part: number): string => `(i32.add (i32.const ${o['pos']! + 8 * part}) (i32.mul ${I} (i32.const 24)))`;
  const pages = pagesFor(w);
  return assemble(`units-${force}`, `
(module
  (memory (export "memory") ${pages} ${pages})
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64) (local $i i32) (local $kk i32)
    (local.set $kk (i32.wrap_i64 (local.get $k)))
    (loop $each
      (i32.store ${at('live', 2)} (i32.const 1))
      (i32.store ${at('gen', 2)} (i32.const 1))
      (f64.store ${pos(0)} (f64.convert_i32_s (i32.add (i32.const ${g.x0}) (i32.mul (i32.const ${g.spacing}) (i32.rem_u ${I} (i32.const ${g.width}))))))
      (f64.store ${pos(1)} ${f64(UNIT_Y)})
      (f64.store ${pos(2)} (f64.convert_i32_s (i32.add (i32.const ${g.z0}) (i32.mul (i32.const ${g.spacing}) (i32.div_u ${I} (i32.const ${g.width}))))))
      (i32.store ${at('kind', 2)} (i32.and ${I} (i32.const 1)))
      (i32.store ${at('side', 2)} (i32.ge_u ${I} (i32.const ${g.n / 2})))
      (f64.store ${at('hp', 3)} ${HP_WAT[force]})
      (i32.store ${at('seen', 2)} ${SEEN_WAT[force]})
      (local.set $i (i32.add ${I} (i32.const 1)))
      (br_if $each (i32.lt_u ${I} (i32.const ${g.n}))))))`);
}

function iconPng(kind: number): Buffer {
  return encodeRgbaPng(32, 32, (x, y) => {
    const dx = Math.abs(x - 15.5); const dy = Math.abs(y - 15.5);
    const inside = kind === 0 ? dx + dy <= 14 : Math.max(dx, dy) <= 14 && Math.max(dx, dy) >= 9;
    return inside ? [255, 255, 255, 255] : [0, 0, 0, 0];
  });
}

export interface Stage { program: Program; icons: string[]; assets: Record<string, string> }
export function stage(out: string, force: Force): Stage {
  const program = unitsProgram(force);
  const pngs = [iconPng(0), iconPng(1)];
  const assets = { ...putAsset(out, program.bytes, 'wasm'), ...Object.assign({}, ...pngs.map((p) => putAsset(out, p, 'png'))) as Record<string, string> };
  return { program, icons: pngs.map((p) => sha256(p)), assets };
}

export const camera = (position: [number, number, number], target: [number, number, number], fov: number): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov, near: 1, far: 5000 } });
export const above = (height: number, fov: number): JsonObject => camera([0, height, 0], [0, 0, 0], fov);
export const OBLIQUE = { position: [0, 900, 1200] as [number, number, number], target: [0, 0, -400] as [number, number, number] };
export const oblique = (fov: number): JsonObject => camera(OBLIQUE.position, OBLIQUE.target, fov);

const ordered = (items: Record<string, JsonObject>): JsonObject => {
  const out: JsonObject = {};
  Object.entries(items).forEach(([key, item], n) => { out[key] = { id: key, name: key, order: `a${String(n).padStart(3, '0')}`, layer: 'main', ...item }; });
  return out;
};

export function battleDoc(s: Stage, force: Force, cam: JsonObject, bars: boolean): JsonObject {
  const n = GRIDS[force].n;
  const items: Record<string, JsonObject> = {
    cam,
    sky: DARK_SKY,
    paint: material({ base_color: [0.55, 0.55, 0.5, 1], unlit: true }),
    unit: { kind: 'mark.box@1', params: { size: [4, 2, 6] }, material: 'paint', visible: false },
    field: logicItem(s.program, writesOf(n)),
    army: {
      kind: 'instance@1',
      params: { of: ['unit'], live: column('field.live', 'bool'), gen: column('field.gen', 'u32'), pos: column('field.pos', 'f32'), seen: column('field.seen', 'i32') },
      lod: {
        bands: [{
          below_px: 12, show: 'icon',
          params: { image: { array: 'field.kind', as: 'u8', assets: s.icons }, tint: { array: 'field.side', as: 'u8', roles: ['side_one', 'side_two'] }, size: 16 },
        }],
        margin: 0.1,
      },
    },
    ...(bars ? { health: { kind: 'mark.bar@1', params: { anchor: 'army', offset: 12, fill: column('field.hp', 'f32'), hide_at: 0.99, role: 'health' } } } : {}),
  };
  return {
    format: 1, id: `battle-${force}`, profile: 'scene', title: `battle-${force}`, description: `battle-${force}: a #960 acceptance fixture.`, size: VIEW, seed: 960,
    camera: 'cam', transport: { span: '12s', frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1', logic: '^1' } },
    layers: { main: { writer: 'agent:sess-960', title: 'main', order: 'a0' } }, items: ordered(items),
  };
}
export const writeBattle = (out: string, name: string, s: Stage, force: Force, cam: JsonObject, bars: boolean): string => writeJson(out, name, battleDoc(s, force, cam, bars));
