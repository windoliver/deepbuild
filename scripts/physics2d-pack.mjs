import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const assembler = process.argv[2];
if (!assembler) throw Error('usage: node scripts/physics2d-pack.mjs <assembler>');
const INTERFACE = 'physics2d.lib@2';
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'packs', 'physics2d-2.0.0');
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const canonical = (v) => Array.isArray(v) ? `[${v.map(canonical).join(',')}]`
  : v !== null && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`
  : JSON.stringify(v);
const assets = [];
function put(path, bytes) {
  mkdirSync(dirname(join(OUT, path)), { recursive: true });
  writeFileSync(join(OUT, path), bytes);
  const sha = sha256(bytes);
  assets.push({ path, sha256: sha, size: bytes.length });
  return sha;
}
function assemble(name, text, form) {
  const dir = mkdtempSync(join(tmpdir(), 'physics2d-pack-'));
  try {
    writeFileSync(join(dir, `${name}.wat`), text);
    const run = spawnSync(assembler, [dir, ...(form === 'module' ? [] : [`--${form}`]), join(dir, `${name}.wat`)], { encoding: 'utf8' });
    if (run.status !== 0) throw Error(`${name} doesn't assemble: ${run.stderr}`);
    return readFileSync(join(dir, `${name}.wasm`));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
function object(name, text, form) {
  mkdirSync(join(OUT, 'src'), { recursive: true });
  writeFileSync(join(OUT, 'src', `${name}.wat`), text.trimStart());
  return put(`objects/${name}.wasm`, assemble(name, text, form));
}
const fixture = (name, f) => put(`fixtures/${name}.json`, Buffer.from(`${JSON.stringify({ name, ...f }, null, 2)}\n`));

const EXPORTS = [
  { name: 'world', params: ['i32', 'f64', 'i32', 'f64'], results: [] },
  { name: 'body', params: ['i32', 'f64', 'f64', 'f64', 'f64', 'f64', 'f64', 'f64'], results: ['i32'] },
  { name: 'step', params: ['i32', 'f64'], results: [] },
  { name: 'x', params: ['i32', 'i32'], results: ['f64'] },
  { name: 'y', params: ['i32', 'i32'], results: ['f64'] },
  { name: 'one_way', params: ['i32', 'f64', 'f64', 'f64', 'f64'], results: ['i32'] },
  { name: 'ladder', params: ['i32', 'f64', 'f64', 'f64', 'f64'], results: ['i32'] },
  { name: 'side.move', params: ['i32', 'i32', 'i32', 'f64', 'f64', 'f64', 'i32'], results: [] },
];
const sig = (e) => `${e.params.length ? `(param ${e.params.join(' ')})` : ''}${e.results.length ? ` (result ${e.results.join(' ')})` : ''}`;
const local = (name) => name.replace('.', '_');
const G = 9.81;
const FEEL = { coyote: 0.12, buffer: 0.10, to_run: 0.15, to_stop: 0.10, turn: 2, air: 0.5 };
const FORM = ['run', 'jump', 'climb', 'coyote', 'buffer', 'to_run', 'to_stop', 'turn', 'air'];
const BODIES = 64, BOXES = 16;

class World {
  constructor(g, substeps, ground) {
    Object.assign(this, { g, substeps, ground, bodies: [], shapes: [], ladders: [] });
  }
  body(x, y, hw, hh, vx, vy, friction) {
    if (this.bodies.length >= BODIES) return -1;
    return this.bodies.push({ x, y, hw, hh, vx, vy, friction, launch: vy > 0, on: 0, ladder: 0, since: 0, spent: false, kept: 0 }) - 1;
  }
  box(list, x0, y0, x1, y1) {
    if (list.length >= BOXES) return -1;
    return list.push({ x0, y0, x1, y1 }) - 1;
  }
  stands(a) {
    return a.ladder === 0 && (a.y - a.hh <= 0 || a.on > 0);
  }
  sideMove(b, form, rate, stickX, stickY, jump) {
    const a = this.bodies[b];
    const coyote = Math.floor(form.coyote * rate + 0.5), buffer = Math.floor(form.buffer * rate + 0.5);
    const standing = this.stands(a);
    if (a.ladder === 0 && stickY !== 0) {
      const at = this.ladders.findIndex((l) => a.x - a.hw < l.x1 && a.x + a.hw > l.x0 && a.y - a.hh < l.y1 && a.y + a.hh > l.y0);
      if (at >= 0) Object.assign(a, { ladder: at + 1, on: 0 });
    }
    if (standing) Object.assign(a, { since: 0, spent: false });
    else a.since += 1;
    if (jump) a.kept = buffer + 1;
    if (a.kept > 0 && (standing || a.ladder > 0 || (!a.spent && a.since <= coyote))) {
      Object.assign(a, { vy: Math.sqrt(2 * this.g * form.jump), launch: true, ladder: 0, on: 0, spent: true, kept: 0 });
    }
    if (a.kept > 0) a.kept -= 1;
    if (a.ladder > 0) {
      Object.assign(a, { vx: 0, vy: stickY * form.climb });
      return;
    }
    const k = standing ? 1 : form.air, target = stickX * form.run;
    if (stickX === 0 || a.vx * target < 0) {
      const d = (k * (stickX === 0 ? 1 : form.turn) * (form.run / form.to_stop)) / rate;
      a.vx = a.vx > 0 ? Math.max(0, a.vx - d) : Math.min(0, a.vx + d);
    } else {
      const d = (k * (form.run / form.to_run)) / rate;
      a.vx = a.vx < target ? Math.min(target, a.vx + d) : Math.max(target, a.vx - d);
    }
  }
  step(dt) {
    const h = dt / this.substeps;
    const over = (a, p) => a.x - a.hw < p.x1 && a.x + a.hw > p.x0;
    for (let s = 0; s < this.substeps; s++) {
      for (const a of this.bodies) {
        if (a.ladder > 0) {
          const l = this.ladders[a.ladder - 1];
          a.x += a.vx * h;
          a.y += a.vy * h;
          if ((a.vy > 0 && a.y - a.hh >= l.y1) || (a.vy < 0 && a.y - a.hh <= l.y0)) Object.assign(a, { ladder: 0, vy: 0 });
          if (a.y - a.hh < 0) a.y = a.hh;
          continue;
        }
        if (a.launch) Object.assign(a, { launch: false, on: 0 });
        else {
          a.vy -= this.g * h;
          if ((a.y - a.hh <= 0 || a.on > 0) && a.vy < 0) {
            const dv = Math.sqrt(a.friction * this.ground) * -a.vy;
            a.vy = 0;
            a.vx = Math.abs(a.vx) <= dv ? 0 : a.vx > 0 ? a.vx - dv : a.vx + dv;
          }
        }
        const bottom = a.y - a.hh;
        a.x += a.vx * h;
        a.y += a.vy * h;
        let landed = 0;
        this.shapes.forEach((p, i) => {
          if (over(a, p) && a.vy < 0 && bottom >= p.y1 && a.y - a.hh < p.y1 && (landed === 0 || p.y1 > this.shapes[landed - 1].y1)) landed = i + 1;
        });
        if (landed > 0) Object.assign(a, { y: this.shapes[landed - 1].y1 + a.hh, vy: 0, on: landed });
        if (a.on > 0 && !over(a, this.shapes[a.on - 1])) a.on = 0;
        if (a.y - a.hh < 0) a.y = a.hh;
      }
    }
  }
}

