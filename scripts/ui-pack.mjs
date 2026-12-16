import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const assembler = process.argv[2];
if (!assembler) throw Error('usage: node scripts/ui-pack.mjs <assembler>');
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const PACK = 'packs/ui-1.0.0';
const TWINS = 'tests/acceptance/1471/twins';

const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const json = (v) => Buffer.from(`${JSON.stringify(v, null, 2)}\n`);
function write(path, bytes) {
  mkdirSync(dirname(join(REPO, path)), { recursive: true });
  writeFileSync(join(REPO, path), bytes);
}

const PLACES = ['W', 'E', 'S', 'N', 'NE', 'SE', 'SW', 'NW'];
const BEARING = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };
const RADIUS = 100;
const DEAD = 12;
const CODE_AT = 8192;
const MAX = 8;

const READS_AT = 1024;
const CHOICE = READS_AT;
const POINT = CHOICE + 8 + 16 * 16;
const WRITES_AT = 40_960;
const WRITES = { picked: { type: 'i32', count: 1 }, ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`on${i}`, { type: 'f64', count: 1 }])) };
const PICKED = WRITES_AT;
const ON = PICKED + 8;
const LABEL_R = 66;
const STATE = 512;
const FUEL = 100_000;

const f64 = (x) => `(f64.const ${Number.isInteger(x) ? x.toFixed(1) : String(x)})`;
const EIGHTHS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const unit = (k) => [Math.sin(k * Math.PI / 4), -Math.cos(k * Math.PI / 4)].map((v) => Math.round(v * 1e15) / 1e15);
const table = () => EIGHTHS.map((_, k) => unit(k)).flat();
const bytesText = (xs) => {
  const b = Buffer.alloc(8 * xs.length);
  xs.forEach((x, i) => b.writeDoubleLE(x, 8 * i));
  return Array.from(b, (x) => `\\${x.toString(16).padStart(2, '0')}`).join('');
};
const optionAt = (fills) => EIGHTHS.map((e) => fills.indexOf(e));
const codeX = (fills = PLACES) => optionAt(fills).slice(0, 6).reduce((m, option, k) => m + option * 8 ** k, 0);
const codeY = (n, dead, fills = PLACES) => optionAt(fills)[6] + 8 * optionAt(fills)[7] + 64 * n + 1024 * dead;

