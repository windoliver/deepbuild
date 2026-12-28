import {
  CLOTH, CLOTH_COUNT, DIG, DIG_WRITES, FACE_CORNERS, FALL, FEED_KILL, LIFT, LIFT_WRITES, ORACLE, ORACLE_WRITES, SCOTT, SCOTT_CELLS,
  SCOTT_WRITES, SHEET, SHEET_WRITES, SIDE_STEPS, WRITES_AT, clothWrites, endOfWrites, majorAngle, minorAngle, offsetsOf, type DigFault, type ScottPlan,
  type Writes,
} from './models.ts';

export interface Source { name: string; text: string }

const PAGE = 65_536;
const head = (bytes: number): string => `
  (memory (export "memory") ${Math.ceil(bytes / PAGE)} ${Math.ceil(bytes / PAGE)})
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))`;
function real(value: number): string {
  const bits = new DataView(new ArrayBuffer(8));
  bits.setFloat64(0, value);
  return `(f64.reinterpret_i64 (i64.const 0x${bits.getBigUint64(0).toString(16).padStart(16, '0')}))`;
}
const escaped = (bytes: Iterable<number>): string => [...bytes].map((b) => `\\${(b & 255).toString(16).padStart(2, '0')}`).join('');
const FACE_TABLE = escaped(FACE_CORNERS.flatMap((corners) => corners.flatMap((corner) => [...corner])));
const reals = (values: readonly number[]): string => escaped(new Uint8Array(new Float64Array(values).buffer));
const bump = (name: string): string => `(local.set $${name} (i32.add (local.get $${name}) (i32.const 1)))`;
const again = (label: string, name: string, below: number): string => `${bump(name)}
      (br_if $${label} (i32.lt_u (local.get $${name}) (i32.const ${below})))`;
const quadAt = (at: string, first: string): string => [0, 1, 2, 0, 2, 3].map((corner, i) =>
  `(i32.store (i32.add ${at} (i32.const ${4 * i})) (i32.add ${first} (i32.const ${corner})))`).join('\n      ');

export const idle = (name: string, writes: Writes): Source => ({
  name, text: `
(module${head(endOfWrites(writes))}
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)))`,
});

