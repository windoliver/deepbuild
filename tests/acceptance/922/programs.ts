import { createHash } from 'node:crypto';
import type { Program } from '../190/helpers.ts';
import { ASSETS_AT, MEMORY_PAGES, READS_AT, WRITES_AT, type Slot } from '../273/programs.ts';
import { assemble } from '../939/wat.ts';
import { FIRE_INDEX, FIRE_ROW, HIT_EVERY_S, HIT_REACH, ENEMY_HIT, LOOK_RATE, PLAYER_HP, ROWS, SHOT_RADIUS, type Arena } from './fixtures.ts';

export type { Slot };

const OWN_AT = 8192;
const READY = OWN_AT, WAVE = OWN_AT + 4, SHOTS = OWN_AT + 8, PLAYER_HP_AT = OWN_AT + 12, PLAYER_ALIVE = OWN_AT + 16, YAW = OWN_AT + 24, SHOT_YAW = OWN_AT + 32;
const ENEMY_AT = OWN_AT + 128;
const ENEMY_BYTES = 32;

const c = (v: number): string => `(f64.const ${Number.isInteger(v) ? v.toFixed(1) : String(v)})`;
const i = (v: number): string => `(i32.const ${v})`;

const SIN = `
  (func $sin (param $x f64) (result f64) (local $x2 f64) (local $s f64)
    (local.set $x (f64.sub (local.get $x) (f64.mul (f64.nearest (f64.div (local.get $x) (f64.const 6.283185307179586))) (f64.const 6.283185307179586))))
    (if (f64.gt (local.get $x) (f64.const 1.5707963267948966)) (then (local.set $x (f64.sub (f64.const 3.141592653589793) (local.get $x)))))
    (if (f64.lt (local.get $x) (f64.const -1.5707963267948966)) (then (local.set $x (f64.sub (f64.const -3.141592653589793) (local.get $x)))))
    (local.set $x2 (f64.mul (local.get $x) (local.get $x)))
    (local.set $s (f64.sub (f64.const 1) (f64.div (local.get $x2) (f64.const 156))))
    (local.set $s (f64.sub (f64.const 1) (f64.mul (f64.div (local.get $x2) (f64.const 110)) (local.get $s))))
    (local.set $s (f64.sub (f64.const 1) (f64.mul (f64.div (local.get $x2) (f64.const 72)) (local.get $s))))
    (local.set $s (f64.sub (f64.const 1) (f64.mul (f64.div (local.get $x2) (f64.const 42)) (local.get $s))))
    (local.set $s (f64.sub (f64.const 1) (f64.mul (f64.div (local.get $x2) (f64.const 20)) (local.get $s))))
    (local.set $s (f64.sub (f64.const 1) (f64.mul (f64.div (local.get $x2) (f64.const 6)) (local.get $s))))
    (f64.mul (local.get $x) (local.get $s)))`;

export interface ArenaProgram { arena: Arena; units: number; slots: Record<string, Slot>; pad: number }

