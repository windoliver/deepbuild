import type { Program } from '../190/helpers.ts';
import { FORM_FIELDS, formRecord, type Box, type Form } from './rules.ts';
import { assemble } from './wat.ts';

export interface Export { name: string; params: string[]; results: string[] }
export type Controller = 'none' | 'instant' | 'no_coyote' | 'keeps_buffer' | 'fixed_windows';

const BOX = ['i32', 'f64', 'f64', 'f64', 'f64'];
export const PHYSICS2D_BASE: Export[] = [
  { name: 'world', params: ['i32', 'f64', 'i32', 'f64'], results: [] },
  { name: 'body', params: ['i32', 'f64', 'f64', 'f64', 'f64', 'f64', 'f64', 'f64'], results: ['i32'] },
  { name: 'step', params: ['i32', 'f64'], results: [] },
  { name: 'x', params: ['i32', 'i32'], results: ['f64'] },
  { name: 'y', params: ['i32', 'i32'], results: ['f64'] },
];
export const PHYSICS2D_SIDE: Export[] = [
  { name: 'one_way', params: BOX, results: ['i32'] },
  { name: 'ladder', params: BOX, results: ['i32'] },
  { name: 'side.move', params: ['i32', 'i32', 'i32', 'f64', 'f64', 'f64', 'i32'], results: [] },
];
export const PHYSICS2D_EXPORTS: Export[] = [...PHYSICS2D_BASE, ...PHYSICS2D_SIDE];
export const EXPORT_NAMES = PHYSICS2D_EXPORTS.map((e) => e.name);

export const WRITES_AT = 4096;
export const DATA_AT = 8192;
export const STATE_AT = 16384;
export const OWN_AT = 24576;
export const ASSETS_AT = 32768;

const SHAPES_AT = 6176;
const LADDERS_AT = 6688;
const bodyAt = '(i32.add (local.get $w) (i32.add (i32.const 32) (i32.mul (local.get $b) (i32.const 96))))';
const boxAt = (base: number, index: string): string => `(i32.add (local.get $w) (i32.add (i32.const ${base}) (i32.shl ${index} (i32.const 5))))`;
const f = (offset: number, at = '$at'): string => `(f64.load offset=${offset} (local.get ${at}))`;
const n = (offset: number, at = '$at'): string => `(i32.load offset=${offset} (local.get ${at}))`;
const setN = (offset: number, value: string, at = '$at'): string => `(i32.store offset=${offset} (local.get ${at}) ${value})`;
const X = 0, Y = 8, HW = 16, HH = 24, VX = 32, VY = 40, FRICTION = 48, LAUNCH = 56, ON = 60, LADDER = 64, SINCE = 68, SPENT = 72, KEPT = 76, TWICE = 80;
const over = (p: string): string => `(i32.and (f64.lt (f64.sub (local.get $x) (local.get $hw)) (f64.load offset=16 (local.get ${p}))) (f64.gt (f64.add (local.get $x) (local.get $hw)) (f64.load (local.get ${p}))))`;
const addBox = (name: string, count: number, base: number): string => `
  (func $${name} (export "${name}") (param $w i32) (param $x0 f64) (param $y0 f64) (param $x1 f64) (param $y1 f64) (result i32) (local $i i32) (local $p i32)
    (local.set $i (i32.load offset=${count} (local.get $w)))
    (if (i32.ge_u (local.get $i) (i32.const 16)) (then (return (i32.const -1))))
    (local.set $p ${boxAt(base, '(local.get $i)')})
    (f64.store (local.get $p) (local.get $x0))
    (f64.store offset=8 (local.get $p) (local.get $y0))
    (f64.store offset=16 (local.get $p) (local.get $x1))
    (f64.store offset=24 (local.get $p) (local.get $y1))
    (i32.store offset=${count} (local.get $w) (i32.add (local.get $i) (i32.const 1)))
    (local.get $i))`;