export function dig(fault: DigFault = 'none'): Source {
  const at = offsetsOf(DIG_WRITES);
  const [pos, idx, cnt] = [at['positions']!, at['indices']!, at['counts']!];
  const table = endOfWrites(DIG_WRITES);
  const dirs = table + 72;
  const t = DIG.tunnel;
  const faulty = {
    none: '',
    index: `(if (i64.eq (local.get $k) (i64.const ${DIG.faultStep}))
      (then (i32.store (i32.const ${idx + 4 * (DIG.faultChunk * DIG.maxIndices + DIG.faultAt)})
        (i32.add (i32.load (i32.const ${cnt + 8 * DIG.faultChunk})) (i32.const ${DIG.faultPast})))))`,
    nan: `(if (i64.eq (local.get $k) (i64.const ${DIG.faultStep}))
      (then (f64.store (i32.const ${pos + 24 * (DIG.faultChunk * DIG.maxVertices + DIG.faultAt) + 8}) ${real(Number.NaN)})))`,
  }[fault];
  const corner = (axis: string, k: number): string =>
    `(f64.store (i32.add (local.get $p) (i32.const ${8 * k})) (f64.mul ${real(DIG.cell)} (f64.convert_i32_s (i32.add (local.get $${axis}) (i32.load8_u (i32.add (local.get $o) (i32.const ${k})))))))`;
  return {
    name: `dig-${fault}`, text: `
(module${head(dirs + 8)}
  (global $chunk (mut i32) (i32.const 0))
  (global $v (mut i32) (i32.const 0))
  (global $n (mut i32) (i32.const 0))
  (data (i32.const ${table}) "${FACE_TABLE}")
  (data (i32.const ${dirs}) "${escaped(SIDE_STEPS.flatMap(([dx, dz]) => [dx, dz]))}")
  (func $ground (param $x i32) (param $z i32) (result i32) (local $l i32)
    (local.set $l (i32.and (local.get $x) (i32.const 31)))
    (i32.sub
      (i32.sub (i32.const 24) (i32.and (i32.add (i32.shr_u (local.get $x) (i32.const 3)) (i32.shr_u (local.get $z) (i32.const 3))) (i32.const 3)))
      (select (i32.const 6) (i32.const 0)
        (i32.and
          (i32.and (i32.ge_u (local.get $l) (i32.const 18)) (i32.lt_u (local.get $l) (i32.const 26)))
          (i32.and (i32.ge_u (local.get $z) (i32.const 18)) (i32.lt_u (local.get $z) (i32.const 26)))))))
  (func $beside (param $x i32) (param $z i32) (result i32)
    (if (result i32) (i32.or (i32.ge_u (local.get $x) (i32.const ${DIG.chunks * DIG.cells})) (i32.ge_u (local.get $z) (i32.const ${DIG.cells})))
      (then (i32.const 0))
      (else (call $ground (local.get $x) (local.get $z)))))
  (func $tunnel (param $x i32) (param $y i32) (result i32)
    (i32.and
      (i32.and (i32.ge_s (local.get $x) (i32.const ${t.x0})) (i32.lt_s (local.get $x) (i32.const ${t.x1})))
      (i32.and (i32.ge_s (local.get $y) (i32.const ${t.y0})) (i32.lt_s (local.get $y) (i32.const ${t.y1})))))
  (func $face (param $x i32) (param $y i32) (param $z i32) (param $f i32) (local $p i32) (local $o i32) (local $i i32) (local $q i32)
    (local.set $p (i32.add (i32.const ${pos}) (i32.mul (i32.add (i32.mul (global.get $chunk) (i32.const ${DIG.maxVertices})) (global.get $v)) (i32.const 24))))
    (local.set $o (i32.add (i32.const ${table}) (i32.mul (local.get $f) (i32.const 12))))
    (loop $corners
      ${corner('x', 0)}
      ${corner('y', 1)}
      ${corner('z', 2)}
      (local.set $p (i32.add (local.get $p) (i32.const 24)))
      (local.set $o (i32.add (local.get $o) (i32.const 3)))
      ${again('corners', 'i', 4)})
    (local.set $q (i32.add (i32.const ${idx}) (i32.shl (i32.add (i32.mul (global.get $chunk) (i32.const ${DIG.maxIndices})) (global.get $n)) (i32.const 2))))
    ${quadAt('(local.get $q)', '(global.get $v)')}
    (global.set $v (i32.add (global.get $v) (i32.const 4)))
    (global.set $n (i32.add (global.get $n) (i32.const 6))))
  (func $wall (param $x i32) (param $z i32) (param $f i32) (local $y i32)
    (local.set $y (i32.const ${t.y0}))
    (loop $up
      (call $face (local.get $x) (local.get $y) (local.get $z) (local.get $f))
      ${again('up', 'y', t.y1)}))
  (func $mesh (param $c i32) (param $carved i32) (local $z i32) (local $lx i32) (local $x i32) (local $h i32) (local $d i32) (local $y i32)
    (global.set $chunk (local.get $c))
    (global.set $v (i32.const 0))
    (global.set $n (i32.const 0))
    (loop $rows
      (local.set $lx (i32.const 0))
      (loop $columns
        (local.set $x (i32.add (i32.mul (local.get $c) (i32.const ${DIG.cells})) (local.get $lx)))
        (local.set $h (call $ground (local.get $x) (local.get $z)))
        (call $face (local.get $x) (i32.sub (local.get $h) (i32.const 1)) (local.get $z) (i32.const 0))
        (local.set $d (i32.const 0))
        (loop $sides
          (local.set $y (call $beside
            (i32.add (local.get $x) (i32.load8_s (i32.add (i32.const ${dirs}) (i32.shl (local.get $d) (i32.const 1)))))
            (i32.add (local.get $z) (i32.load8_s (i32.add (i32.const ${dirs + 1}) (i32.shl (local.get $d) (i32.const 1)))))))
          (block $done
            (loop $up
              (br_if $done (i32.ge_s (local.get $y) (local.get $h)))
              (if (i32.eqz (i32.and (local.get $carved) (call $tunnel (local.get $x) (local.get $y))))
                (then (call $face (local.get $x) (local.get $y) (local.get $z) (i32.add (local.get $d) (i32.const 2)))))
              ${bump('y')}
              (br $up)))
          ${again('sides', 'd', 4)})
        (if (local.get $carved)
          (then
            (if (call $tunnel (local.get $x) (i32.const ${t.y0}))
              (then
                (call $face (local.get $x) (i32.const ${t.y0 - 1}) (local.get $z) (i32.const 0))
                (call $face (local.get $x) (i32.const ${t.y1}) (local.get $z) (i32.const 1))))
            (if (i32.eq (local.get $x) (i32.const ${t.x0 - 1})) (then (call $wall (local.get $x) (local.get $z) (i32.const 2))))
            (if (i32.eq (local.get $x) (i32.const ${t.x1})) (then (call $wall (local.get $x) (local.get $z) (i32.const 3))))))
        ${again('columns', 'lx', DIG.cells)})
      ${again('rows', 'z', DIG.cells)})
    (i32.store (i32.add (i32.const ${cnt}) (i32.shl (local.get $c) (i32.const 3))) (global.get $v))
    (i32.store (i32.add (i32.const ${cnt + 4}) (i32.shl (local.get $c) (i32.const 3))) (global.get $n)))
  (func (export "init") (param $seed i64) (local $c i32)
    (loop $chunks
      (call $mesh (local.get $c) (i32.const 0))
      ${again('chunks', 'c', DIG.chunks)}))
  (func (export "step") (param $k i64)
    ${faulty}
    (if (i64.eq (local.get $k) (i64.const ${DIG.carveStep})) (then (call $mesh (i32.const ${DIG.carvedChunk}) (i32.const 1))))))`,
  };
}