const MU = {
  geometric: '(f64.sqrt (f64.mul (f64.load offset=48 (local.get $a)) (f64.load offset=8 (local.get $w))))',
  average: '(f64.mul (f64.add (f64.load offset=48 (local.get $a)) (f64.load offset=8 (local.get $w))) (f64.const 0.5))',
};
const BLOCKS_FROM_BELOW = `
                      (if (i32.and (f64.gt (local.get $vy) (f64.const 0))
                            (i32.and (f64.le (local.get $top) (f64.load offset=8 (local.get $p)))
                              (f64.gt (f64.add (f64.load offset=8 (local.get $a)) (f64.load offset=24 (local.get $a))) (f64.load offset=8 (local.get $p)))))
                        (then
                          (f64.store offset=8 (local.get $a) (f64.sub (f64.load offset=8 (local.get $p)) (f64.load offset=24 (local.get $a))))
                          (f64.store offset=40 (local.get $a) (f64.const 0))
                          (local.set $vy (f64.const 0))))`;
const FLOATS = `
                      (i32.store offset=80 (local.get $a) (i32.const 1))`;
const box = (name, count, at) => `
  (func (export "${name}") (param $w i32) (param $x0 f64) (param $y0 f64) (param $x1 f64) (param $y1 f64) (result i32)
    (local $n i32) (local $p i32)
    (local.set $n (i32.load offset=${count} (local.get $w)))
    (if (i32.ge_s (local.get $n) (i32.const ${BOXES})) (then (return (i32.const -1))))
    (local.set $p (call $${at} (local.get $w) (local.get $n)))
    (f64.store (local.get $p) (local.get $x0))
    (f64.store offset=8 (local.get $p) (local.get $y0))
    (f64.store offset=16 (local.get $p) (local.get $x1))
    (f64.store offset=24 (local.get $p) (local.get $y1))
    (i32.store offset=${count} (local.get $w) (i32.add (local.get $n) (i32.const 1)))
    (local.get $n))`;