export function side2d(controller: Controller = 'none'): Program {
  const windows = controller === 'fixed_windows'
    ? '(local.set $coyote (i32.const 7)) (local.set $buffer (i32.const 6))'
    : `(local.set $coyote (i32.trunc_f64_s (f64.nearest (f64.mul (f64.load offset=24 (local.get $form)) (local.get $rate)))))
    (local.set $buffer (i32.trunc_f64_s (f64.nearest (f64.mul (f64.load offset=32 (local.get $form)) (local.get $rate)))))`;
  const inWindow = controller === 'no_coyote'
    ? `(i32.eqz ${n(SPENT)})`
    : `(i32.and (i32.eqz ${n(SPENT)}) (i32.le_s ${n(SINCE)} (local.get $coyote)))`;
  const spend = `${setN(SPENT, '(i32.const 1)')} ${setN(KEPT, '(i32.const 0)')} ${setN(TWICE, '(i32.const 0)')}`;
  const fired = controller === 'keeps_buffer'
    ? `(if (i32.and (i32.and (local.get $earlier) (i32.eqz (local.get $jump))) (i32.eqz ${n(TWICE)}))
          (then ${setN(TWICE, '(i32.const 1)')})
          (else ${spend}))`
    : spend;
  const instant = controller === 'instant'
    ? `(f64.store offset=${VX} (local.get $at) (f64.mul (local.get $sx) (f64.load (local.get $form)))) (return)`
    : '';
  return assemble(`side2d_${controller}`, `
(module
  (import "env" "__linear_memory" (memory 0))
  (func $world (export "world") (param $w i32) (param $g f64) (param $substeps i32) (param $ground f64)
    (f64.store (local.get $w) (local.get $g))
    (f64.store offset=8 (local.get $w) (local.get $ground))
    (i32.store offset=16 (local.get $w) (local.get $substeps))
    (i32.store offset=20 (local.get $w) (i32.const 0))
    (i32.store offset=24 (local.get $w) (i32.const 0))
    (i32.store offset=28 (local.get $w) (i32.const 0)))
  (func $body (export "body") (param $w i32) (param $x f64) (param $y f64) (param $hw f64) (param $hh f64)
    (param $vx f64) (param $vy f64) (param $friction f64) (result i32) (local $b i32) (local $at i32)
    (local.set $b (i32.load offset=20 (local.get $w)))
    (if (i32.ge_u (local.get $b) (i32.const 64)) (then (return (i32.const -1))))
    (local.set $at ${bodyAt})
    (f64.store offset=${X} (local.get $at) (local.get $x))
    (f64.store offset=${Y} (local.get $at) (local.get $y))
    (f64.store offset=${HW} (local.get $at) (local.get $hw))
    (f64.store offset=${HH} (local.get $at) (local.get $hh))
    (f64.store offset=${VX} (local.get $at) (local.get $vx))
    (f64.store offset=${VY} (local.get $at) (local.get $vy))
    (f64.store offset=${FRICTION} (local.get $at) (local.get $friction))
    ${setN(LAUNCH, '(f64.gt (local.get $vy) (f64.const 0))')}
    ${setN(ON, '(i32.const 0)')} ${setN(LADDER, '(i32.const 0)')} ${setN(SINCE, '(i32.const 0)')}
    ${setN(SPENT, '(i32.const 0)')} ${setN(KEPT, '(i32.const 0)')} ${setN(TWICE, '(i32.const 0)')}
    (i32.store offset=20 (local.get $w) (i32.add (local.get $b) (i32.const 1)))
    (local.get $b))${addBox('one_way', 24, SHAPES_AT)}${addBox('ladder', 28, LADDERS_AT)}
  (func $x (export "x") (param $w i32) (param $b i32) (result f64) (f64.load offset=${X} ${bodyAt}))
  (func $y (export "y") (param $w i32) (param $b i32) (result f64) (f64.load offset=${Y} ${bodyAt}))
  (func $side_move (export "side.move") (param $w i32) (param $b i32) (param $form i32) (param $rate f64) (param $sx f64) (param $sy f64) (param $jump i32)
    (local $at i32) (local $standing i32) (local $coyote i32) (local $buffer i32) (local $i i32) (local $l i32) (local $earlier i32)
    (local $x f64) (local $y f64) (local $hw f64) (local $hh f64) (local $k f64) (local $target f64) (local $v f64) (local $d f64)
    (local.set $at ${bodyAt})
    (local.set $x ${f(X)}) (local.set $y ${f(Y)}) (local.set $hw ${f(HW)}) (local.set $hh ${f(HH)})
    ${windows}
    (local.set $standing (i32.and (i32.eqz ${n(LADDER)})
      (i32.or (f64.le (f64.sub (local.get $y) (local.get $hh)) (f64.const 0)) (i32.gt_s ${n(ON)} (i32.const 0)))))
    (if (i32.and (i32.eqz ${n(LADDER)}) (f64.ne (local.get $sy) (f64.const 0)))
      (then
        (block $found
          (loop $each
            (br_if $found (i32.ge_u (local.get $i) (i32.load offset=28 (local.get $w))))
            (local.set $l ${boxAt(LADDERS_AT, '(local.get $i)')})
            (if (i32.and ${over('$l')}
                (i32.and (f64.lt (f64.sub (local.get $y) (local.get $hh)) (f64.load offset=24 (local.get $l)))
                  (f64.gt (f64.add (local.get $y) (local.get $hh)) (f64.load offset=8 (local.get $l)))))
              (then
                ${setN(LADDER, '(i32.add (local.get $i) (i32.const 1))')}
                ${setN(ON, '(i32.const 0)')}
                (br $found)))
            (local.set $i (i32.add (local.get $i) (i32.const 1)))
            (br $each)))))
    (if (local.get $standing)
      (then ${setN(SINCE, '(i32.const 0)')} ${setN(SPENT, '(i32.const 0)')} ${setN(TWICE, '(i32.const 0)')})
      (else ${setN(SINCE, `(i32.add ${n(SINCE)} (i32.const 1))`)}))
    (local.set $earlier (i32.gt_s ${n(KEPT)} (i32.const 0)))
    (if (local.get $jump) (then ${setN(KEPT, '(i32.add (local.get $buffer) (i32.const 1))')}))
    (if (i32.and (i32.gt_s ${n(KEPT)} (i32.const 0))
        (i32.or (i32.or (local.get $standing) (i32.gt_s ${n(LADDER)} (i32.const 0))) ${inWindow}))
      (then
        (f64.store offset=${VY} (local.get $at)
          (f64.sqrt (f64.mul (f64.mul (f64.const 2) (f64.load (local.get $w))) (f64.load offset=8 (local.get $form)))))
        ${setN(LAUNCH, '(i32.const 1)')} ${setN(LADDER, '(i32.const 0)')} ${setN(ON, '(i32.const 0)')}
        ${fired}))
    (if (i32.gt_s ${n(KEPT)} (i32.const 0)) (then ${setN(KEPT, `(i32.sub ${n(KEPT)} (i32.const 1))`)}))
    (if (i32.gt_s ${n(LADDER)} (i32.const 0))
      (then
        (f64.store offset=${VX} (local.get $at) (f64.const 0))
        (f64.store offset=${VY} (local.get $at) (f64.mul (local.get $sy) (f64.load offset=16 (local.get $form))))
        (return)))
    ${instant}
    (local.set $k (if (result f64) (local.get $standing) (then (f64.const 1)) (else (f64.load offset=64 (local.get $form)))))
    (local.set $target (f64.mul (local.get $sx) (f64.load (local.get $form))))
    (local.set $v ${f(VX)})
    (if (i32.or (f64.eq (local.get $sx) (f64.const 0)) (f64.lt (f64.mul (local.get $v) (local.get $target)) (f64.const 0)))
      (then
        (local.set $d (f64.div
          (f64.mul
            (f64.mul (local.get $k) (if (result f64) (f64.eq (local.get $sx) (f64.const 0)) (then (f64.const 1)) (else (f64.load offset=56 (local.get $form)))))
            (f64.div (f64.load (local.get $form)) (f64.load offset=48 (local.get $form))))
          (local.get $rate)))
        (local.set $v (if (result f64) (f64.gt (local.get $v) (f64.const 0))
          (then (f64.max (f64.const 0) (f64.sub (local.get $v) (local.get $d))))
          (else (f64.min (f64.const 0) (f64.add (local.get $v) (local.get $d)))))))
      (else
        (local.set $d (f64.div
          (f64.mul (local.get $k) (f64.div (f64.load (local.get $form)) (f64.load offset=40 (local.get $form))))
          (local.get $rate)))
        (local.set $v (if (result f64) (f64.lt (local.get $v) (local.get $target))
          (then (f64.min (local.get $target) (f64.add (local.get $v) (local.get $d))))
          (else (f64.max (local.get $target) (f64.sub (local.get $v) (local.get $d))))))))
    (f64.store offset=${VX} (local.get $at) (local.get $v)))
  (func $step (export "step") (param $w i32) (param $dt f64)
    (local $h f64) (local $g f64) (local $s i32) (local $b i32) (local $at i32) (local $p i32) (local $i i32) (local $landed i32)
    (local $x f64) (local $y f64) (local $hw f64) (local $hh f64) (local $vx f64) (local $vy f64) (local $dv f64) (local $bottom f64) (local $best f64)
    (local.set $g (f64.load (local.get $w)))
    (local.set $h (f64.div (local.get $dt) (f64.convert_i32_s (i32.load offset=16 (local.get $w)))))
    (block $done
      (loop $substep
        (br_if $done (i32.ge_s (local.get $s) (i32.load offset=16 (local.get $w))))
        (local.set $b (i32.const 0))
        (block $all
          (loop $each
            (br_if $all (i32.ge_u (local.get $b) (i32.load offset=20 (local.get $w))))
            (local.set $at ${bodyAt})
            (local.set $x ${f(X)}) (local.set $y ${f(Y)}) (local.set $hw ${f(HW)}) (local.set $hh ${f(HH)})
            (local.set $vx ${f(VX)}) (local.set $vy ${f(VY)})
            (if (i32.gt_s ${n(LADDER)} (i32.const 0))
              (then
                (local.set $p ${boxAt(LADDERS_AT, `(i32.sub ${n(LADDER)} (i32.const 1))`)})
                (local.set $x (f64.add (local.get $x) (f64.mul (local.get $vx) (local.get $h))))
                (local.set $y (f64.add (local.get $y) (f64.mul (local.get $vy) (local.get $h))))
                (if (i32.or
                    (i32.and (f64.gt (local.get $vy) (f64.const 0)) (f64.ge (f64.sub (local.get $y) (local.get $hh)) (f64.load offset=24 (local.get $p))))
                    (i32.and (f64.lt (local.get $vy) (f64.const 0)) (f64.le (f64.sub (local.get $y) (local.get $hh)) (f64.load offset=8 (local.get $p)))))
                  (then ${setN(LADDER, '(i32.const 0)')} (local.set $vy (f64.const 0))))
                (if (f64.lt (f64.sub (local.get $y) (local.get $hh)) (f64.const 0)) (then (local.set $y (local.get $hh)))))
              (else
                (if ${n(LAUNCH)}
                  (then ${setN(LAUNCH, '(i32.const 0)')} ${setN(ON, '(i32.const 0)')})
                  (else
                    (local.set $vy (f64.sub (local.get $vy) (f64.mul (local.get $g) (local.get $h))))
                    (if (i32.and
                        (i32.or (f64.le (f64.sub (local.get $y) (local.get $hh)) (f64.const 0)) (i32.gt_s ${n(ON)} (i32.const 0)))
                        (f64.lt (local.get $vy) (f64.const 0)))
                      (then
                        (local.set $dv (f64.mul (f64.sqrt (f64.mul ${f(FRICTION)} (f64.load offset=8 (local.get $w)))) (f64.neg (local.get $vy))))
                        (local.set $vy (f64.const 0))
                        (if (f64.le (f64.abs (local.get $vx)) (local.get $dv))
                          (then (local.set $vx (f64.const 0)))
                          (else (local.set $vx (if (result f64) (f64.gt (local.get $vx) (f64.const 0))
                            (then (f64.sub (local.get $vx) (local.get $dv)))
                            (else (f64.add (local.get $vx) (local.get $dv)))))))))))
                (local.set $bottom (f64.sub (local.get $y) (local.get $hh)))
                (local.set $x (f64.add (local.get $x) (f64.mul (local.get $vx) (local.get $h))))
                (local.set $y (f64.add (local.get $y) (f64.mul (local.get $vy) (local.get $h))))
                (local.set $landed (i32.const 0))
                (local.set $i (i32.const 0))
                (block $scanned
                  (loop $scan
                    (br_if $scanned (i32.ge_u (local.get $i) (i32.load offset=24 (local.get $w))))
                    (local.set $p ${boxAt(SHAPES_AT, '(local.get $i)')})
                    (if (i32.and ${over('$p')}
                        (i32.and
                          (i32.and (f64.lt (local.get $vy) (f64.const 0)) (f64.ge (local.get $bottom) (f64.load offset=24 (local.get $p))))
                          (i32.and (f64.lt (f64.sub (local.get $y) (local.get $hh)) (f64.load offset=24 (local.get $p)))
                            (i32.or (i32.eqz (local.get $landed)) (f64.gt (f64.load offset=24 (local.get $p)) (local.get $best))))))
                      (then
                        (local.set $landed (i32.add (local.get $i) (i32.const 1)))
                        (local.set $best (f64.load offset=24 (local.get $p)))))
                    (local.set $i (i32.add (local.get $i) (i32.const 1)))
                    (br $scan)))
                (if (local.get $landed)
                  (then
                    (local.set $y (f64.add (local.get $best) (local.get $hh)))
                    (local.set $vy (f64.const 0))
                    ${setN(ON, '(local.get $landed)')}))
                (if (i32.gt_s ${n(ON)} (i32.const 0))
                  (then
                    (local.set $p ${boxAt(SHAPES_AT, `(i32.sub ${n(ON)} (i32.const 1))`)})
                    (if (i32.eqz ${over('$p')}) (then ${setN(ON, '(i32.const 0)')}))))
                (if (f64.lt (f64.sub (local.get $y) (local.get $hh)) (f64.const 0)) (then (local.set $y (local.get $hh))))))
            (f64.store offset=${X} (local.get $at) (local.get $x))
            (f64.store offset=${Y} (local.get $at) (local.get $y))
            (f64.store offset=${VX} (local.get $at) (local.get $vx))
            (f64.store offset=${VY} (local.get $at) (local.get $vy))
            (local.set $b (i32.add (local.get $b) (i32.const 1)))
            (br $each)))
        (local.set $s (i32.add (local.get $s) (i32.const 1)))
        (br $substep)))))`, 'library');
}