export function arenaProgram({ arena: a, units, slots, pad }: ArenaProgram): Program {
  const enemies = units - 1;
  const h = 1 / a.rate;
  const slot = (name: string): Slot => {
    const v = slots[name];
    if (!v) throw Error(`no write slot for ${name}`);
    return v;
  };
  const storeF = (s: Slot, n: number, k: number, v: string): string =>
    (s.size / n === 4 ? `(f32.store (i32.const ${s.at + 4 * k}) (f32.demote_f64 ${v}))` : `(f64.store (i32.const ${s.at + 8 * k}) ${v})`);
  const pos = slot('pos');
  const posStore = (u: number, axis: number, v: string): string => storeF(pos, 3 * units, 3 * u + axis, v);
  const enemy = (j: number): number => ENEMY_AT + ENEMY_BYTES * j;
  const eachEnemy = (body: string): string => Array.from({ length: enemies }, (_, j) => `(local.set $b ${i(enemy(j))})${body}`).join('\n');
  let first = 0;
  const spawns = a.waves.map((n, w) => {
    const at = first;
    first += n;
    const set = Array.from({ length: enemies }, (_, j) => (j < n
      ? `(f64.store ${i(enemy(j))} ${c(a.spawns[at + j]![0])}) (f64.store ${i(enemy(j) + 8)} ${c(a.spawns[at + j]![1])})
         (i32.store ${i(enemy(j) + 16)} ${i(a.enemyHp)}) (i32.store ${i(enemy(j) + 20)} (i32.const 1)) (i32.store ${i(enemy(j) + 24)} (i32.const 0))`
      : `(i32.store ${i(enemy(j) + 20)} (i32.const 0))`)).join('\n');
    return `(if (i32.eq (local.get $w) ${i(w)}) (then ${set}))`;
  }).join('\n');
  const shot = a.damage > 0 ? `
      (local.set $r (f64.mul (f64.load ${i(YAW)}) (f64.const 0.017453292519943295)))
      (local.set $sn (call $sin (local.get $r)))
      (local.set $cs (call $sin (f64.add (local.get $r) (f64.const 1.5707963267948966))))
      (local.set $best (i32.const -1))
      (local.set $near (f64.const 1e9))
      ${eachEnemy(`
        (if (i32.load offset=20 (local.get $b)) (then
          (local.set $x (f64.load (local.get $b)))
          (local.set $z (f64.load offset=8 (local.get $b)))
          (local.set $along (f64.add (f64.mul (local.get $x) (local.get $sn)) (f64.mul (local.get $z) (local.get $cs))))
          (if (i32.and (i32.and (f64.gt (local.get $along) (f64.const 0)) (f64.lt (local.get $along) (local.get $near)))
                (f64.le (f64.abs (f64.sub (f64.mul (local.get $x) (local.get $cs)) (f64.mul (local.get $z) (local.get $sn)))) ${c(SHOT_RADIUS)}))
            (then (local.set $near (local.get $along)) (local.set $best (local.get $b))))))`)}
      (if (i32.ge_s (local.get $best) (i32.const 0)) (then
        (i32.store offset=16 (local.get $best) (i32.sub (i32.load offset=16 (local.get $best)) ${i(a.damage)}))
        (if (i32.le_s (i32.load offset=16 (local.get $best)) (i32.const 0)) (then (i32.store offset=20 (local.get $best) (i32.const 0))))))` : '';
  const hitEvery = Math.round(HIT_EVERY_S * a.rate);
  const walk = a.chase > 0 ? `
        (local.set $x (f64.load (local.get $b)))
        (local.set $z (f64.load offset=8 (local.get $b)))
        (local.set $d (f64.sqrt (f64.add (f64.mul (local.get $x) (local.get $x)) (f64.mul (local.get $z) (local.get $z)))))
        (if (f64.gt (local.get $d) ${c(HIT_REACH)})
          (then
            (local.set $s (f64.min ${c(a.chase * h)} (f64.sub (local.get $d) ${c(HIT_REACH - 0.1)})))
            (f64.store (local.get $b) (f64.sub (local.get $x) (f64.mul (f64.div (local.get $x) (local.get $d)) (local.get $s))))
            (f64.store offset=8 (local.get $b) (f64.sub (local.get $z) (f64.mul (f64.div (local.get $z) (local.get $d)) (local.get $s)))))
          (else (if (i32.load ${i(PLAYER_ALIVE)}) (then
            (if (i32.eqz (i32.load offset=24 (local.get $b)))
              (then
                ${a.hurts ? `(i32.store ${i(PLAYER_HP_AT)} (i32.sub (i32.load ${i(PLAYER_HP_AT)}) ${i(ENEMY_HIT)}))` : ''}
                (i32.store offset=24 (local.get $b) ${i(hitEvery)}))
              (else (i32.store offset=24 (local.get $b) (i32.sub (i32.load offset=24 (local.get $b)) (i32.const 1)))))))))` : `
        (f64.store (local.get $b) (f64.add (f64.load (local.get $b)) ${c(a.drift[0] * h)}))
        (f64.store offset=8 (local.get $b) (f64.add (f64.load offset=8 (local.get $b)) ${c(a.drift[1] * h)}))`;
  const count = `(local.set $alive (i32.const 0)) ${eachEnemy('(local.set $alive (i32.add (local.get $alive) (i32.load offset=20 (local.get $b))))')}`;
  const rows = slot('rows');
  const listed = (row: number): string => (row === FIRE_ROW && a.unlisted
    ? `(i32.or (i64.lt_s (local.get $k) (i64.const ${a.unlisted[0]})) (i64.gt_s (local.get $k) (i64.const ${a.unlisted[1]})))` : '(i32.const 1)');
  const listing = Array.from({ length: ROWS }, (_, row) => `
    (if ${listed(row)} (then
      (i32.store (i32.add ${i(rows.at)} (i32.mul (local.get $listed) (i32.const 12))) ${i(row)})
      (i32.store (i32.add ${i(rows.at + 4)} (i32.mul (local.get $listed) (i32.const 12))) (i32.const 0))
      (i32.store (i32.add ${i(rows.at + 8)} (i32.mul (local.get $listed) (i32.const 12))) (i32.const 0))
      (local.set $listed (i32.add (local.get $listed) (i32.const 1)))))`).join('');
  const i32At = (name: string, u: number, v: string): string => `(i32.store ${i(slot(name).at + 4 * u)} ${v})`;
  const publish = Array.from({ length: units }, (_, u) => (u === 0
    ? [posStore(0, 0, c(0)), posStore(0, 1, c(0)), posStore(0, 2, c(0)), storeF(slot('yaw'), units, 0, `(f64.load ${i(YAW)})`),
      i32At('alive', 0, `(i32.load ${i(PLAYER_ALIVE)})`), i32At('side', 0, '(i32.const 0)'), i32At('hp', 0, `(i32.load ${i(PLAYER_HP_AT)})`)]
    : [posStore(u, 0, `(f64.load ${i(enemy(u - 1))})`), posStore(u, 1, c(0)), posStore(u, 2, `(f64.load ${i(enemy(u - 1) + 8)})`),
      i32At('alive', u, `(i32.load ${i(enemy(u - 1) + 20)})`), i32At('side', u, '(i32.const 1)'), i32At('hp', u, `(i32.load ${i(enemy(u - 1) + 16)})`)]
  ).join('\n    ')).join('\n    ');
  const text = `(module
  (memory (export "memory") ${MEMORY_PAGES} ${MEMORY_PAGES})
  (global (export "reads_at") i32 (i32.const ${READS_AT}))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "assets_at") i32 (i32.const ${ASSETS_AT}))
  ${SIN}
  (func (export "init") (param $seed i64))
  (func $spawn (param $w i32)
    ${spawns}
    (i32.store ${i(WAVE)} (i32.add (local.get $w) (i32.const 1))))
  (func (export "step") (param $k i64)
    (local $q i32) (local $e i32) (local $fire i32) (local $b i32) (local $best i32) (local $alive i32) (local $listed i32)
    (local $r f64) (local $sn f64) (local $cs f64) (local $x f64) (local $z f64) (local $d f64) (local $along f64) (local $near f64) (local $s f64)
    (if (i32.eqz (i32.load ${i(READY)})) (then
      (i32.store ${i(PLAYER_HP_AT)} ${i(PLAYER_HP)})
      (i32.store ${i(PLAYER_ALIVE)} (i32.const 1))
      (i32.store ${i(READY)} (i32.const 1))))
    (if (i64.eq (local.get $k) (i64.const ${a.appear})) (then (call $spawn (i32.const 0))))
    (block $read (loop $each
      (br_if $read (i32.ge_u (local.get $q) (i32.load ${i(pad)})))
      (local.set $e (i32.add ${i(pad + 16)} (i32.mul (local.get $q) (i32.const 24))))
      (if (i32.and (i32.eq (i32.load (local.get $e)) (i32.const 2)) (i32.load ${i(PLAYER_ALIVE)}))
        (then (f64.store ${i(YAW)} (f64.sub (f64.load ${i(YAW)}) (f64.mul (f64.convert_i32_s (i32.load offset=8 (local.get $e))) ${c(LOOK_RATE)})))))
      (if (i32.and (i32.eqz (i32.load (local.get $e))) (i32.eq (i32.load offset=4 (local.get $e)) ${i(FIRE_INDEX)})) (then (local.set $fire (i32.const 1))))
      (local.set $q (i32.add (local.get $q) (i32.const 1)))
      (br $each)))
    (if (f64.gt (f64.load ${i(YAW)}) (f64.const 180)) (then (f64.store ${i(YAW)} (f64.sub (f64.load ${i(YAW)}) (f64.const 360)))))
    (if (f64.le (f64.load ${i(YAW)}) (f64.const -180)) (then (f64.store ${i(YAW)} (f64.add (f64.load ${i(YAW)}) (f64.const 360)))))
    (if (i32.and (local.get $fire) (i32.load ${i(PLAYER_ALIVE)})) (then
      (i32.store ${i(SHOTS)} (i32.add (i32.load ${i(SHOTS)}) (i32.const 1)))
      (f64.store ${i(SHOT_YAW)} (f64.load ${i(YAW)}))
      ${shot}))
    ${eachEnemy(`(if (i32.load offset=20 (local.get $b)) (then ${walk}))`)}
    (if (i32.le_s (i32.load ${i(PLAYER_HP_AT)}) (i32.const 0)) (then (i32.store ${i(PLAYER_ALIVE)} (i32.const 0))))
    ${count}
    (if (i32.and (i32.eqz (local.get $alive)) (i32.and (i32.ge_s (i32.load ${i(WAVE)}) (i32.const 1)) (i32.lt_s (i32.load ${i(WAVE)}) ${i(a.waves.length)})))
      (then (call $spawn (i32.load ${i(WAVE)})) ${count}))
    ${publish}
    ${listing}
    (i32.store ${i(slot('count').at)} (local.get $listed))
    (i32.store ${i(slot('wave').at)} (i32.load ${i(WAVE)}))
    (i32.store ${i(slot('enemies_alive').at)} (local.get $alive))
    (i32.store ${i(slot('shots').at)} (i32.load ${i(SHOTS)}))
    ${storeF(slot('shot_yaw'), 1, 0, `(f64.load ${i(SHOT_YAW)})`)}))`;
  return assemble(`arena922_${createHash('sha256').update(text).digest('hex').slice(0, 16)}`, text);
}