const steps = (seconds) => `(i32.trunc_f64_s (f64.floor (f64.add (f64.mul (f64.load offset=${8 * FORM.indexOf(seconds)} (local.get $form)) (local.get $rate)) (f64.const 0.5))))`;
const library = ({ mu = 'geometric', fromBelow = false, floats = false } = {}) => `
(module
  (import "env" "__linear_memory" (memory 0))
  (func $at (param $w i32) (param $b i32) (result i32)
    (i32.add (i32.add (local.get $w) (i32.const 32)) (i32.mul (local.get $b) (i32.const 88))))
  (func $shape (param $w i32) (param $i i32) (result i32)
    (i32.add (i32.add (local.get $w) (i32.const ${32 + 88 * BODIES})) (i32.shl (local.get $i) (i32.const 5))))
  (func $rung (param $w i32) (param $i i32) (result i32)
    (i32.add (i32.add (local.get $w) (i32.const ${32 + 88 * BODIES + 32 * BOXES})) (i32.shl (local.get $i) (i32.const 5))))
  (func $over (param $a i32) (param $p i32) (result i32)
    (i32.and
      (f64.lt (f64.sub (f64.load (local.get $a)) (f64.load offset=16 (local.get $a))) (f64.load offset=16 (local.get $p)))
      (f64.gt (f64.add (f64.load (local.get $a)) (f64.load offset=16 (local.get $a))) (f64.load (local.get $p)))))
  (func $bottom (param $a i32) (result f64)
    (f64.sub (f64.load offset=8 (local.get $a)) (f64.load offset=24 (local.get $a))))
  (func $supported (param $a i32) (result i32)
    (i32.or (f64.le (call $bottom (local.get $a)) (f64.const 0)) (i32.gt_s (i32.load offset=60 (local.get $a)) (i32.const 0))))
  (func (export "world") (param $w i32) (param $g f64) (param $substeps i32) (param $ground f64)
    (f64.store (local.get $w) (local.get $g))
    (f64.store offset=8 (local.get $w) (local.get $ground))
    (i32.store offset=16 (local.get $w) (local.get $substeps))
    (i32.store offset=20 (local.get $w) (i32.const 0))
    (i32.store offset=24 (local.get $w) (i32.const 0))
    (i32.store offset=28 (local.get $w) (i32.const 0)))
  (func (export "body") (param $w i32) (param $x f64) (param $y f64) (param $hw f64) (param $hh f64)
    (param $vx f64) (param $vy f64) (param $f f64) (result i32) (local $b i32) (local $a i32)
    (local.set $b (i32.load offset=20 (local.get $w)))
    (if (i32.ge_s (local.get $b) (i32.const ${BODIES})) (then (return (i32.const -1))))
    (local.set $a (call $at (local.get $w) (local.get $b)))
    (f64.store (local.get $a) (local.get $x))
    (f64.store offset=8 (local.get $a) (local.get $y))
    (f64.store offset=16 (local.get $a) (local.get $hw))
    (f64.store offset=24 (local.get $a) (local.get $hh))
    (f64.store offset=32 (local.get $a) (local.get $vx))
    (f64.store offset=40 (local.get $a) (local.get $vy))
    (f64.store offset=48 (local.get $a) (local.get $f))
    (i32.store offset=56 (local.get $a) (f64.gt (local.get $vy) (f64.const 0)))
    (i32.store offset=60 (local.get $a) (i32.const 0))
    (i32.store offset=64 (local.get $a) (i32.const 0))
    (i32.store offset=68 (local.get $a) (i32.const 0))
    (i32.store offset=72 (local.get $a) (i32.const 0))
    (i32.store offset=76 (local.get $a) (i32.const 0))
    (i32.store offset=80 (local.get $a) (i32.const 0))
    (i32.store offset=20 (local.get $w) (i32.add (local.get $b) (i32.const 1)))
    (local.get $b))${box('one_way', 24, 'shape')}${box('ladder', 28, 'rung')}
  (func (export "x") (param $w i32) (param $b i32) (result f64)
    (f64.load (call $at (local.get $w) (local.get $b))))
  (func (export "y") (param $w i32) (param $b i32) (result f64)
    (f64.load offset=8 (call $at (local.get $w) (local.get $b))))
  (func (export "side.move") (param $w i32) (param $b i32) (param $form i32) (param $rate f64) (param $sx f64) (param $sy f64) (param $jump i32)
    (local $a i32) (local $coyote i32) (local $buffer i32) (local $standing i32) (local $i i32) (local $l i32)
    (local $run f64) (local $k f64) (local $target f64) (local $v f64) (local $d f64)
    (local.set $a (call $at (local.get $w) (local.get $b)))
    (local.set $coyote ${steps('coyote')})
    (local.set $buffer ${steps('buffer')})
    (local.set $standing (i32.and (i32.eqz (i32.load offset=64 (local.get $a))) (call $supported (local.get $a))))
    (if (i32.and (i32.eqz (i32.load offset=64 (local.get $a))) (f64.ne (local.get $sy) (f64.const 0)))
      (then
        (block $found
          (loop $each
            (br_if $found (i32.ge_s (local.get $i) (i32.load offset=28 (local.get $w))))
            (local.set $l (call $rung (local.get $w) (local.get $i)))
            (if (i32.and (call $over (local.get $a) (local.get $l))
                  (i32.and
                    (f64.lt (call $bottom (local.get $a)) (f64.load offset=24 (local.get $l)))
                    (f64.gt (f64.add (f64.load offset=8 (local.get $a)) (f64.load offset=24 (local.get $a))) (f64.load offset=8 (local.get $l)))))
              (then
                (i32.store offset=64 (local.get $a) (i32.add (local.get $i) (i32.const 1)))
                (i32.store offset=60 (local.get $a) (i32.const 0))
                (i32.store offset=80 (local.get $a) (i32.const 0))
                (br $found)))
            (local.set $i (i32.add (local.get $i) (i32.const 1)))
            (br $each)))))
    (if (local.get $standing)
      (then
        (i32.store offset=68 (local.get $a) (i32.const 0))
        (i32.store offset=72 (local.get $a) (i32.const 0)))
      (else (i32.store offset=68 (local.get $a) (i32.add (i32.load offset=68 (local.get $a)) (i32.const 1)))))
    (if (local.get $jump) (then (i32.store offset=76 (local.get $a) (i32.add (local.get $buffer) (i32.const 1)))))
    (if (i32.and (i32.gt_s (i32.load offset=76 (local.get $a)) (i32.const 0))
          (i32.or (i32.or (local.get $standing) (i32.gt_s (i32.load offset=64 (local.get $a)) (i32.const 0)))
            (i32.and (i32.eqz (i32.load offset=72 (local.get $a))) (i32.le_s (i32.load offset=68 (local.get $a)) (local.get $coyote)))))
      (then
        (f64.store offset=40 (local.get $a) (f64.sqrt (f64.mul (f64.mul (f64.const 2) (f64.load (local.get $w))) (f64.load offset=8 (local.get $form)))))
        (i32.store offset=56 (local.get $a) (i32.const 1))
        (i32.store offset=64 (local.get $a) (i32.const 0))
        (i32.store offset=60 (local.get $a) (i32.const 0))
        (i32.store offset=80 (local.get $a) (i32.const 0))
        (i32.store offset=72 (local.get $a) (i32.const 1))
        (i32.store offset=76 (local.get $a) (i32.const 0))))
    (if (i32.gt_s (i32.load offset=76 (local.get $a)) (i32.const 0))
      (then (i32.store offset=76 (local.get $a) (i32.sub (i32.load offset=76 (local.get $a)) (i32.const 1)))))
    (if (i32.gt_s (i32.load offset=64 (local.get $a)) (i32.const 0))
      (then
        (f64.store offset=32 (local.get $a) (f64.const 0))
        (f64.store offset=40 (local.get $a) (f64.mul (local.get $sy) (f64.load offset=16 (local.get $form))))
        (return)))
    (local.set $run (f64.load (local.get $form)))
    (local.set $k (select (f64.const 1) (f64.load offset=64 (local.get $form)) (local.get $standing)))
    (local.set $target (f64.mul (local.get $sx) (local.get $run)))
    (local.set $v (f64.load offset=32 (local.get $a)))
    (if (i32.or (f64.eq (local.get $sx) (f64.const 0)) (f64.lt (f64.mul (local.get $v) (local.get $target)) (f64.const 0)))
      (then
        (local.set $d (f64.div
          (f64.mul
            (f64.mul (local.get $k) (select (f64.const 1) (f64.load offset=56 (local.get $form)) (f64.eq (local.get $sx) (f64.const 0))))
            (f64.div (local.get $run) (f64.load offset=48 (local.get $form))))
          (local.get $rate)))
        (local.set $v (if (result f64) (f64.gt (local.get $v) (f64.const 0))
          (then (f64.max (f64.const 0) (f64.sub (local.get $v) (local.get $d))))
          (else (f64.min (f64.const 0) (f64.add (local.get $v) (local.get $d)))))))
      (else
        (local.set $d (f64.div (f64.mul (local.get $k) (f64.div (local.get $run) (f64.load offset=40 (local.get $form)))) (local.get $rate)))
        (local.set $v (if (result f64) (f64.lt (local.get $v) (local.get $target))
          (then (f64.min (local.get $target) (f64.add (local.get $v) (local.get $d))))
          (else (f64.max (local.get $target) (f64.sub (local.get $v) (local.get $d))))))))
    (f64.store offset=32 (local.get $a) (local.get $v)))
  (func (export "step") (param $w i32) (param $dt f64)
    (local $h f64) (local $s i32) (local $b i32) (local $a i32) (local $l i32) (local $p i32) (local $i i32) (local $landed i32)
    (local $vx f64) (local $vy f64) (local $dv f64) (local $bottom f64) (local $top f64)
    (local.set $h (f64.div (local.get $dt) (f64.convert_i32_s (i32.load offset=16 (local.get $w)))))
    (block $substeps
      (loop $substep
        (br_if $substeps (i32.ge_s (local.get $s) (i32.load offset=16 (local.get $w))))
        (local.set $b (i32.const 0))
        (block $bodies
          (loop $body
            (br_if $bodies (i32.ge_s (local.get $b) (i32.load offset=20 (local.get $w))))
            (local.set $a (call $at (local.get $w) (local.get $b)))
            (block $moved
              (if (i32.gt_s (i32.load offset=64 (local.get $a)) (i32.const 0))
                (then
                  (local.set $l (call $rung (local.get $w) (i32.sub (i32.load offset=64 (local.get $a)) (i32.const 1))))
                  (local.set $vy (f64.load offset=40 (local.get $a)))
                  (f64.store (local.get $a) (f64.add (f64.load (local.get $a)) (f64.mul (f64.load offset=32 (local.get $a)) (local.get $h))))
                  (f64.store offset=8 (local.get $a) (f64.add (f64.load offset=8 (local.get $a)) (f64.mul (local.get $vy) (local.get $h))))
                  (if (i32.or
                        (i32.and (f64.gt (local.get $vy) (f64.const 0)) (f64.ge (call $bottom (local.get $a)) (f64.load offset=24 (local.get $l))))
                        (i32.and (f64.lt (local.get $vy) (f64.const 0)) (f64.le (call $bottom (local.get $a)) (f64.load offset=8 (local.get $l)))))
                    (then
                      (i32.store offset=64 (local.get $a) (i32.const 0))
                      (f64.store offset=40 (local.get $a) (f64.const 0))${floats ? FLOATS : ''}))
                  (if (f64.lt (call $bottom (local.get $a)) (f64.const 0))
                    (then (f64.store offset=8 (local.get $a) (f64.load offset=24 (local.get $a)))))
                  (br $moved)))
              (if (i32.load offset=56 (local.get $a))
                (then
                  (i32.store offset=56 (local.get $a) (i32.const 0))
                  (i32.store offset=60 (local.get $a) (i32.const 0)))
                (else
                  (if (i32.eqz (i32.load offset=80 (local.get $a)))
                    (then
                      (local.set $vx (f64.load offset=32 (local.get $a)))
                      (local.set $vy (f64.sub (f64.load offset=40 (local.get $a)) (f64.mul (f64.load (local.get $w)) (local.get $h))))
                      (if (i32.and (call $supported (local.get $a)) (f64.lt (local.get $vy) (f64.const 0)))
                        (then
                          (local.set $dv (f64.mul ${MU[mu]} (f64.neg (local.get $vy))))
                          (local.set $vy (f64.const 0))
                          (local.set $vx (if (result f64) (f64.le (f64.abs (local.get $vx)) (local.get $dv))
                            (then (f64.const 0))
                            (else (if (result f64) (f64.gt (local.get $vx) (f64.const 0))
                              (then (f64.sub (local.get $vx) (local.get $dv)))
                              (else (f64.add (local.get $vx) (local.get $dv)))))))))
                      (f64.store offset=32 (local.get $a) (local.get $vx))
                      (f64.store offset=40 (local.get $a) (local.get $vy))))))
              (local.set $bottom (call $bottom (local.get $a)))
              (local.set $top (f64.add (f64.load offset=8 (local.get $a)) (f64.load offset=24 (local.get $a))))
              (local.set $vy (f64.load offset=40 (local.get $a)))
              (f64.store (local.get $a) (f64.add (f64.load (local.get $a)) (f64.mul (f64.load offset=32 (local.get $a)) (local.get $h))))
              (f64.store offset=8 (local.get $a) (f64.add (f64.load offset=8 (local.get $a)) (f64.mul (local.get $vy) (local.get $h))))
              (local.set $landed (i32.const 0))
              (local.set $i (i32.const 0))
              (block $shapes
                (loop $each
                  (br_if $shapes (i32.ge_s (local.get $i) (i32.load offset=24 (local.get $w))))
                  (local.set $p (call $shape (local.get $w) (local.get $i)))
                  (if (call $over (local.get $a) (local.get $p))
                    (then
                      (if (i32.and
                            (i32.and (f64.lt (local.get $vy) (f64.const 0)) (f64.ge (local.get $bottom) (f64.load offset=24 (local.get $p))))
                            (i32.and (f64.lt (call $bottom (local.get $a)) (f64.load offset=24 (local.get $p)))
                              (if (result i32) (i32.eqz (local.get $landed))
                                (then (i32.const 1))
                                (else (f64.gt (f64.load offset=24 (local.get $p))
                                  (f64.load offset=24 (call $shape (local.get $w) (i32.sub (local.get $landed) (i32.const 1)))))))))
                        (then (local.set $landed (i32.add (local.get $i) (i32.const 1)))))${fromBelow ? BLOCKS_FROM_BELOW : ''}))
                  (local.set $i (i32.add (local.get $i) (i32.const 1)))
                  (br $each)))
              (if (i32.gt_s (local.get $landed) (i32.const 0))
                (then
                  (f64.store offset=8 (local.get $a) (f64.add
                    (f64.load offset=24 (call $shape (local.get $w) (i32.sub (local.get $landed) (i32.const 1))))
                    (f64.load offset=24 (local.get $a))))
                  (f64.store offset=40 (local.get $a) (f64.const 0))
                  (i32.store offset=60 (local.get $a) (local.get $landed))))
              (if (i32.gt_s (i32.load offset=60 (local.get $a)) (i32.const 0))
                (then
                  (if (i32.eqz (call $over (local.get $a) (call $shape (local.get $w) (i32.sub (i32.load offset=60 (local.get $a)) (i32.const 1)))))
                    (then (i32.store offset=60 (local.get $a) (i32.const 0))))))
              (if (f64.lt (call $bottom (local.get $a)) (f64.const 0))
                (then (f64.store offset=8 (local.get $a) (f64.load offset=24 (local.get $a))))))
            (local.set $b (i32.add (local.get $b) (i32.const 1)))
            (br $body)))
        (local.set $s (i32.add (local.get $s) (i32.const 1)))
        (br $substep)))))`;