export function lift(): Source {
  const at = offsetsOf(LIFT_WRITES);
  const [pos, idx, cnt] = [at['positions']!, at['indices']!, at['counts']!];
  const table = endOfWrites(LIFT_WRITES);
  const corner = (k: number, from: string): string =>
    `(f64.store (i32.add (local.get $p) (i32.const ${8 * k})) (f64.convert_i32_u (i32.add ${from} (i32.mul (i32.const ${LIFT.size}) (i32.load8_u (i32.add (local.get $o) (i32.const ${k})))))))`;
  return {
    name: 'lift', text: `
(module${head(table + 72)}
  (data (i32.const ${table}) "${FACE_TABLE}")
  (func (export "init") (param $seed i64) (local $c i32) (local $f i32) (local $i i32) (local $p i32) (local $o i32)
    (loop $chunks
      (local.set $f (i32.const 0))
      (loop $faces
        (local.set $i (i32.const 0))
        (loop $corners
          (local.set $p (i32.add (i32.const ${pos}) (i32.mul (i32.add (i32.add (i32.mul (local.get $c) (i32.const ${LIFT.maxVertices})) (i32.shl (local.get $f) (i32.const 2))) (local.get $i)) (i32.const 24))))
          (local.set $o (i32.add (i32.const ${table}) (i32.mul (i32.add (i32.shl (local.get $f) (i32.const 2)) (local.get $i)) (i32.const 3))))
          ${corner(0, `(i32.mul (i32.const ${LIFT.pitch}) (local.get $c))`)}
          ${corner(1, '(i32.const 0)')}
          ${corner(2, '(i32.const 0)')}
          ${again('corners', 'i', 4)})
        ${quadAt(`(i32.add (i32.const ${idx}) (i32.shl (i32.add (i32.mul (local.get $c) (i32.const ${LIFT.maxIndices})) (i32.mul (local.get $f) (i32.const 6))) (i32.const 2)))`, '(i32.shl (local.get $f) (i32.const 2))')}
        ${again('faces', 'f', 6)})
      (i32.store (i32.add (i32.const ${cnt}) (i32.shl (local.get $c) (i32.const 3))) (i32.const ${LIFT.maxVertices}))
      (i32.store (i32.add (i32.const ${cnt + 4}) (i32.shl (local.get $c) (i32.const 3))) (i32.const ${LIFT.maxIndices}))
      ${again('chunks', 'c', LIFT.chunks)}))
  (func (export "step") (param $k i64) (local $v i32) (local $p i32)
    (if (i64.eq (local.get $k) (i64.const ${LIFT.raiseStep}))
      (then
        (loop $each
          (local.set $p (i32.add (i32.const ${pos + 24 * LIFT.raisedChunk * LIFT.maxVertices + 8}) (i32.mul (local.get $v) (i32.const 24))))
          (f64.store (local.get $p) (f64.add (f64.load (local.get $p)) (f64.const ${LIFT.raise})))
          ${again('each', 'v', LIFT.maxVertices)})))))`,
  };
}