const IMPORTS: Record<string, string> = {
  world: '(param i32 f64 i32 f64)',
  body: '(param i32 f64 f64 f64 f64 f64 f64 f64) (result i32)',
  step: '(param i32 f64)',
  x: '(param i32 i32) (result f64)',
  y: '(param i32 i32) (result f64)',
  one_way: '(param i32 f64 f64 f64 f64) (result i32)',
  ladder: '(param i32 f64 f64 f64 f64) (result i32)',
  'side.move': '(param i32 i32 i32 f64 f64 f64 i32)',
};
const call = (name: string): string => `$lib_${name.replace('.', '_')}`;
const head = (module: string, names: string[], more = ''): string => `
  (import "env" "__linear_memory" (memory 1 1))
${names.map((name) => `  (import "${module}" "${name}" (func ${call(name)} ${IMPORTS[name]!}))`).join('\n')}
  (global $reads_at (export "reads_at") i32 (i32.const 0))
  (global $writes_at (export "writes_at") i32 (i32.const ${WRITES_AT}))${more}`;
const tag = (text: string): string => text.replace(/[^a-z0-9]/gi, '_');
const dataText = (b: Buffer): string => Array.from(b, (v) => `\\${v.toString(16).padStart(2, '0')}`).join('');
const f64le = (xs: number[]): Buffer => { const b = Buffer.alloc(8 * xs.length); xs.forEach((v, i) => b.writeDoubleLE(v, 8 * i)); return b; };
const c = (v: number): string => `(f64.const ${Object.is(v, -0) ? '-0' : String(v)})`;
export type Offsets = Record<string, number>;
const at = (o: Offsets, name: string): number => {
  const v = o[name];
  if (v === undefined) throw Error(`no write offset for ${name}`);
  return WRITES_AT + v;
};