function wat() {
  return `(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const ${READS_AT}))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (data (i32.const 0) "${bytesText(table())}")
  (func (export "init") (param $seed i64)
    (i32.store (i32.const ${STATE}) (i32.const 1))
    (i32.store (i32.const ${PICKED}) (i32.const -1)))
  (func $pick (param $dx f64) (param $dy f64) (param $mx i32) (param $my i32) (param $d f64)
    (local $k i32) (local $option i32) (local $dot f64) (local $best i32) (local $top f64)
    (local.set $best (i32.const -1))
    (local.set $top (f64.const -inf))
    (block $done
      (loop $each
        (br_if $done (i32.ge_s (local.get $k) (i32.const ${MAX})))
        (local.set $option (i32.and (i32.const 7)
          (if (result i32) (i32.lt_s (local.get $k) (i32.const 6))
            (then (i32.shr_u (local.get $mx) (i32.mul (local.get $k) (i32.const 3))))
            (else (i32.shr_u (local.get $my) (i32.mul (i32.sub (local.get $k) (i32.const 6)) (i32.const 3)))))))
        (local.set $dot (f64.add
          (f64.mul (local.get $dx) (f64.load (i32.shl (local.get $k) (i32.const 4))))
          (f64.mul (local.get $dy) (f64.load (i32.add (i32.shl (local.get $k) (i32.const 4)) (i32.const 8))))))
        (if (i32.and (i32.lt_s (local.get $option) (i32.and (i32.shr_u (local.get $my) (i32.const 6)) (i32.const 15)))
                     (f64.gt (local.get $dot) (local.get $top)))
          (then (local.set $top (local.get $dot)) (local.set $best (local.get $option))))
        (local.set $k (i32.add (local.get $k) (i32.const 1)))
        (br $each)))
    (if (i32.and (i32.ge_s (local.get $best) (i32.const 0))
                 (f64.ge (local.get $top) (f64.mul ${f64(Math.SQRT1_2)} (local.get $d))))
      (then (i32.store (i32.const ${PICKED}) (local.get $best)))))
  (func (export "step") (param $k i64)
    (local $c i32) (local $j i32) (local $v f64) (local $e i32) (local $x f64) (local $y f64) (local $dy f64)
    (local $mx i32) (local $my i32) (local $dead f64) (local $dx f64) (local $d f64) (local $phase i32) (local $i i32)
    (local.set $c (i32.load (i32.const ${CHOICE})))
    (if (i32.gt_u (local.get $c) (i32.const 16)) (then (local.set $c (i32.const 16))))
    (block $done
      (loop $each
        (br_if $done (i32.ge_u (local.get $j) (local.get $c)))
        (local.set $v (f64.load (i32.add (i32.const ${CHOICE + 16}) (i32.shl (local.get $j) (i32.const 4)))))
        (if (f64.eq (local.get $v) (f64.const -1))
          (then (i32.store (i32.const ${STATE}) (i32.const 0))))
        (if (i32.and (i32.load (i32.const ${STATE}))
                     (i32.and (f64.ge (local.get $v) (f64.const 0)) (f64.lt (local.get $v) ${f64(MAX)})))
          (then (i32.store (i32.const ${PICKED}) (i32.trunc_f64_s (local.get $v)))))
        (local.set $j (i32.add (local.get $j) (i32.const 1)))
        (br $each)))
    (local.set $c (i32.load (i32.const ${POINT})))
    (if (i32.gt_u (local.get $c) (i32.const 16)) (then (local.set $c (i32.const 16))))
    (local.set $j (i32.const 0))
    (block $done
      (loop $each
        (br_if $done (i32.ge_u (local.get $j) (local.get $c)))
        (local.set $e (i32.add (i32.const ${POINT + 8}) (i32.shl (local.get $j) (i32.const 8))))
        (if (i32.and (i32.load8_u (i32.add (local.get $e) (i32.const 11))) (i32.const 1))
          (then
            (local.set $phase (i32.load8_u (i32.add (local.get $e) (i32.const 8))))
            (local.set $x (f64.load (i32.add (local.get $e) (i32.const 16))))
            (local.set $y (f64.load (i32.add (local.get $e) (i32.const 24))))
            (local.set $mx (i32.trunc_f64_s (f64.nearest (f64.div (local.get $x) ${f64(CODE_AT)}))))
            (local.set $my (i32.trunc_f64_s (f64.nearest (f64.div (local.get $y) ${f64(CODE_AT)}))))
            (local.set $dead (f64.convert_i32_s (i32.shr_u (local.get $my) (i32.const 10))))
            (local.set $dx (f64.sub (local.get $x) (f64.mul (f64.convert_i32_s (local.get $mx)) ${f64(CODE_AT)})))
            (local.set $dy (f64.sub (local.get $y) (f64.mul (f64.convert_i32_s (local.get $my)) ${f64(CODE_AT)})))
            (local.set $d (f64.sqrt (f64.add (f64.mul (local.get $dx) (local.get $dx)) (f64.mul (local.get $dy) (local.get $dy)))))
            (if (i32.and (i32.eqz (local.get $phase)) (f64.le (local.get $d) (local.get $dead)))
              (then (i32.store (i32.const ${STATE}) (i32.const 0))))
            (if (i32.and (i32.and (i32.eq (local.get $phase) (i32.const 2)) (i32.load (i32.const ${STATE})))
                         (f64.gt (local.get $d) (local.get $dead)))
              (then (call $pick (local.get $dx) (local.get $dy) (local.get $mx) (local.get $my) (local.get $d))))))
        (local.set $j (i32.add (local.get $j) (i32.const 1)))
        (br $each)))
    (local.set $i (i32.const 0))
    (block $done
      (loop $each
        (br_if $done (i32.ge_u (local.get $i) (i32.const ${MAX})))
        (f64.store (i32.add (i32.const ${ON}) (i32.shl (local.get $i) (i32.const 3)))
          (f64.convert_i32_u (i32.eq (local.get $i) (i32.load (i32.const ${PICKED})))))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $each)))))
`;
}