export function sheet(): Source {
  const at = offsetsOf(SHEET_WRITES);
  const [pos, nrm, idx, cnt] = [at['positions']!, at['normals']!, at['indices']!, at['counts']!];
  const table = endOfWrites(SHEET_WRITES);
  const vertex = `(i32.mul (i32.add (i32.add (i32.mul (local.get $c) (i32.const ${SHEET.maxVertices})) (i32.shl (local.get $q) (i32.const 2))) (local.get $i)) (i32.const 24))`;
  const along = (grid: string, k: number, more: string): string =>
    `(f64.store (i32.add (local.get $p) (i32.const ${8 * k})) (f64.mul ${real(SHEET.cell)} (f64.convert_i32_u (i32.add (i32.add ${grid} (i32.load8_u (i32.add (local.get $o) (i32.const ${k})))) ${more}))))`;
  return {
    name: 'sheet', text: `
(module${head(table + 12)}
  (data (i32.const ${table}) "${escaped(FACE_CORNERS[0]!.flatMap((corner) => [...corner]))}")
  (func (export "init") (param $seed i64) (local $c i32) (local $q i32) (local $i i32) (local $p i32) (local $o i32)
    (loop $chunks
      (local.set $q (i32.const 0))
      (loop $quads
        (local.set $i (i32.const 0))
        (loop $corners
          (local.set $p (i32.add (i32.const ${pos}) ${vertex}))
          (local.set $o (i32.add (i32.const ${table}) (i32.mul (local.get $i) (i32.const 3))))
          ${along(`(i32.rem_u (local.get $q) (i32.const ${SHEET.across}))`, 0, `(i32.mul (i32.const ${SHEET.apart}) (local.get $c))`)}
          ${along(`(i32.div_u (local.get $q) (i32.const ${SHEET.across}))`, 2, '(i32.const 0)')}
          (f64.store (i32.add (i32.add (i32.const ${nrm + 8}) ${vertex}) (i32.const 0)) (f64.const 1))
          ${again('corners', 'i', 4)})
        ${quadAt(`(i32.add (i32.const ${idx}) (i32.shl (i32.add (i32.mul (local.get $c) (i32.const ${SHEET.maxIndices})) (i32.mul (local.get $q) (i32.const 6))) (i32.const 2)))`, '(i32.shl (local.get $q) (i32.const 2))')}
        ${again('quads', 'q', SHEET.quads)})
      (i32.store (i32.add (i32.const ${cnt}) (i32.shl (local.get $c) (i32.const 3))) (i32.const ${SHEET.maxVertices}))
      (i32.store (i32.add (i32.const ${cnt + 4}) (i32.shl (local.get $c) (i32.const 3))) (i32.const ${SHEET.maxIndices}))
      ${again('chunks', 'c', SHEET.chunks)}))
  (func (export "step") (param $k i64) (local $q i32) (local $i i32) (local $y f64)
    (loop $quads
      (local.set $y (f64.mul ${real(SHEET.lift)} (f64.convert_i32_u
        (i32.rem_u (i32.add (i32.mul (i32.const 7) (local.get $q)) (i32.mul (i32.const 13) (i32.wrap_i64 (local.get $k)))) (i32.const 32)))))
      (local.set $i (i32.const 0))
      (loop $corners
        (f64.store
          (i32.add (i32.const ${pos + 24 * SHEET.movingChunk * SHEET.maxVertices + 8}) (i32.mul (i32.add (i32.shl (local.get $q) (i32.const 2)) (local.get $i)) (i32.const 24)))
          (local.get $y))
        ${again('corners', 'i', 4)})
      ${again('quads', 'q', SHEET.quads)})))`,
  };
}