export const REST_WRITES = { y: { type: 'f64' as const } };
export function restProgram(o: Offsets, module: string): Program {
  return assemble(`rest_${tag(module)}_${at(o, 'y')}`, `
(module${head(module, ['world', 'body', 'step', 'y'])}
  (func $init (export "init") (param $seed i64)
    (call ${call('world')} (i32.const ${STATE_AT}) (f64.const 9.81) (i32.const 1) (f64.const 0.5))
    (drop (call ${call('body')} (i32.const ${STATE_AT}) (f64.const 0) (f64.const 0.5) (f64.const 0.5) (f64.const 0.5) (f64.const 0) (f64.const 0) (f64.const 0.5))))
  (func $step (export "step") (param $k i64)
    (call ${call('step')} (i32.const ${STATE_AT}) (f64.div (f64.const 1) (f64.const 120)))
    (f64.store (i32.const ${at(o, 'y')}) (call ${call('y')} (i32.const ${STATE_AT}) (i32.const 0))))
  (data (i32.const ${DATA_AT}) "\\00"))`, 'program');
}

export interface Launch { ledge: Box; half: number; speed: number; rate: number }
export const LAUNCH_WRITES = { bottom: { type: 'f64' as const } };
export function launchProgram(o: Offsets, module: string, l: Launch): Program {
  return assemble(`launch_${tag(module)}_${tag(JSON.stringify(l))}_${at(o, 'bottom')}`, `
(module${head(module, ['world', 'body', 'step', 'y', 'one_way'])}
  (func $init (export "init") (param $seed i64)
    (call ${call('world')} (i32.const ${STATE_AT}) (f64.const 9.81) (i32.const 1) (f64.const 0.5))
    (drop (call ${call('one_way')} (i32.const ${STATE_AT}) ${c(l.ledge.x0)} ${c(l.ledge.y0)} ${c(l.ledge.x1)} ${c(l.ledge.y1)}))
    (drop (call ${call('body')} (i32.const ${STATE_AT}) (f64.const 0) ${c(l.half)} ${c(l.half)} ${c(l.half)} (f64.const 0) ${c(l.speed)} (f64.const 0))))
  (func $step (export "step") (param $k i64)
    (call ${call('step')} (i32.const ${STATE_AT}) (f64.div (f64.const 1) ${c(l.rate)}))
    (f64.store (i32.const ${at(o, 'bottom')}) (f64.sub (call ${call('y')} (i32.const ${STATE_AT}) (i32.const 0)) ${c(l.half)})))
  (data (i32.const ${DATA_AT}) "\\00"))`, 'program');
}