const W = 16384, DATA = 8192, WRITES = 4096;
const head = (uses) => `
(module
  (import "env" "__linear_memory" (memory 1 1))
${EXPORTS.filter((e) => uses.includes(e.name)).map((e) => `  (import "lib:${INTERFACE}" "${e.name}" (func $${local(e.name)} ${sig(e)}))`).join('\n')}
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES}))`;
const tail = `
  (data (i32.const ${DATA}) "\\00"))`;
const f = (x) => `(f64.const ${x})`;
const at = (n) => `(i32.const ${n})`;
const world = (substeps) => `(call $world ${at(W)} ${f(G)} ${at(substeps)} ${f(0.8)})`;
const body = ({ x = 0, y, vx = 0, vy = 0, friction }) => `(drop (call $body ${at(W)} ${f(x)} ${f(y)} ${f(0.25)} ${f(0.25)} ${f(vx)} ${f(vy)} ${f(friction)}))`;
const tick = (rate) => `(call $step ${at(W)} (f64.div ${f(1)} ${f(rate)}))`;
const item = (program, rate, writes) => ({ kind: 'logic@1', params: { program, step_rate: rate, writes } });
const listed = (steps, row, skip = () => false) => Object.fromEntries(Array.from({ length: steps }, (_, k) => [k, row(k)]).filter(([k]) => !skip(k)));