export function cloth(): Source {
  const writes = clothWrites();
  const p = offsetsOf(writes)['positions']!;
  const q = endOfWrites(writes);
  const moved = (k: number, push: string): string => `
      (local.set $cur (f64.load (i32.add (local.get $p) (i32.const ${8 * k}))))
      (local.set $old (f64.load (i32.add (local.get $q) (i32.const ${8 * k}))))
      (f64.store (i32.add (local.get $q) (i32.const ${8 * k})) (local.get $cur))
      (f64.store (i32.add (local.get $p) (i32.const ${8 * k})) ${push})`;
  const coast = `(f64.add (local.get $cur) (f64.mul (f64.sub (local.get $cur) (local.get $old)) ${real(CLOTH.damping)}))`;
  const gap = (name: string, k: number): string =>
    `(local.set $${name} (f64.sub (f64.load (i32.add (local.get $pb) (i32.const ${8 * k}))) (f64.load (i32.add (local.get $pa) (i32.const ${8 * k})))))`;
  const pull = (end: string, op: 'add' | 'sub', name: string, k: number): string =>
    `(f64.store (i32.add (local.get $${end}) (i32.const ${8 * k})) (f64.${op} (f64.load (i32.add (local.get $${end}) (i32.const ${8 * k}))) (f64.mul (local.get $${name}) (local.get $f))))`;
  const pulls = (end: string, op: 'add' | 'sub'): string => ['dx', 'dy', 'dz'].map((name, k) => pull(end, op, name, k)).join('\n          ');
  return {
    name: 'cloth', text: `
(module${head(q + 24 * CLOTH_COUNT)}
  (func $link (param $a i32) (param $b i32) (local $pa i32) (local $pb i32) (local $dx f64) (local $dy f64) (local $dz f64) (local $len f64) (local $f f64)
    (local.set $pa (i32.add (i32.const ${p}) (i32.mul (local.get $a) (i32.const 24))))
    (local.set $pb (i32.add (i32.const ${p}) (i32.mul (local.get $b) (i32.const 24))))
    ${gap('dx', 0)}
    ${gap('dy', 1)}
    ${gap('dz', 2)}
    (local.set $len (f64.sqrt (f64.add (f64.add (f64.mul (local.get $dx) (local.get $dx)) (f64.mul (local.get $dy) (local.get $dy))) (f64.mul (local.get $dz) (local.get $dz)))))
    (if (f64.gt (local.get $len) (f64.const 0))
      (then
        (local.set $f (f64.div (f64.sub (local.get $len) ${real(CLOTH.spacing)}) (local.get $len)))
        (if (i32.lt_u (local.get $a) (i32.const ${CLOTH.nu}))
          (then
          ${pulls('pb', 'sub')})
          (else
          (local.set $f (f64.mul (local.get $f) (f64.const 0.5)))
          ${pulls('pa', 'add')}
          ${pulls('pb', 'sub')})))))
  (func (export "init") (param $seed i64) (local $i i32) (local $p i32) (local $x f64) (local $y f64)
    (loop $each
      (local.set $p (i32.mul (local.get $i) (i32.const 24)))
      (local.set $x (f64.add ${real(CLOTH.left)} (f64.mul ${real(CLOTH.spacing)} (f64.convert_i32_u (i32.rem_u (local.get $i) (i32.const ${CLOTH.nu}))))))
      (local.set $y (f64.sub ${real(CLOTH.top)} (f64.mul ${real(CLOTH.spacing)} (f64.convert_i32_u (i32.div_u (local.get $i) (i32.const ${CLOTH.nu}))))))
      (f64.store (i32.add (i32.const ${p}) (local.get $p)) (local.get $x))
      (f64.store (i32.add (i32.const ${p + 8}) (local.get $p)) (local.get $y))
      (f64.store (i32.add (i32.const ${p + 16}) (local.get $p)) (f64.const 0))
      (f64.store (i32.add (i32.const ${q}) (local.get $p)) (local.get $x))
      (f64.store (i32.add (i32.const ${q + 8}) (local.get $p)) (local.get $y))
      (f64.store (i32.add (i32.const ${q + 16}) (local.get $p)) (f64.const 0))
      ${again('each', 'i', CLOTH_COUNT)}))
  (func (export "step") (param $k i64) (local $i i32) (local $p i32) (local $q i32) (local $cur f64) (local $old f64) (local $wind f64) (local $pass i32) (local $r i32) (local $c i32)
    (if (i64.eqz (local.get $k)) (then (return)))
    (local.set $i (i32.const ${CLOTH.nu}))
    (loop $move
      (local.set $p (i32.add (i32.const ${p}) (i32.mul (local.get $i) (i32.const 24))))
      (local.set $q (i32.add (i32.const ${q}) (i32.mul (local.get $i) (i32.const 24))))
      (local.set $wind (f64.add ${real(CLOTH.windBase)} (f64.mul ${real(CLOTH.windSwing)} (select (f64.const 1) (f64.const -1)
        (i32.lt_u
          (i32.rem_u (i32.add (i32.wrap_i64 (local.get $k)) (i32.mul (i32.const 3) (i32.rem_u (local.get $i) (i32.const ${CLOTH.nu})))) (i32.const ${CLOTH.windPeriod}))
          (i32.const ${CLOTH.windPeriod / 2}))))))${moved(0, coast)}${moved(1, `(f64.add ${coast} ${real(FALL)})`)}${moved(2, `(f64.add ${coast} (f64.mul (local.get $wind) ${real(CLOTH.dt2)}))`)}
      ${again('move', 'i', CLOTH_COUNT)})
    (loop $passes
      (local.set $r (i32.const 0))
      (loop $rows
        (local.set $c (i32.const 0))
        (loop $columns
          (local.set $i (i32.add (i32.mul (local.get $r) (i32.const ${CLOTH.nu})) (local.get $c)))
          (if (i32.and (i32.lt_u (local.get $c) (i32.const ${CLOTH.nu - 1})) (i32.gt_u (local.get $r) (i32.const 0)))
            (then (call $link (local.get $i) (i32.add (local.get $i) (i32.const 1)))))
          (if (i32.lt_u (local.get $r) (i32.const ${CLOTH.nv - 1}))
            (then (call $link (local.get $i) (i32.add (local.get $i) (i32.const ${CLOTH.nu})))))
          ${again('columns', 'c', CLOTH.nu)})
        ${again('rows', 'r', CLOTH.nv)})
      ${again('passes', 'pass', CLOTH.passes)})))`,
  };
}