function assemble(name, text) {
  const dir = mkdtempSync(join(tmpdir(), 'ui-pack-'));
  try {
    writeFileSync(join(dir, `${name}.wat`), text);
    const run = spawnSync(assembler, [dir, join(dir, `${name}.wat`)], { encoding: 'utf8' });
    if (run.status !== 0) throw Error(`${name} doesn't assemble: ${run.stderr}`);
    return readFileSync(join(dir, `${name}.wasm`));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const STEP = 705_600_000 / 60;
const pointControl = { kind: 'point', class: 'document', label: 'Wheel', role: 'application' };
const choiceControl = { kind: 'choice', class: 'document', label: 'Wheel option', role: 'radiogroup', options: PLACES };
const at = (bearing, r, n) => {
  const b = bearing * Math.PI / 180;
  return [Math.round(r * Math.sin(b)) + CODE_AT * codeX(), Math.round(-r * Math.cos(b)) + CODE_AT * codeY(n, DEAD)];
};
function fixtureOf(name, program, entries, steps, expect) {
  const track = entries.map(([step, control, value], seq) => ({ t: Math.round((step + 0.5) * STEP), seq, control, value, writer: 'you', player: 1 }));
  return {
    name,
    controls: { choice: choiceControl, point: pointControl },
    item: { kind: 'logic@1', params: { program, step_rate: 60, reads: ['choice', 'point'], writes: WRITES } },
    track,
    steps,
    expect: { arrays: expect },
  };
}
const click = (step, cell) => [[step, 'point', { phase: 'press', button: 'primary', cell }], [step, 'point', { phase: 'release', button: 'primary', cell }]];
const state = (k) => ({ picked: [k], ...Object.fromEntries(Array.from({ length: MAX }, (_, i) => [`on${i}`, [i === k ? 1 : 0]])) });
const FIXTURES = [
  ['angles', [
    ...click(0, at(40, 80, 4)), ...click(2, at(50, 80, 4)), ...click(4, at(40, 80, 8)),
    ...click(6, at(30, 80, 3)), ...click(8, at(110, 80, 5)),
  ], 10, { 0: state(-1), 1: state(3), 3: state(1), 5: state(4), 7: state(4), 9: state(1) }],
  ['dead_zone', [
    ...click(1, at(0, 24, 8)), ...click(3, at(135, 10, 8)), ...click(5, at(270, 80, 8)),
  ], 7, { 2: state(3), 4: state(3), 6: state(3) }],
  ['keys_and_flick', [
    [0, 'choice', 2], [1, 'choice', -2], [2, 'point', { phase: 'press', button: 'primary', cell: at(200, 30, 8) }],
    [3, 'point', { phase: 'release', button: 'primary', cell: at(315, 140, 8) }], [4, 'choice', -1], [5, 'choice', 0],
  ], 7, { 0: state(-1), 1: state(2), 2: state(2), 3: state(2), 4: state(7), 6: state(7) }],
];

function model(entries, steps) {
  let open = true;
  let picked = -1;
  const out = {};
  for (let k = 0; k < steps; k++) {
    const due = entries.filter(([s]) => s + 1 === k);
    for (const [, , v] of due.filter(([, c]) => c === 'choice')) {
      if (v === -1) open = false;
      if (open && v >= 0 && v < MAX) picked = Math.trunc(v);
    }
    for (const [, , v] of due.filter(([, c]) => c === 'point')) {
      const mx = Math.round(v.cell[0] / CODE_AT);
      const my = Math.round(v.cell[1] / CODE_AT);
      const dead = my >> 10;
      const dx = v.cell[0] - mx * CODE_AT;
      const dy = v.cell[1] - my * CODE_AT;
      const d = Math.hypot(dx, dy);
      if (v.phase === 'press' && d <= dead) open = false;
      if (v.phase === 'release' && open && d > dead) {
        let best = -1;
        let top = -Infinity;
        for (let e = 0; e < MAX; e++) {
          const option = (e < 6 ? mx >> (3 * e) : my >> (3 * (e - 6))) & 7;
          const dot = dx * unit(e)[0] + dy * unit(e)[1];
          if (option < ((my >> 6) & 15) && dot > top) { top = dot; best = option; }
        }
        if (best >= 0 && top >= Math.SQRT1_2 * d) picked = best;
      }
    }
    out[k] = state(picked);
  }
  return out;
}

function build() {
  const brain = assemble('radial_brain', wat());
  const brainSha = sha256(brain);
  const fixtures = FIXTURES.map(([name, entries, steps, expect]) => {
    const played = model(entries, steps);
    for (const k of Object.keys(expect)) {
      if (JSON.stringify(played[k]) !== JSON.stringify(expect[k])) throw Error(`fixture ${name}: the rule gives ${JSON.stringify(played[k])} at step ${k}, not ${JSON.stringify(expect[k])}`);
    }
    return { path: `fixtures/${name}.json`, bytes: json(fixtureOf(name, brainSha, entries, steps, expect)) };
  });
  const recipe = json(radial(null));
  const assets = [{ path: 'objects/radial_brain.wasm', bytes: brain }, ...fixtures];
  const manifest = {
    name: 'ui',
    version: '1.0.0',
    license: 'Apache-2.0',
    description: 'ui.radial@1 (#1471): a weapon or emote wheel as a pack widget over a choice and a point control, with up to 8 options on a wheel of radius 100 px and a dead zone of 12 px. Options fill W, E, S and N, then NE, SE, SW and NW. A release past the dead zone picks the option nearest the pointer\'s bearing within 45° of it, so hold and flick works; keys 1 to 8 pick, Esc closes, and a press in the dead zone closes. Written by scripts/ui-pack.mjs; the program\'s text is src/radial_brain.wat.',
    requires: { core: '>=0.0.0', modules: { marks2d: '>=0.0.0', input: '>=0.0.0', logic: '>=0.0.0' } },
    recipes: { 'ui.radial@1': 'ui.radial@1.json' },
    programs: {
      'radial_brain@1': {
        asset: brainSha, links: [], reads: { choice: 'control', point: 'control' }, writes: WRITES, emits: {},
        budget: { fuel: FUEL }, fixtures: fixtures.map((f) => sha256(f.bytes)),
      },
    },
    assets: assets.map((a) => ({ path: a.path, sha256: sha256(a.bytes), size: a.bytes.length, license: 'Apache-2.0' })),
  };
  const files = new Map([...assets.map((a) => [a.path, a.bytes]), ['ui.radial@1.json', recipe], ['pack.json', json(manifest)]]);
  files.set('src/radial_brain.wat', Buffer.from(wat()));
  return files;
}

const B = (i) => `(${i} == 0 ? 270 : ${i} == 1 ? 90 : ${i} == 2 ? 180 : ${i} == 3 ? 0 : ${i} == 4 ? 45 : ${i} == 5 ? 135 : ${i} == 6 ? 225 : 315)`;
const CW = (i) => `(${i} >= 4 ? 22.5 : (${i} == 0 ? 7 : ${i} == 1 ? 5 : ${i} == 2 ? 6 : 4) < len(options) ? 22.5 : 45)`;
const CCW = (i) => `(${i} >= 4 ? 22.5 : (${i} == 0 ? 6 : ${i} == 1 ? 4 : ${i} == 2 ? 5 : 7) < len(options) ? 22.5 : 45)`;
const GAP = 1.5;
const HUB = 26;
const EDGE = RADIUS + 8;
const HERE = { at: { pos: ['ox', 'oy', 0] } };
const ARC = { from: `${B('i')} - 90 - ${CCW('i')} + ${GAP}`, to: `${B('i')} - 90 + ${CW('i')} - ${GAP}` };
const lit = (expr, idle) => ({
  adjust: { opacity: idle },
  drivers: { lit: { target: '\\adjust/opacity', expr: `\\${expr}`, vars: { v: 'id(instance, brain, cat(on, i))' } } },
});
const LABEL = [76, 18];
const label = (role, expr, idle) => ({
  op: 'mark', kind: 'text@1', repeat: { over: 'options', as: 'o' },
  params: { text: 'o.label', name: true, size: 13, weight: 600, align: 'center', box: { w: LABEL[0], h: LABEL[1] }, paint: { fill: { role } } },
  at: { pos: [`ox + ${LABEL_R} * sin(rad(${B('i')})) - ${LABEL[0] / 2}`, `oy - ${LABEL_R} * cos(rad(${B('i')})) - ${LABEL[1] / 2}`, 0] },
  ...lit(expr, idle),
});
function radial(plant) {
  const keys = Object.fromEntries(Array.from({ length: MAX }, (_, j) => [String(j + 1), digit(j, plant)]));
  const fills = optionAt(plant === 'radial_fills_clockwise' ? EIGHTHS : PLACES);
  return {
    id: 'ui.radial',
    version: '1.0',
    title: 'Radial wheel',
    license: 'Apache-2.0',
    author: 'deepbuild',
    description: 'A weapon or emote wheel: up to 8 options around a centre, picked by direction past a 12 px dead zone, by keys 1 to 8, or by releasing a held press past the dead zone; Esc or a press in the dead zone closes it.',
    inputs: {
      options: { type: 'records', about: 'the wheel\'s options, 1 to 8 rows {label}, placed W, E, S, N, then NE, SE, SW, NW' },
      fit: { type: 'bool', default: false, about: 'true places the wheel at `centre`, moved in so the whole wheel stays on the page; leave the item\'s `at` out' },
      centre: { type: 'vec3', default: [0, 0, 0], about: 'with `fit`, where the wheel was asked for, in page units' },
    },
    let: { ox: `fit ? min(max(centre[0], ${EDGE}), fw - ${EDGE}) : 0`, oy: `fit ? min(max(centre[1], ${EDGE}), fh - ${EDGE}) : 0` },
    steps: {
      back: { op: 'mark', kind: 'circle@1', params: { center: [0, 0], r: EDGE, paint: { fill: { role: 'ink' }, opacity: 0.92 } }, ...HERE },
      cells: {
        op: 'mark', kind: 'circle@1', repeat: { over: 'options', as: 'o' },
        params: { center: [0, 0], r: RADIUS, inner_r: HUB, arc: ARC, paint: { fill: { role: 'muted' }, opacity: 0.32 } },
        ...HERE,
      },
      glow: {
        op: 'mark', kind: 'circle@1', repeat: { over: 'options', as: 'o' },
        params: { center: [0, 0], r: RADIUS + 5, inner_r: HUB, arc: ARC, paint: { fill: { role: 'ground' }, opacity: 0.94 } },
        ...HERE,
        ...lit('v', 0),
      },
      hub: { op: 'mark', kind: 'circle@1', params: { center: [0, 0], r: HUB - 8, paint: { fill: { role: 'muted' }, opacity: 0.5 } }, ...HERE },
      names: label('ground', '1 - v', 1),
      pick: label('ink', 'v', 0),
      grid: {
        op: 'mark', kind: 'marks@1',
        params: { mark: 'point', n: 0, grid: { cell: [1, 1] }, columns: {} },
        at: { pos: [`ox - ${CODE_AT} * (${codes(fills.slice(0, 6))})`, `oy - ${CODE_AT} * (${codes(fills.slice(6))} + 64 * len(options) + 1024 * ${plant === 'radial_no_dead_zone' ? 0 : DEAD})`, 0] },
      },
      point: { op: 'control', params: { ...pointControl, ...(plant === 'radial_point_drag_path' ? { drag: 'path' } : {}), on: 'id(instance, grid)' } },
      choice: {
        op: 'control',
        params: { ...choiceControl, options: { repeat: { over: 'options', as: 'o', of: 'o.label' } }, keys: { ...keys, Escape: -1 } },
      },
      brain: { op: 'logic', program: 'ui.radial_brain@1', reads: { choice: 'choice', point: 'point' }, step_rate: 60, clock: 'fixed' },
    },
    outputs: { parts: ['back', 'cells', 'glow', 'hub', 'names', 'pick'] },
  };
}
const codes = (options) => options.map((option, k) => `${8 ** k} * ${option}`).join(' + ');
function digit(j, plant) {
  if (plant !== 'radial_digits_by_place') return `len(options) > ${j} ? ${j} : -2`;
  const clockwise = EIGHTHS.map((p) => PLACES.indexOf(p));
  const nth = (k) => clockwise.map((i) => `(${i} < len(options) ? 1 : 0)`).slice(0, k + 1).join(' + ');
  const pick = clockwise.map((i, k) => `${i} < len(options) && ${nth(k)} == ${j + 1} ? ${i}`).join(' : ');
  return `${pick} : -2`;
}

const SIDE = 360;
const LABELS = ['Blade', 'Bow', 'Shield', 'Spear', 'Bomb', 'Staff', 'Axe', 'Torch'];
const document = {
  format: 1, id: 'radial', profile: 'figure', title: 'Weapon wheel',
  description: 'The ui pack\'s fixture document: ui.radial@1 with eight weapons, picked by direction, by keys 1 to 8, or by a flick.',
  size: [SIDE, SIDE], seed: 1471, budget: { class: 'figure' }, transport: { span: '2s', frame_rate: [60, 1] },
  requires: { modules: { input: '^1', logic: '^1' } }, packs: ['deepbuild/ui@1.0.0'],
  items: {
    wheel: { id: 'wheel', kind: 'ui.radial@1', name: 'Weapon wheel', order: 'a1', params: { options: LABELS.map((label) => ({ label })) }, at: { pos: [SIDE / 2, SIDE / 2, 0] } },
  },
  controls: {},
};

rmSync(join(REPO, PACK), { recursive: true, force: true });
rmSync(join(REPO, TWINS), { recursive: true, force: true });
const pack = build();
for (const [path, bytes] of pack) write(`${PACK}/${path}`, bytes);
write(`${PACK}/fixtures/radial.json`, json(document));
const RECIPE = `${PACK}/ui.radial@1.json`;
const right = String(pack.get('ui.radial@1.json')).split('\n');
const times = (block) => right.filter((_, i) => block.every((line, j) => right[i + j] === line)).length;
for (const plant of ['radial_fills_clockwise', 'radial_no_dead_zone', 'radial_digits_by_place', 'radial_point_drag_path']) {
  const wrong = String(json(radial(plant))).split('\n');
  let from = 0;
  while (right[from] === wrong[from]) from++;
  let tail = 0;
  while (right[right.length - 1 - tail] === wrong[wrong.length - 1 - tail]) tail++;
  while (from > 0 && (right.length - tail - from < 1 || times(right.slice(from, right.length - tail)) !== 1)) from--;
  const edit = { find: right.slice(from, right.length - tail), wrong: wrong.slice(from, wrong.length - tail) };
  if (times(edit.find) !== 1) throw Error(`${plant}: its lines match ${times(edit.find)} places of the recipe`);
  write(`${TWINS}/${plant}/lines.json`, json({ [RECIPE]: [edit] }));
}