const kit = (name, start, write, expect, answer) => {
  const program = object(name, `${head(['world', 'body', 'step', 'x', 'y'])}
  (func (export "init") (param $seed i64)
    ${world(4)}
    (drop (call $body ${at(W)} ${f(0)} ${f(start.y)} ${f(0.5)} ${f(0.5)} ${f(start.vx)} ${f(0)} ${f(start.friction)})))
  (func (export "step") (param $k i64)
    ${tick(120)}
    (f64.store ${at(WRITES)} ${write.read}))${tail}`, 'program');
  return fixture(name, { item: item(program, 120, { [write.name]: { type: 'f64' } }), track: [], steps: expect.steps, expect: { arrays: { [expect.steps - 1]: { [write.name]: [expect.value] } }, tolerance: { rel: expect.rel } }, answer });
};
const slideMu = Math.sqrt(0.2 * 0.8);
const slideFixture = kit('slide', { y: 0.5, vx: 5, friction: 0.2 }, { name: 'distance', read: `(call $x ${at(W)} ${at(0)})` }, { steps: 240, value: (5 * 5) / (2 * slideMu * G), rel: 0.03 },
  'The physics behavior kit\'s slide, as physics2d.lib@1 holds it: v² ÷ 2μg with v = 5 m/s, g = 9.81 m/s² and μ = √(0.2 × 0.8) = 0.4, the geometric mean, is 3.186 m within 3%, the distance at step 239 of 120 Hz in 4 substeps.');