export function grayScott(plan: ScottPlan): Source {
  const at = offsetsOf(SCOTT_WRITES);
  const [pos, col, idx, cnt] = [at['positions']!, at['colors']!, at['indices']!, at['counts']!];
  const field = 8 * SCOTT_CELLS;
  const ua = endOfWrites(SCOTT_WRITES);
  const [va, ub, vb, minorCos] = [ua + field, ua + 2 * field, ua + 3 * field, ua + 4 * field];
  const [minorSin, majorCos] = [minorCos + 8 * SCOTT.ni, minorCos + 16 * SCOTT.ni];
  const majorSin = majorCos + 8 * SCOTT.nj;
  const minor = Array.from({ length: SCOTT.ni }, (_, i) => minorAngle(i));
  const major = Array.from({ length: SCOTT.nj }, (_, j) => majorAngle(j));
  const seeded = 'block' in plan.seed
    ? `(i32.and
          (i32.and (i32.ge_u (local.get $i) (i32.const ${plan.seed.block[0]})) (i32.lt_u (local.get $i) (i32.const ${plan.seed.block[1]})))
          (i32.and (i32.ge_u (local.get $j) (i32.const ${plan.seed.block[2]})) (i32.lt_u (local.get $j) (i32.const ${plan.seed.block[3]}))))`
    : `(i32.and
          (i32.lt_u (i32.and (i32.add (local.get $i) (i32.mul (i32.shr_u (local.get $j) (i32.const 5)) (i32.const ${plan.seed.lattice[2]}))) (i32.const ${plan.seed.lattice[0]})) (i32.const ${plan.seed.lattice[1]}))
          (i32.lt_u (i32.and (local.get $j) (i32.const ${plan.seed.lattice[0]})) (i32.const ${plan.seed.lattice[1]})))`;
  const tabled = (table: number, name: string): string => `(f64.load (i32.add (i32.const ${table}) (i32.shl (local.get $${name}) (i32.const 3))))`;
  const cell = (base: string, row: string, column: string): string => `(f64.load (i32.add (local.get $${base}) (i32.add (local.get $${row}) (local.get $${column}))))`;
  const spread = (base: string, own: string): string => `(f64.sub
              (f64.add (f64.add ${cell(base, 'row', 'l')} ${cell(base, 'row', 'r')}) (f64.add ${cell(base, 'down', 'o')} ${cell(base, 'up', 'o')}))
              (f64.mul (f64.const 4) (local.get $${own})))`;
  const buffers = (first: string, second: string): string => `(if (global.get $flip)
      (then ${second})
      (else ${first}))`;
  return {
    name: `gray-scott-${plan.name}`, text: `
(module${head(majorSin + 8 * SCOTT.nj)}
  (global $flip (mut i32) (i32.const 0))
  (data (i32.const ${minorCos}) "${reals(minor.map(Math.cos))}")
  (data (i32.const ${minorSin}) "${reals(minor.map(Math.sin))}")
  (data (i32.const ${majorCos}) "${reals(major.map(Math.cos))}")
  (data (i32.const ${majorSin}) "${reals(major.map(Math.sin))}")
  (func $iterate (local $su i32) (local $sv i32) (local $du i32) (local $dv i32) (local $j i32) (local $i i32) (local $row i32) (local $down i32) (local $up i32)
    (local $o i32) (local $l i32) (local $r i32) (local $u f64) (local $v f64) (local $uvv f64)
    ${buffers(
    `(local.set $su (i32.const ${ua})) (local.set $sv (i32.const ${va})) (local.set $du (i32.const ${ub})) (local.set $dv (i32.const ${vb}))`,
    `(local.set $su (i32.const ${ub})) (local.set $sv (i32.const ${vb})) (local.set $du (i32.const ${ua})) (local.set $dv (i32.const ${va}))`)}
    (loop $rows
      (local.set $row (i32.shl (local.get $j) (i32.const 10)))
      (local.set $down (i32.shl (i32.and (i32.sub (local.get $j) (i32.const 1)) (i32.const ${SCOTT.nj - 1})) (i32.const 10)))
      (local.set $up (i32.shl (i32.and (i32.add (local.get $j) (i32.const 1)) (i32.const ${SCOTT.nj - 1})) (i32.const 10)))
      (local.set $i (i32.const 0))
      (loop $columns
        (local.set $o (i32.shl (local.get $i) (i32.const 3)))
        (local.set $l (i32.shl (i32.and (i32.sub (local.get $i) (i32.const 1)) (i32.const ${SCOTT.ni - 1})) (i32.const 3)))
        (local.set $r (i32.shl (i32.and (i32.add (local.get $i) (i32.const 1)) (i32.const ${SCOTT.ni - 1})) (i32.const 3)))
        (local.set $u ${cell('su', 'row', 'o')})
        (local.set $v ${cell('sv', 'row', 'o')})
        (local.set $uvv (f64.mul (f64.mul (local.get $u) (local.get $v)) (local.get $v)))
        (f64.store (i32.add (local.get $du) (i32.add (local.get $row) (local.get $o)))
          (f64.add (local.get $u)
            (f64.add
              (f64.sub (f64.mul ${real(SCOTT.du)} ${spread('su', 'u')}) (local.get $uvv))
              (f64.mul ${real(SCOTT.feed)} (f64.sub (f64.const 1) (local.get $u))))))
        (f64.store (i32.add (local.get $dv) (i32.add (local.get $row) (local.get $o)))
          (f64.add (local.get $v)
            (f64.sub
              (f64.add (f64.mul ${real(SCOTT.dv)} ${spread('sv', 'v')}) (local.get $uvv))
              (f64.mul ${real(FEED_KILL)} (local.get $v)))))
        ${again('columns', 'i', SCOTT.ni)})
      ${again('rows', 'j', SCOTT.nj)})
    (global.set $flip (i32.xor (global.get $flip) (i32.const 1))))
  (func $paint (local $su i32) (local $sv i32) (local $k i32) (local $p i32) (local $u f64) (local $v f64)
    ${buffers(
    `(local.set $su (i32.const ${ua})) (local.set $sv (i32.const ${va}))`,
    `(local.set $su (i32.const ${ub})) (local.set $sv (i32.const ${vb}))`)}
    (loop $each
      (local.set $u (f64.load (i32.add (local.get $su) (i32.shl (local.get $k) (i32.const 3)))))
      (local.set $v (f64.load (i32.add (local.get $sv) (i32.shl (local.get $k) (i32.const 3)))))
      (local.set $p (i32.add (i32.const ${col}) (i32.shl (local.get $k) (i32.const 5))))
      (f64.store (local.get $p) (f64.min (f64.const 1) (f64.mul (f64.const 3) (local.get $v))))
      (f64.store (i32.add (local.get $p) (i32.const 8)) (f64.max (f64.const 0) (f64.sub (f64.const 1) (local.get $u))))
      (f64.store (i32.add (local.get $p) (i32.const 16)) (f64.add ${real(0.3)} (f64.mul (f64.const 0.5) (local.get $u))))
      (f64.store (i32.add (local.get $p) (i32.const 24)) (f64.const 1))
      ${again('each', 'k', SCOTT_CELLS)}))
  (func (export "init") (param $seed i64) (local $j i32) (local $i i32) (local $p i32) (local $o i32) (local $ring f64) (local $c i32) (local $b i32) (local $a i32)
    (local $q i32) (local $near i32) (local $far i32)
    (loop $rows
      (local.set $i (i32.const 0))
      (loop $columns
        (local.set $o (i32.add (i32.shl (local.get $j) (i32.const 7)) (local.get $i)))
        (local.set $p (i32.add (i32.const ${pos}) (i32.mul (local.get $o) (i32.const 24))))
        (local.set $ring (f64.add (f64.const ${SCOTT.major}) (f64.mul (f64.const ${SCOTT.minor}) ${tabled(minorCos, 'i')})))
        (f64.store (local.get $p) (f64.mul (local.get $ring) ${tabled(majorCos, 'j')}))
        (f64.store (i32.add (local.get $p) (i32.const 8)) (f64.mul (f64.const ${SCOTT.minor}) ${tabled(minorSin, 'i')}))
        (f64.store (i32.add (local.get $p) (i32.const 16)) (f64.mul (local.get $ring) ${tabled(majorSin, 'j')}))
        (if ${seeded}
          (then
            (f64.store (i32.add (i32.const ${ua}) (i32.shl (local.get $o) (i32.const 3))) ${real(SCOTT.seedU)})
            (f64.store (i32.add (i32.const ${va}) (i32.shl (local.get $o) (i32.const 3))) ${real(SCOTT.seedV)}))
          (else (f64.store (i32.add (i32.const ${ua}) (i32.shl (local.get $o) (i32.const 3))) (f64.const 1))))
        ${again('columns', 'i', SCOTT.ni)})
      ${again('rows', 'j', SCOTT.nj)})
    (loop $chunks
      (local.set $q (i32.add (i32.const ${idx}) (i32.shl (i32.mul (local.get $c) (i32.const ${SCOTT.maxIndices})) (i32.const 2))))
      (local.set $b (i32.const 0))
      (loop $bands
        (local.set $a (i32.const 0))
        (loop $quads
          (local.set $near (i32.add (i32.shl (local.get $b) (i32.const 7)) (local.get $a)))
          (local.set $far (i32.add (i32.shl (local.get $b) (i32.const 7)) (i32.and (i32.add (local.get $a) (i32.const 1)) (i32.const ${SCOTT.ni - 1}))))
          (i32.store (local.get $q) (local.get $near))
          (i32.store (i32.add (local.get $q) (i32.const 4)) (local.get $far))
          (i32.store (i32.add (local.get $q) (i32.const 8)) (i32.add (local.get $far) (i32.const ${SCOTT.ni})))
          (i32.store (i32.add (local.get $q) (i32.const 12)) (local.get $near))
          (i32.store (i32.add (local.get $q) (i32.const 16)) (i32.add (local.get $far) (i32.const ${SCOTT.ni})))
          (i32.store (i32.add (local.get $q) (i32.const 20)) (i32.add (local.get $near) (i32.const ${SCOTT.ni})))
          (local.set $q (i32.add (local.get $q) (i32.const 24)))
          ${again('quads', 'a', SCOTT.ni)})
        ${again('bands', 'b', SCOTT.rows - 1)})
      (i32.store (i32.add (i32.const ${cnt}) (i32.shl (local.get $c) (i32.const 3))) (i32.const ${SCOTT.maxVertices}))
      (i32.store (i32.add (i32.const ${cnt + 4}) (i32.shl (local.get $c) (i32.const 3))) (i32.const ${SCOTT.maxIndices}))
      ${again('chunks', 'c', SCOTT.chunks)}))
  (func (export "step") (param $k i64) (local $n i32)
    (if (i32.and (i64.gt_s (local.get $k) (i64.const 0)) (i64.lt_s (local.get $k) (i64.const ${plan.holdFrom})))
      (then
        (loop $more
          (call $iterate)
          ${again('more', 'n', plan.iterations)})))
    (if (i64.ge_s (local.get $k) (i64.const ${plan.showFrom})) (then (call $paint)))))`,
  };
}