export const CLIMB = { region: { x0: -0.5, y0: -0.005, x1: 0.5, y1: 3.995 }, half: 0.25, rate: 120, held: 240 };
export const CLIMB_WRITES = { speed: { type: 'f64' as const } };
export function climbProgram(o: Offsets, module: string, form: Form): Program {
  const r = CLIMB.region;
  return assemble(`climb_${tag(module)}_${at(o, 'speed')}`, `
(module${head(module, ['world', 'body', 'step', 'y', 'ladder', 'side.move'])}
  (func $init (export "init") (param $seed i64)
    (call ${call('world')} (i32.const ${STATE_AT}) (f64.const 9.81) (i32.const 1) (f64.const 0.5))
    (drop (call ${call('ladder')} (i32.const ${STATE_AT}) ${c(r.x0)} ${c(r.y0)} ${c(r.x1)} ${c(r.y1)}))
    (drop (call ${call('body')} (i32.const ${STATE_AT}) (f64.const 0) ${c(CLIMB.half)} ${c(CLIMB.half)} ${c(CLIMB.half)} (f64.const 0) (f64.const 0) (f64.const 0))))
  (func $step (export "step") (param $k i64) (local $before f64)
    (local.set $before (call ${call('y')} (i32.const ${STATE_AT}) (i32.const 0)))
    (call ${call('side.move')} (i32.const ${STATE_AT}) (i32.const 0) (i32.const ${DATA_AT}) ${c(CLIMB.rate)} (f64.const 0)
      (if (result f64) (i64.lt_s (local.get $k) (i64.const ${CLIMB.held})) (then (f64.const 1)) (else (f64.const 0))) (i32.const 0))
    (call ${call('step')} (i32.const ${STATE_AT}) (f64.div (f64.const 1) ${c(CLIMB.rate)}))
    (f64.store (i32.const ${at(o, 'speed')}) (f64.mul (f64.sub (call ${call('y')} (i32.const ${STATE_AT}) (i32.const 0)) (local.get $before)) ${c(CLIMB.rate)})))
  (data (i32.const ${DATA_AT}) "${dataText(f64le(formRecord(form)))}"))`, 'program');
}