const fallFixture = kit('fall', { y: 10, vx: 0, friction: 0.5 }, { name: 'drop', read: `(f64.sub ${f(10)} (call $y ${at(W)} ${at(0)}))` }, { steps: 120, value: 0.5 * G, rel: 0.01 },
  'The physics behavior kit\'s free fall, as physics2d.lib@1 holds it: ½gt² with g = 9.81 m/s² and t = 1 s is 4.905 m within 1%, the drop at step 119 of 120 Hz from 10 m up.');

const LEDGE = { x0: -1, y0: 1.8, x1: 1, y1: 2 };
const oneWay = object('one_way', `${head(['world', 'body', 'step', 'y', 'one_way'])}
  (func (export "init") (param $seed i64)
    ${world(1)}
    (drop (call $one_way ${at(W)} ${f(LEDGE.x0)} ${f(LEDGE.y0)} ${f(LEDGE.x1)} ${f(LEDGE.y1)}))
    ${body({ y: 0.25, vy: 7, friction: 0.5 })})
  (func (export "step") (param $k i64)
    ${tick(120)}
    (f64.store ${at(WRITES)} (f64.sub (call $y ${at(W)} ${at(0)}) ${f(0.25)})))${tail}`, 'program');
const launched = new World(G, 1, 0.8);
launched.box(launched.shapes, LEDGE.x0, LEDGE.y0, LEDGE.x1, LEDGE.y1);
launched.body(0, 0.25, 0.25, 0.25, 0, 7, 0.5);
const bottoms = Array.from({ length: 180 }, () => (launched.step(1 / 120), launched.bodies[0].y - 0.25));
const peak = bottoms.indexOf(Math.max(...bottoms)), landing = bottoms.findIndex((y, k) => k > peak && y === LEDGE.y1);
if (peak !== 85 || landing !== 125 || Math.abs(bottoms[peak] - 2.5267) > 5e-5) throw Error(`blocked: the launch peaks ${bottoms[peak]} m up at step ${peak} and lands at step ${landing}, not about 2.53 m at 85 and 125`);
const oneWayFixture = fixture('one_way', {
  item: item(oneWay, 120, { bottom: { type: 'f64' } }), track: [], steps: 180,
  expect: { arrays: listed(180, (k) => ({ bottom: [bottoms[k]] }), (k) => Math.abs(k - landing) <= 2 && k !== landing + 2), tolerance: { abs: 0.001 } },
  answer: `A 0.5 × 0.5 m box launched straight up from the floor at 7.0 m/s at 120 Hz under g = 9.81 m/s², in 1 substep: the launch moves it by 7.0 m/s × the step with no gravity, and each later step first takes g × the step off its speed and then moves it, so its lowest point after n steps is (7n − 9.81 n(n − 1) ÷ 240) ÷ 120 m. It passes up through the one-way ledge from 1.8 m to 2.0 m, peaks ${bottoms[peak].toFixed(4)} m up at step ${peak}, and at step ${landing} (${(landing + 1) / 120} s), the first step that would leave it below the ledge's top from above, it is set on the top, 2.000 m. Steps ${landing - 2} to ${landing + 1} aren't listed: the landing may come within 2 steps.`,
});

const FORM_AT = DATA, KEPT_AT = DATA + 80;
const form = { run: 6, jump: 1.5, climb: 2, ...FEEL };
const formed = FORM.map((name, i) => `(f64.store ${at(FORM_AT + 8 * i)} ${f(form[name])})`).join('\n    ');
const moved = (b, rate, sx, sy) => `(call $side_move ${at(W)} ${at(b)} ${at(FORM_AT)} ${f(rate)} ${sx} ${sy} ${at(0)})`;
const through = (step) => `(select ${f(1)} ${f(0)} (i64.le_s (local.get $k) (i64.const ${step})))`;
const REGION = { x0: -1, y0: -0.005, x1: 3, y1: 3.995 }, CLIMBS = 239, HOLDS = 59;
const ladder = object('ladder', `${head(['world', 'body', 'step', 'y', 'ladder', 'side.move'])}
  (func (export "init") (param $seed i64)
    ${world(1)}
    (drop (call $ladder ${at(W)} ${f(REGION.x0)} ${f(REGION.y0)} ${f(REGION.x1)} ${f(REGION.y1)}))
    ${body({ x: 0, y: 0.25, friction: 0 })}
    ${body({ x: 2, y: 0.25, friction: 0 })}
    ${formed})
  (func (export "step") (param $k i64) (local $climber f64) (local $holder f64)
    (local.set $climber (call $y ${at(W)} ${at(0)}))
    (local.set $holder (call $y ${at(W)} ${at(1)}))
    ${moved(0, 120, f(0), through(CLIMBS))}
    ${moved(1, 120, f(0), through(HOLDS))}
    ${tick(120)}
    (f64.store ${at(WRITES)} (f64.mul (f64.sub (call $y ${at(W)} ${at(0)}) (local.get $climber)) ${f(120)}))
    (f64.store ${at(WRITES + 8)} (f64.mul (f64.sub (call $y ${at(W)} ${at(1)}) (local.get $holder)) ${f(120)}))
    (if (i64.le_s (local.get $k) (i64.const ${HOLDS})) (then (f64.store ${at(KEPT_AT)} (call $y ${at(W)} ${at(1)}))))
    (f64.store ${at(WRITES + 16)} (f64.sub (call $y ${at(W)} ${at(1)}) (f64.load ${at(KEPT_AT)}))))${tail}`, 'program');