export function oracle(indices: readonly number[], floats: readonly number[]): Source {
  const at = offsetsOf(ORACLE_WRITES);
  const [pos, idx, cnt] = [at['positions']!, at['indices']!, at['counts']!];
  const sound = Array.from({ length: ORACLE.chunks }, () => ORACLE.soundIndices).flat();
  const stored = (values: readonly number[]): string => values.map((v, i) => `(i32.store (i32.const ${idx + 4 * i}) (i32.const ${v}))`).join('\n    ');
  const broken = floats.map((x, k) => `(f64.store (i32.const ${pos + 24 * (k + 1) * ORACLE.maxVertices}) ${real(x)})`).join('\n        ');
  return {
    name: 'oracle', text: `
(module${head(endOfWrites(ORACLE_WRITES))}
  (func (export "init") (param $seed i64) (local $c i32) (local $v i32) (local $p i32)
    (loop $chunks
      (local.set $v (i32.const 0))
      (loop $corners
        (local.set $p (i32.add (i32.const ${pos}) (i32.mul (i32.add (i32.mul (local.get $c) (i32.const ${ORACLE.maxVertices})) (local.get $v)) (i32.const 24))))
        (f64.store (local.get $p) (f64.convert_i32_u (i32.add (i32.mul (i32.const ${ORACLE.pitch}) (local.get $c)) (i32.and (local.get $v) (i32.const 1)))))
        (f64.store (i32.add (local.get $p) (i32.const 16)) (f64.convert_i32_u (i32.shr_u (local.get $v) (i32.const 1))))
        ${again('corners', 'v', ORACLE.maxVertices)})
      (i32.store (i32.add (i32.const ${cnt}) (i32.shl (local.get $c) (i32.const 3))) (i32.const ${ORACLE.maxVertices}))
      (i32.store (i32.add (i32.const ${cnt + 4}) (i32.shl (local.get $c) (i32.const 3))) (i32.const ${ORACLE.maxIndices}))
      ${again('chunks', 'c', ORACLE.chunks)})
    ${stored(sound)})
  (func (export "step") (param $k i64)
    (if (i64.eq (local.get $k) (i64.const ${ORACLE.faultStep}))
      (then
        ${stored(indices)}
        ${broken}))))`,
  };
}