export interface Side { rate: number; form: Form; start: [number, number]; half: number; exit: Box; pos: 'vec2' | 'vec3'; pad: number }
export const sideWrites = (pos: 'vec2' | 'vec3'): Record<string, { type: string; count?: number }> =>
  ({ pos: { type: pos }, facing: { type: 'i32' }, alive: { type: 'i32' }, side: { type: 'i32' }, hp: { type: 'i32' }, won: { type: 'i32' } });
const HAZARDS = OWN_AT + 64;
const STICK_X = OWN_AT, STICK_Y = OWN_AT + 8, HAZARD_COUNT = OWN_AT + 16, READY = OWN_AT + 20;
export function sideProgram(o: Offsets, module: string, s: Side): Program {
  const w = `(i32.const ${STATE_AT})`;
  const pos = at(o, 'pos');
  const inside = (b: Box): string => `(i32.and
        (i32.and (f64.gt (local.get $x) ${c(b.x0)}) (f64.lt (local.get $x) ${c(b.x1)}))
        (i32.and (f64.gt (local.get $y) ${c(b.y0)}) (f64.lt (local.get $y) ${c(b.y1)})))`;
  return assemble(`side_${tag(module)}_${s.rate}_${s.pos}_${s.pad}_${pos}_${at(o, 'facing')}_${at(o, 'alive')}_${at(o, 'side')}_${at(o, 'hp')}_${at(o, 'won')}_${tag(JSON.stringify([s.form, s.start, s.half, s.exit]))}`, `
(module${head(module, ['world', 'body', 'step', 'x', 'y', 'one_way', 'ladder', 'side.move'], `
  (global $assets_at (export "assets_at") i32 (i32.const ${ASSETS_AT}))`)}
  (func $init (export "init") (param $seed i64))
  (func $setup (local $i i32) (local $row i32) (local $class i32) (local $h i32)
    (call ${call('world')} ${w} (f64.const 9.81) (i32.const 1) (f64.const 0.5))
    (block $done
      (loop $each
        (br_if $done (i32.ge_u (local.get $i) (i32.load (i32.const ${ASSETS_AT + 8}))))
        (local.set $row (i32.add (i32.const ${ASSETS_AT + 12}) (i32.mul (local.get $i) (i32.const 40))))
        (local.set $class (i32.load offset=32 align=1 (local.get $row)))
        (if (i32.eq (local.get $class) (i32.const 1))
          (then (drop (call ${call('one_way')} ${w} (f64.load align=1 (local.get $row)) (f64.load offset=8 align=1 (local.get $row))
            (f64.load offset=16 align=1 (local.get $row)) (f64.load offset=24 align=1 (local.get $row))))))
        (if (i32.eq (local.get $class) (i32.const 2))
          (then (drop (call ${call('ladder')} ${w} (f64.load align=1 (local.get $row)) (f64.load offset=8 align=1 (local.get $row))
            (f64.load offset=16 align=1 (local.get $row)) (f64.load offset=24 align=1 (local.get $row))))))
        (if (i32.and (i32.eq (local.get $class) (i32.const 3)) (i32.lt_u (i32.load (i32.const ${HAZARD_COUNT})) (i32.const 16)))
          (then
            (local.set $h (i32.add (i32.const ${HAZARDS}) (i32.shl (i32.load (i32.const ${HAZARD_COUNT})) (i32.const 5))))
            (f64.store (local.get $h) (f64.load align=1 (local.get $row)))
            (f64.store offset=8 (local.get $h) (f64.load offset=8 align=1 (local.get $row)))
            (f64.store offset=16 (local.get $h) (f64.load offset=16 align=1 (local.get $row)))
            (f64.store offset=24 (local.get $h) (f64.load offset=24 align=1 (local.get $row)))
            (i32.store (i32.const ${HAZARD_COUNT}) (i32.add (i32.load (i32.const ${HAZARD_COUNT})) (i32.const 1)))))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $each)))
    (drop (call ${call('body')} ${w} ${c(s.start[0])} ${c(s.start[1])} ${c(s.half)} ${c(s.half)} (f64.const 0) (f64.const 0) (f64.const 0)))
    (i32.store (i32.const ${at(o, 'facing')}) (i32.const 1))
    (i32.store (i32.const ${at(o, 'alive')}) (i32.const 1))
    (i32.store (i32.const ${at(o, 'hp')}) (i32.const 1))
    (i32.store (i32.const ${READY}) (i32.const 1)))
  (func $step (export "step") (param $k i64) (local $i i32) (local $e i32) (local $jump i32) (local $h i32) (local $x f64) (local $y f64)
    (if (i32.eqz (i32.load (i32.const ${READY}))) (then (call $setup)))
    (block $read
      (loop $each
        (br_if $read (i32.ge_u (local.get $i) (i32.load (i32.const ${s.pad}))))
        (local.set $e (i32.add (i32.const ${s.pad + 16}) (i32.mul (local.get $i) (i32.const 24))))
        (if (i32.and (i32.eq (i32.load (local.get $e)) (i32.const 1)) (i32.eqz (i32.load offset=4 (local.get $e))))
          (then
            (f64.store (i32.const ${STICK_X}) (f64.div (f64.convert_i32_s (i32.load offset=8 (local.get $e))) (f64.const 64)))
            (f64.store (i32.const ${STICK_Y}) (f64.div (f64.convert_i32_s (i32.load offset=12 (local.get $e))) (f64.const 64)))))
        (if (i32.and (i32.eqz (i32.load (local.get $e))) (i32.eqz (i32.load offset=4 (local.get $e))))
          (then (local.set $jump (i32.const 1))))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $each)))
    (if (i32.load (i32.const ${at(o, 'alive')}))
      (then
        (call ${call('side.move')} ${w} (i32.const 0) (i32.const ${DATA_AT}) ${c(s.rate)}
          (f64.load (i32.const ${STICK_X})) (f64.load (i32.const ${STICK_Y})) (local.get $jump))
        (call ${call('step')} ${w} (f64.div (f64.const 1) ${c(s.rate)}))
        (if (f64.gt (f64.load (i32.const ${STICK_X})) (f64.const 0)) (then (i32.store (i32.const ${at(o, 'facing')}) (i32.const 1))))
        (if (f64.lt (f64.load (i32.const ${STICK_X})) (f64.const 0)) (then (i32.store (i32.const ${at(o, 'facing')}) (i32.const -1))))))
    (local.set $x (call ${call('x')} ${w} (i32.const 0)))
    (local.set $y (call ${call('y')} ${w} (i32.const 0)))
    (f64.store (i32.const ${pos}) (local.get $x))
    (f64.store (i32.const ${pos + 8}) (local.get $y))
    (local.set $i (i32.const 0))
    (block $safe
      (loop $each
        (br_if $safe (i32.ge_u (local.get $i) (i32.load (i32.const ${HAZARD_COUNT}))))
        (local.set $h (i32.add (i32.const ${HAZARDS}) (i32.shl (local.get $i) (i32.const 5))))
        (if (i32.and
            (i32.and (f64.lt (f64.sub (local.get $x) ${c(s.half)}) (f64.load offset=16 (local.get $h))) (f64.gt (f64.add (local.get $x) ${c(s.half)}) (f64.load (local.get $h))))
            (i32.and (f64.lt (f64.sub (local.get $y) ${c(s.half)}) (f64.load offset=24 (local.get $h))) (f64.gt (f64.add (local.get $y) ${c(s.half)}) (f64.load offset=8 (local.get $h)))))
          (then
            (i32.store (i32.const ${at(o, 'alive')}) (i32.const 0))
            (i32.store (i32.const ${at(o, 'hp')}) (i32.const 0))))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $each)))
    (if ${inside(s.exit)} (then (i32.store (i32.const ${at(o, 'won')}) (i32.const 1)))))
  (data (i32.const ${DATA_AT}) "${dataText(f64le(formRecord(s.form)))}"))`, 'program');
}

export const PROBE_TEXT = `
(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)))`;
export const probeProgram = (): Program => assemble('probe939', PROBE_TEXT);
export const FORM_BYTES = 8 * FORM_FIELDS.length;