const climbed = new World(G, 1, 0.8);
climbed.box(climbed.ladders, REGION.x0, REGION.y0, REGION.x1, REGION.y1);
climbed.body(0, 0.25, 0.25, 0.25, 0, 0, 0);
climbed.body(2, 0.25, 0.25, 0.25, 0, 0, 0);
let kept = 0;
const rungs = Array.from({ length: 270 }, (_, k) => {
  const [climber, holder] = climbed.bodies.map((b) => b.y);
  climbed.sideMove(0, form, 120, 0, k <= CLIMBS ? 1 : 0, false);
  climbed.sideMove(1, form, 120, 0, k <= HOLDS ? 1 : 0, false);
  climbed.step(1 / 120);
  if (k <= HOLDS) kept = climbed.bodies[1].y;
  return { speed: [(climbed.bodies[0].y - climber) * 120, (climbed.bodies[1].y - holder) * 120], drift: [climbed.bodies[1].y - kept] };
});
const left = rungs.findIndex((row) => row.speed[0] < 0);
if (left !== CLIMBS + 1 || Math.abs(rungs[left].speed[0] + G / 120) > 1e-9 || rungs.some((row) => Math.abs(row.drift[0]) > 0.001)) throw Error(`blocked: the climber first falls at step ${left} at ${rungs[left]?.speed[0]} m/s, not at step ${CLIMBS + 1} at −g ÷ 120`);
const ladderFixture = fixture('ladder', {
  item: item(ladder, 120, { speed: { type: 'f64', count: 2 }, drift: { type: 'f64' } }), track: [], steps: 270,
  expect: { arrays: listed(270, (k) => rungs[k]), tolerance: { abs: 0.001, rel: 0.01 } },
  answer: 'Two 0.5 × 0.5 m boxes on the floor in a ladder region 4 m tall that starts 5 mm under the floor, at 120 Hz in 1 substep with climb 2 m/s; each speed is a box\'s change of y × 120. The first holds climb at full through step 239: gravity is off and it rises 2 m/s ÷ 120 a step, so its speed reads 2.00 m/s; on its 240th step its lowest point passes the region\'s top, 3.995 m, and it leaves with its vertical speed 0; with climb let go, the next step takes g × the step, 9.81 ÷ 120 = 0.08175 m/s, off it, and each later step as much again. The second holds climb through step 59 and then 0: on the ladder its speed is 0 × climb, so it reads 0 and holds its height, and its drift from where step 59 left it stays 0.',
});

const stick = `
  (func $stick (param $k i64) (result f64)
    (if (result f64) (i64.le_s (local.get $k) (i64.const 11)) (then ${f(1)})
      (else (if (result f64) (i64.le_s (local.get $k) (i64.const 20)) (then ${f(0)})
        (else (if (result f64) (i64.le_s (local.get $k) (i64.const 32)) (then ${f(1)}) (else ${f(-1)})))))))`;
const sideMove = object('side_move', `${head(['world', 'body', 'step', 'x', 'side.move'])}${stick}
  (func (export "init") (param $seed i64)
    ${world(1)}
    ${body({ y: 0.25, friction: 0 })}
    ${body({ y: 100.25, friction: 0 })}
    ${formed})
  (func (export "step") (param $k i64) (local $ground f64) (local $air f64)
    (local.set $ground (call $x ${at(W)} ${at(0)}))
    (local.set $air (call $x ${at(W)} ${at(1)}))
    ${moved(0, 60, '(call $stick (local.get $k))', f(0))}
    ${moved(1, 60, f(1), f(0))}
    ${tick(60)}
    (f64.store ${at(WRITES)} (f64.mul (f64.sub (call $x ${at(W)} ${at(0)}) (local.get $ground)) ${f(60)}))
    (f64.store ${at(WRITES + 8)} (f64.mul (f64.sub (call $x ${at(W)} ${at(1)}) (local.get $air)) ${f(60)})))${tail}`, 'program');
const run = new World(G, 1, 0.8);
run.body(0, 0.25, 0.25, 0.25, 0, 0, 0);
run.body(0, 100.25, 0.25, 0.25, 0, 0, 0);
const speeds = Array.from({ length: 40 }, (_, k) => {
  const [ground, air] = run.bodies.map((b) => b.x);
  run.sideMove(0, form, 60, k <= 11 ? 1 : k <= 20 ? 0 : k <= 32 ? 1 : -1, 0, false);
  run.sideMove(1, form, 60, 1, 0, false);
  run.step(1 / 60);
  return { speed: [(run.bodies[0].x - ground) * 60, (run.bodies[1].x - air) * 60] };
});
const reads = [[3, 0, 8 / 3], [8, 0, 6], [17, 0, 0], [35, 0, 0], [8, 1, 3]];
const off = reads.find(([k, b, want]) => Math.abs(speeds[k].speed[b] - want) > 1e-9);
if (off) throw Error(`blocked: side.move reads ${speeds[off[0]].speed[off[1]]} m/s for body ${off[1]} at step ${off[0]}, not ${off[2]}`);
const sideMoveFixture = fixture('side_move', {
  item: item(sideMove, 60, { speed: { type: 'f64', count: 2 } }), track: [], steps: 40,
  expect: { arrays: listed(40, (k) => speeds[k]), tolerance: { abs: 1e-9 } },
  answer: 'side.move at 60 Hz with run 6 m/s and the default feel: 6 ÷ 0.15 = 40 m/s² to run and 6 ÷ 0.10 = 60 m/s² to stop, so 2/3 m/s a step up and 1 m/s a step down. A box on the floor with the stick right through step 11 reads 8/3 m/s at step 3 (after 4 steps) and 6 m/s at step 8 (after 9); let go from step 12 it reads 0 at step 17 (after 6); right again through step 32 it is back at 6 m/s, and flipped from step 33 it loses turn × 1 = 2 m/s a step and reads 0 at step 35 (after 3). A box in the air with the stick right gains air × 2/3 = 1/3 m/s a step and reads 3 m/s at step 8 (after 9). Each speed is the box\'s change of x × 60.',
});

const average = object('physics2d_average', library({ mu: 'average' }), 'library');
const fromBelow = object('physics2d_from_below', library({ fromBelow: true }), 'library');
const floats = object('physics2d_floats', library({ floats: true }), 'library');

const CLASSES = ['solid', 'one_way', 'ladder', 'hazard'];
const level = (rows) => {
  const bytes = Buffer.alloc(8 + 40 * rows.length);
  bytes.write('SLV1', 0, 'latin1');
  bytes.writeUInt32LE(rows.length, 4);
  rows.forEach(({ x0, y0, x1, y1, class: named }, i) => {
    [x0, y0, x1, y1].forEach((n, j) => bytes.writeDoubleLE(n, 8 + 40 * i + 8 * j));
    bytes.writeUInt32LE(CLASSES.indexOf(named), 8 + 40 * i + 32);
  });
  return bytes;
};
const refuses = (plus) => `(return (i64.extend_i32_u (i32.add (local.get $r) (i32.const ${plus}))))`;
const finite = (plus) => `(if (i32.eqz (call $finite (i32.add (local.get $r) (i32.const ${plus})))) (then ${refuses(plus)}))`;
const validator = object('side_level', `
(module
  (memory (export "memory") 64 64)
  (global (export "in_at") i32 (i32.const 0))
  (func $finite (param $at i32) (result i32)
    (i64.ne (i64.and (i64.load (local.get $at)) (i64.const 0x7ff0000000000000)) (i64.const 0x7ff0000000000000)))
  (func (export "validate") (param $n i64) (result i64)
    (local $count i32) (local $i i32) (local $r i32)
    (if (i64.lt_u (local.get $n) (i64.const 8)) (then (return (i64.const 0))))
    (if (i32.ne (i32.load (i32.const 0)) (i32.const 0x31564c53)) (then (return (i64.const 0))))
    (local.set $count (i32.load (i32.const 4)))
    (if (i64.ne (local.get $n) (i64.add (i64.const 8) (i64.mul (i64.const 40) (i64.extend_i32_u (local.get $count)))))
      (then (return (i64.const 4))))
    (block $rows
      (loop $row
        (br_if $rows (i32.ge_u (local.get $i) (local.get $count)))
        (local.set $r (i32.add (i32.const 8) (i32.mul (local.get $i) (i32.const 40))))
        ${finite(0)}
        ${finite(8)}
        ${finite(16)}
        (if (f64.le (f64.load offset=16 (local.get $r)) (f64.load (local.get $r))) (then ${refuses(16)}))
        ${finite(24)}
        (if (f64.le (f64.load offset=24 (local.get $r)) (f64.load offset=8 (local.get $r))) (then ${refuses(24)}))
        (if (i32.gt_u (i32.load offset=32 (local.get $r)) (i32.const 3)) (then ${refuses(32)}))
        (if (i32.load offset=36 (local.get $r)) (then ${refuses(36)}))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $row)))
    (i64.const -1)))`, 'module');
const FLOOR = { x0: 0, y0: -1, x1: 12, y1: 0, class: 'solid' };
const backwards = put('data/backwards.level', level([FLOOR, { x0: 6, y0: 1.8, x1: 4, y1: 2, class: 'one_way' }]));
const ROWS = 4096;

const manifest = {
  name: 'physics2d', version: '2.0.0', license: 'Apache-2.0',
  description: `The first-party library interface ${INTERFACE} (#939): physics2d.lib@1's exports and cases, and one-way box shapes, ladder regions and the side controller side.move, each with fixtures whose expected values come from the interface's own step order and planted libraries that must each fail one of them; and the data layout side.level@1 a side play form's level is in. Written by scripts/physics2d-pack.mjs; each program's text is in src/.`,
  requires: { core: '>=0.0.0', modules: { logic: '>=0.0.0', sandbox: '>=0.0.0' } },
  interfaces: {
    [INTERFACE]: (() => {
      const fixtures = [slideFixture, fallFixture, oneWayFixture, ladderFixture, sideMoveFixture];
      return { exports: EXPORTS, fixtures, planted: [average, fromBelow, floats], digest: sha256(canonical({ exports: EXPORTS, layout: null, fixtures })) };
    })(),
  },
  layouts: {
    'side.level@1': {
      validator, max_bytes: 8 + 40 * ROWS, twins: [backwards],
      doc: `A side-view level: rows of boxes in metres, +y up. Little-endian. Bytes 0 to 3 hold SLV1; count is a u32 at 4, at most ${ROWS}; then count rows of 40 bytes, rows[i] at 8 + 40 i: x0, y0, x1 and y1 as f64, class as a u32 (0 solid, 1 one_way, 2 ladder, 3 hazard) and 4 zero bytes. Valid when the bytes are exactly 8 + 40 × count long, every number is finite, x0 < x1, y0 < y1, class is at most 3 and the padding is 0.`,
    },
  },
  assets,
};
writeFileSync(join(OUT, 'pack.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`wrote ${OUT}: ${assets.length} assets; the launch peaks ${bottoms[peak]} m up at step ${peak} and lands at step ${landing}`);
