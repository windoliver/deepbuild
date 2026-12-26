import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { teamRules } from './team-rules.mjs';

const assembler = process.argv[2];
if (!assembler) throw Error('usage: node scripts/team-pack.mjs <assembler>');
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(REPO, 'packs', 'team-1.0.0'), LAYOUT = join(REPO, 'crates', 'deep-canvas-sandbox', 'layouts');
for (const d of ['objects', 'fixtures', 'data']) rmSync(join(OUT, d), { recursive: true, force: true });
for (const f of readdirSync(join(OUT, 'src'))) if (f.endsWith('.wat')) rmSync(join(OUT, 'src', f));

const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const canonical = (v) => Array.isArray(v) ? `[${v.map(canonical).join(',')}]`
  : v !== null && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`
  : JSON.stringify(v);
const assets = [];
function put(path, bytes) {
  mkdirSync(dirname(join(OUT, path)), { recursive: true });
  writeFileSync(join(OUT, path), bytes);
  const sha = sha256(bytes);
  if (!assets.some((a) => a.path === path)) assets.push({ path, sha256: sha, size: bytes.length });
  return sha;
}
function scratch(f) {
  const dir = mkdtempSync(join(tmpdir(), 'team-pack-'));
  try { return f(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

const INTERFACE = 'team.lib@1', STATE_LAYOUT = 'team.state@1', RULES_LAYOUT = 'team.rules@1', LIBRARY = 'team.ref';
const PARAMS = { 'team.init': 3, 'team.shape': 5, 'team.mark': 5, 'team.choose': 4, 'team.ball': 5, 'team.referee': 5 };
const NAMES = Object.keys(PARAMS);
const EXPORTS = NAMES.map((name) => ({ name, params: Array(PARAMS[name]).fill('i32'), results: ['i32'] }));
const PLANTS = ['team_keeps_attack_homes', 'team_marks_greedy', 'team_tests_distance', 'team_draws_by_step', 'team_tests_centre', 'team_offside_at_reception'];

const channel = /channel\s*=\s*"([^"]+)"/.exec(readFileSync(join(REPO, 'rust-toolchain.toml'), 'utf8'))[1];
function library(file, cfgs) {
  const bytes = scratch((dir) => {
    const out = join(dir, `${file}.o`);
    const run = spawnSync('rustc', [
      '--target', 'wasm32-unknown-unknown', '--crate-type=lib', '--crate-name', 'team', '--edition', '2021', '--emit=obj',
      '-C', 'opt-level=3', '-C', 'panic=abort', '-C', 'target-cpu=mvp', '-C', 'debuginfo=0',
      '-C', 'target-feature=+bulk-memory,+sign-ext,+nontrapping-fptoint', '--check-cfg', `cfg(${PLANTS.join(',')})`,
      ...cfgs.flatMap((c) => ['--cfg', c]), '-o', out, join(OUT, 'src', 'team.rs'),
    ], { encoding: 'utf8', env: { ...process.env, RUSTUP_TOOLCHAIN: channel } });
    if (run.status !== 0) throw Error(`${file} doesn't build: ${run.stderr}`);
    return readFileSync(out);
  });
  const imports = WebAssembly.Module.imports(new WebAssembly.Module(bytes));
  if (JSON.stringify(imports) !== JSON.stringify([{ module: 'env', name: '__linear_memory', kind: 'memory' }])) {
    throw Error(`${file} imports ${JSON.stringify(imports)}: a library imports only the caller's memory`);
  }
  return put(`objects/${file}.wasm`, bytes);
}
const refAsset = library('team_ref', []);
const plantAsset = Object.fromEntries(PLANTS.map((p) => [p, library(p, [p])]));

function assembled(name, form = [], from = join(OUT, 'src')) {
  const bytes = scratch((dir) => {
    const run = spawnSync(assembler, [dir, ...form, join(from, `${name}.wat`)], { encoding: 'utf8' });
    if (run.status !== 0) throw Error(`${name} doesn't assemble: ${run.stderr}`);
    return readFileSync(join(dir, `${name}.wasm`));
  });
  return put(`objects/${name}.wasm`, bytes);
}

const PAGES = 256, WRITES_AT = 65_536, HELD_AT = 1 << 20, ASSETS_AT = (4 << 20) + 4, RULES_AT = ASSETS_AT + 4, STATE_AT = 8 << 20, LATER_AT = STATE_AT + 65_536;
const MARKS_AT = 2 << 20, CHOICE_AT = MARKS_AT + 512;
const UNITS = 22, ASK = { shape: 1, mark: 2, choose: 4, play: 8 };
const STATE = { holder: 20, call: 36, to: 64, score: 72 };
const HEAD = 32, UNIT = 40, BALL = 48, EVENTS = 32;
const i32 = (x) => `(i32.const ${x | 0})`;
const COPIED = { holder: [STATE.holder, 1], call: [STATE.call, 1], to: [STATE.to, 1], score: [STATE.score, 2] };
const WRITES = {
  targets: { type: 'f64', count: 2 * UNITS }, total: { type: 'f64' }, presser: { type: 'i32' }, marks: { type: 'i32', count: UNITS },
  best: { type: 'i32' }, shot: { type: 'i32' }, open: { type: 'i32', count: UNITS },
  ...Object.fromEntries(Object.entries(COPIED).map(([k, [, count]]) => [k, { type: 'i32', count }])), moved: { type: 'i32' },
};
const at = {};
let end = WRITES_AT;
for (const [k, w] of Object.entries(WRITES)) { at[k] = end; end = (end + (w.type === 'f64' ? 8 : 4) * (w.count ?? 1) + 7) & ~7; }
const copy = (to, from, bytes) => `(memory.copy ${i32(to)} ${i32(from)} ${i32(bytes)})`;

function drive(name, module) {
  const text = `(module
  (import "env" "__linear_memory" (memory ${PAGES} ${PAGES}))
${NAMES.map((n) => `  (import "${module}" "${n}" (func $${n} (param${' i32'.repeat(PARAMS[n])}) (result i32)))`).join('\n')}
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 ${i32(WRITES_AT)})
  (global (export "assets_at") i32 ${i32(ASSETS_AT)})
  (global $frames (mut i32) (i32.const 0))
  (global $ball (mut i32) (i32.const 0))
  (global $size (mut i32) (i32.const 0))
  (func $frame (param $k i32) (result i32)
    (i32.add (global.get $frames) (i32.mul (local.get $k) (global.get $size))))
  (func $asks (param $f i32) (param $what i32) (result i32)
    (i32.and (i32.load (local.get $f)) (local.get $what)))
  (func $play (param $s i32) (param $f i32) (param $k i32) (result i32) (local $u i32) (local $b i32) (local $e i32) (local $holder i32)
    (local.set $u (i32.add (local.get $f) ${i32(HEAD)}))
    (local.set $b (i32.add (local.get $f) (global.get $ball)))
    (local.set $e (i32.add (local.get $b) ${i32(BALL)}))
    (local.set $holder (call $team.ball (local.get $s) (local.get $u) (local.get $b) (local.get $e) (local.get $k)))
    (drop (call $team.referee (local.get $s) (local.get $u) (local.get $b) (local.get $e) (local.get $k)))
    (local.get $holder))
  (func (export "init") (param $seed i64)
    (global.set $ball (i32.add ${i32(HEAD)} (i32.mul (i32.load offset=8 ${i32(RULES_AT)}) ${i32(2 * UNIT)})))
    (global.set $size (i32.add (global.get $ball) ${i32(BALL + EVENTS)}))
    (global.set $frames (i32.add ${i32(RULES_AT + 4)} (i32.load ${i32(ASSETS_AT)})))
    (i64.store ${i32(STATE_AT + 8)} (local.get $seed))
    (i64.store ${i32(LATER_AT + 8)} (local.get $seed))
    (drop (call $team.init ${i32(STATE_AT)} ${i32(RULES_AT)} (i32.load offset=4 (global.get $frames))))
    (drop (call $team.init ${i32(LATER_AT)} ${i32(RULES_AT)} (i32.load offset=4 (global.get $frames)))))
  (func (export "step") (param $k64 i64) (local $k i32) (local $f i32) (local $u i32) (local $b i32) (local $held i32)
    (local.set $k (i32.wrap_i64 (local.get $k64)))
    (local.set $f (call $frame (local.get $k)))
    (local.set $u (i32.add (local.get $f) ${i32(HEAD)}))
    (local.set $b (i32.add (local.get $f) (global.get $ball)))
    (if (call $asks (local.get $f) ${i32(ASK.shape)}) (then
      (drop (call $team.shape ${i32(STATE_AT)} (i32.const 1) (i32.load offset=8 (local.get $f)) (local.get $b) ${i32(at.targets)}))
      (drop (call $team.shape ${i32(STATE_AT)} (i32.const 2) (i32.load offset=12 (local.get $f)) (local.get $b) ${i32(at.targets + 8 * UNITS)}))))
    (if (call $asks (local.get $f) ${i32(ASK.mark)}) (then
      (i32.store ${i32(at.presser)} (call $team.mark ${i32(STATE_AT)} (local.get $u) (i32.load offset=16 (local.get $f)) (local.get $b) ${i32(MARKS_AT)}))
      ${copy(at.total, MARKS_AT, 8)}
      ${copy(at.marks, MARKS_AT + 16, 4 * UNITS)}))
    (if (call $asks (local.get $f) ${i32(ASK.choose)}) (then
      (i32.store ${i32(at.best)} (call $team.choose ${i32(STATE_AT)} (local.get $u) (i32.load offset=20 (local.get $f)) ${i32(CHOICE_AT)}))
      ${copy(at.shot, CHOICE_AT + 4, 4)}
      ${copy(at.open, CHOICE_AT + 16, 4 * UNITS)}))
    (if (call $asks (local.get $f) ${i32(ASK.play)}) (then
      (local.set $held (i32.add ${i32(HELD_AT)} (i32.shl (local.get $k) (i32.const 2))))
      (i32.store (local.get $held) (call $play ${i32(STATE_AT)} (local.get $f) (local.get $k)))
      (if (local.get $k) (then
        (if (i32.ne (call $play ${i32(LATER_AT)} (call $frame (i32.sub (local.get $k) (i32.const 1))) (local.get $k)) (i32.load (i32.sub (local.get $held) (i32.const 4))))
          (then (i32.store ${i32(at.moved)} (i32.add (i32.load ${i32(at.moved)}) (i32.const 1)))))))
      (i32.store ${i32(at.holder)} (i32.load (local.get $held)))
${Object.entries(COPIED).filter(([k]) => k !== 'holder').map(([k, [from, count]]) => `      ${copy(at[k], STATE_AT + from, 4 * count)}`).join('\n')}))))
`;
  writeFileSync(join(OUT, 'src', `${name}.wat`), text);
  return assembled(name, ['--program']);
}

const KIND = { pass: 1, shot: 2, touch: 3, tackle: 4, restart: 5 };
function framesBytes(rate, frames) {
  const n = frames[0].units.length, size = HEAD + UNIT * n + BALL + EVENTS;
  const b = Buffer.alloc(size * frames.length);
  frames.forEach((f, i) => {
    const from = size * i;
    const { shape, mark, choose, ball = [0, 0], play } = f;
    const asks = (shape ? ASK.shape : 0) | (mark ? ASK.mark : 0) | (choose !== undefined ? ASK.choose : 0) | (play ? ASK.play : 0);
    [asks, rate, ...(shape ?? [0, 0]), mark ?? 1, choose ?? 0].forEach((v, j) => b.writeInt32LE(v, from + 4 * j));
    f.units.forEach(([x, y, facing = 0, alive = 1], u) => {
      [x, y, facing].forEach((v, j) => b.writeDoubleLE(v, from + HEAD + UNIT * u + 8 * j));
      [u < n / 2 ? 1 : 2, alive].forEach((v, j) => b.writeInt32LE(v, from + HEAD + UNIT * u + 24 + 4 * j));
    });
    const [x, y, z = 0.11, speed = 0] = ball;
    [x, y, z, speed].forEach((v, j) => b.writeDoubleLE(v, from + HEAD + UNIT * n + 8 * j));
    (play ?? []).forEach(([kind, unit, other = -1], e) => [KIND[kind], unit, other].forEach((v, j) => b.writeInt32LE(v, from + HEAD + UNIT * n + BALL + 16 * e + 4 * j)));
  });
  return b;
}
function fixture(name, { frames, played = name, arrays, tolerance = 'exact', names, program, links, answer }) {
  const f = {
    name,
    item: {
      kind: 'logic@1',
      params: {
        program, writes: WRITES, assets: [rulesSha, put(`data/${played}.frames`, framesBytes(RATE, frames))], step_rate: RATE,
        budget: { fuel: 10_000_000, memory: PAGES / 16 }, ...(links ? { links } : {}),
      },
    },
    track: [], steps: frames.length, expect: { arrays, tolerance, ...(names ? { names } : {}) }, answer,
  };
  return put(`fixtures/${name}.json`, Buffer.from(`${JSON.stringify(f, null, 2)}\n`));
}

const RATE = 10;
const RULES = {
  pitch: [60, 40], goal: { width: 6, height: 2.4 }, radius: 0.11, periods: [2], offside: true,
  speeds: { top: 8, turn: 360, pass: 16, reaction: 0.25, control: { radius: 1, speed: 6 } },
  slots: [
    { attack: [-24, 0], defend: [-28, 0], pull: [0.1, 0.1], min: [-29, -4], max: [-20, 4] },
    { attack: [6, 8], defend: [-12, 6], pull: [0.5, 0.25], min: [-20, -12], max: [18, 18] },
    { attack: [14, -8], defend: [-6, -6], pull: [0.5, 0.25], min: [-16, -18], max: [24, 12] },
  ],
};
const PER_SIDE = RULES.slots.length;
const sound = teamRules(RULES);
writeFileSync(join(LAYOUT, 'team_rules.tmr'), sound);
const rulesSha = put('data/rules.tmr', sound);
const program = drive('drive', `lib:${INTERFACE}`);
const all = (list, count, rest) => [...list, ...Array(count - list.length).fill(rest)];

const between = (v, low, high) => Math.min(Math.max(v, low), high);
const shaped = (side, phase, ball) => RULES.slots.flatMap((slot) => [0, 1].map((a) => {
  const way = side === 1 ? 1 : -1;
  const t = between((phase ? slot.defend : slot.attack)[a] + slot.pull[a] * way * ball[a], slot.min[a], slot.max[a]);
  return way * between(t, -RULES.pitch[a] / 2, RULES.pitch[a] / 2);
}));
const targets = ([one, two], ball) => [...all(shaped(1, one, ball), UNITS, 0), ...all(shaped(2, two, ball), UNITS, 0)];
const SPREAD = [[-10, -5], [-12, 5], [-20, 0], [12, -12, 180], [15, 12, 180], [28, -2, 180]];
const shapeAsked = [{ shape: [0, 1], ball: [10, 4] }, { shape: [1, 0], ball: [10, 4] }, { shape: [0, 1], ball: [29, -19] }];
const shapeFixture = fixture('shape', {
  frames: shapeAsked.map((f) => ({ units: SPREAD, ...f })), program, tolerance: { abs: 1e-9, rel: 0 },
  arrays: Object.fromEntries(shapeAsked.map((f, k) => [k, { targets: targets(f.shape, f.ball) }])),
  names: { targets: 'coordinate' },
  answer: 'Three units a side round a ball at (10, 4): each target is the slot\'s home for the phase plus its pull of the ball, held inside its band and the pitch, and side 2\'s are side 1\'s turned half way round. A library that keeps the attack homes in both phases is wrong for side 2 at step 0.',
});

const LINE = [[0, 0], [3, 0, 90], [0, 10], [1, 0, 180], [-5, 0], [0, 13]];
const markFixture = fixture('marks', {
  frames: [{ units: LINE, mark: 1, ball: [3, 1] }, { units: LINE.map((u, i) => (i === 2 ? [0, 10, 0, 0] : u)), mark: 1, ball: [3, 1] }],
  program, tolerance: { abs: 1e-6, rel: 0 },
  arrays: { 0: { marks: all([4, 3, 5, 1, 0, 2], UNITS, -1), total: [10], presser: [1] }, 1: { marks: all([4, 3, -1, 1, 0], UNITS, -1), total: [7], presser: [1] } },
  names: { marks: 'unit' },
  answer: 'Markers at x = 0 and 3 and attackers at x = 1 and −5 on one line: the first marker takes the far attacker (5 m) so the second takes the near one (2 m), 7 m in all, and a third pair 3 m apart makes 10. Taking the nearest in turn gives 1 + 8 + 3 = 12. The unit at (3, 0) is nearest the ball and presses. With the third marker out, its attacker is left unmarked. Each pair is written from both ends.',
});

const PASSER = [[0, 0], [20, 0], [0, 10]];
const pathFixture = fixture('paths', {
  frames: [
    { units: [...PASSER, [15, 3, -90], [-25, -10], [28, 15, 180]], choose: 0 },
    { units: [...PASSER, [-0.9, 0, 180], [-25, -10], [28, 15, 180]], choose: 0 },
  ],
  program,
  arrays: { 0: { open: all([-1, 0, 1], UNITS, -1), shot: [0], best: [2] }, 1: { open: all([-1, 1, 1], UNITS, -1), shot: [1], best: [-2] } },
  names: { open: 'receiver' },
  answer: 'A pass along 20 m at 16 m/s is 0.94 s to the point 3 m in front of an opponent who gets there in 3 ÷ 8 + 0.25 = 0.63 s: closed, and the shot along the same line with it, so the pass of 10 m to the other teammate is best. With that opponent 0.9 m behind the passer instead, the ball outruns them on every line: both passes and the shot are open, and the shot is best. A test of distance alone reads both steps the other way round.',
});

const DUEL = [[-0.5, 0], [-12, 5], [0, 6], [0.5, 0, 180], [15, 12, 180], [28, -2, 180]];
const TOUCHES = 18;
const contestFixture = fixture('contests', {
  frames: [{ units: DUEL, play: [['restart', 0]] }, ...Array.from({ length: TOUCHES }, () => ({ units: DUEL, play: [['touch', 2]] }))],
  program, arrays: { [TOUCHES]: { moved: [0] } },
  answer: `Two units half a metre either side of the ball reach it together ${TOUCHES} times, and the same steps are played again one step later: each contest is drawn from the run's seed and its own number, so every one is won by the same unit. A draw from the step's number moves some.`,
});

const FAST = 10;
const lineSteps = [
  [[0, 0], [['restart', 0]]],
  [[20, 8, 0.11, FAST], [['shot', 0]]],
  [[30.1, 8, 0.11, FAST]],
  [[30.12, 8, 0.11, FAST], [], { call: [4], to: [2] }],
  [[24, 0], [['restart', 3]]],
  [[12, 19.9, 0.11, FAST], [['shot', 3]]],
  [[11, 20.1, 0.11, FAST]],
  [[10, 20.12, 0.11, FAST], [], { call: [2], to: [1] }],
  [[10, 20], [['restart', 0]]],
  [[29, 1, 1, FAST], [['shot', 0]]],
  [[30.4, 1, 1, FAST], [], { call: [1], to: [2], score: [1, 0] }],
  [[0, 0], [['restart', 3]]],
  [[29, -8, 0.11, FAST], [['touch', 3]]],
  [[30.4, -8, 0.11, FAST], [], { call: [3], to: [1], score: [1, 0] }],
  [[30, -20], [['restart', 0]]],
  [[20, -10, 0.11, FAST], [['tackle', 3, 1]], { call: [6], to: [1] }],
  [[-12, 5], [['restart', 0]]],
  [[-12, 5]], [[-12, 5]], [[-12, 5]],
  [[-12, 5], [], { call: [7], to: [0], score: [1, 0] }],
];
const lineFixture = fixture('lines', {
  frames: lineSteps.map(([ball, play = []]) => ({ units: SPREAD, ball, play: play.length ? play : [['pass', -1]] })), program,
  arrays: Object.fromEntries(lineSteps.map(([, , called], k) => [k, called ?? { call: [0] }])),
  names: { score: 'side' },
  answer: 'A ball of radius 0.11 m whose centre is 0.10 m past a line is in play, and at 0.12 m it is out: a goal kick, then a throw-in. Between the posts it is a goal for side 1; off a defender it is a corner; a tackle on a unit without the ball is a foul; and the one period of 2 s ends at step 20. A referee that tests the centre calls the goal kick at step 2.',
});

const BACK = [[2, 0], [10.4, 6], [-20, 0], [10, 0, 180], [5, 5, 180], [29, 0, 180]];
const moved = (units, to) => units.map((u, i) => to[i] ?? u);
const RUNS_ON = moved(BACK, { 1: [16, 6], 3: [20, 0, 180] }), LEVEL = moved(BACK, { 1: [-10, 6], 2: [9.6, -6] }), AFTER = moved(LEVEL, { 2: [14, -6] });
const offsideSteps = [
  [BACK, [2, 0], ['restart', 0], { holder: [0] }],
  [BACK, [4, 1, 0.11, FAST], ['pass', 0, 1], { holder: [-1], call: [0] }],
  [RUNS_ON, [15.8, 6], undefined, { holder: [1], call: [5], to: [2] }],
  [BACK, [10, 0], ['restart', 3], { holder: [3], call: [0] }],
  [LEVEL, [10, 0], ['tackle', 0, 3], { holder: [0], call: [0] }],
  [LEVEL, [6, -3, 0.11, FAST], ['pass', 0, 2], { holder: [-1], call: [0] }],
  [AFTER, [13.8, -6], undefined, { holder: [2], call: [0] }],
];
const offsideFixture = fixture('offside', {
  frames: offsideSteps.map(([units, ball, act]) => ({ units, ball, play: [act ?? ['pass', -1]] })), program,
  arrays: Object.fromEntries(offsideSteps.map(([, , , held], k) => [k, held])),
  answer: 'A receiver 0.4 m past the last defender but one when the pass is played is offside when they take it at step 2, though the defender has dropped behind them by then. A receiver 0.4 m short of that line when the pass is played is not, though they are 4 m past it when they take it. A test at the reception reads both the other way round.',
});

const ownFixture = (lib, asset) => {
  const name = `${lib.replace('.', '_')}_own`;
  return fixture(name, {
    frames: [{ units: SPREAD, play: [['restart', 0]] }, { units: SPREAD, ball: [5, 19, 0.11, FAST], play: [['shot', 0]] }, { units: SPREAD, ball: [6, 20.5, 0.11, FAST], play: [['pass', -1]] }],
    played: 'own', program: drive(name, `lib:${lib}`), links: [{ name: `${lib}@1.0.0`, asset }],
    arrays: { 0: { holder: [0], call: [0], to: [1] }, 1: { holder: [-1], call: [0] }, 2: { holder: [-1], call: [2], to: [2], score: [0, 0] } },
    answer: `${lib} by its own name: side 1 restarts at step 0, plays the ball away at step 1, and it leaves the side of the pitch at step 2, a throw-in for side 2.`,
  });
};
const libs = Object.fromEntries([[LIBRARY, refAsset], ...Object.entries(plantAsset)].map(([lib, asset]) => [
  `${lib}@1.0.0`, { asset, exports: NAMES, fixtures: [ownFixture(lib, asset)], ...(lib === LIBRARY ? { implements: [INTERFACE] } : {}) },
]));

const twin = (name, offset, write) => {
  const bytes = Buffer.from(sound);
  write(bytes, offset);
  return put(`data/${name}.tmr`, bytes);
};
const number = (v) => (b, offset) => b.writeDoubleLE(v, offset);
const twins = [
  twin('no_units', 8, (b, offset) => b.writeUInt32LE(0, offset)), twin('no_ball', 56, number(0)), twin('pulls_past', 144 + 32, number(2)), twin('band_backwards', 144 + 48, number(60)),
  put('data/cut_short.tmr', sound.subarray(0, 144 + 80 * (PER_SIDE - 1))),
];

const fixtures = [shapeFixture, markFixture, pathFixture, contestFixture, lineFixture, offsideFixture];
const doc = readFileSync(join(LAYOUT, 'team_rules.txt'), 'utf8').trim();
const manifest = {
  name: 'team', version: '1.0.0', license: 'Apache-2.0',
  description: 'Two sides round one ball (#6007): team.lib@1 gives each side its targets in attack and in defence, pairs every marker so the distances sum to the least and picks the presser, tests every pass and the shot against each opponent\'s arrival along the whole path, settles who has the ball, and calls goals, throw-ins, corners, goal kicks, offside, fouls and periods. The game\'s numbers are its team.rules@1 table; its state is team.state@1. Its reference library is team.ref, and every planted library fails a fixture. Written by scripts/team-pack.mjs; the library is src/team.rs and each program\'s text is in src/.',
  requires: { core: '>=0.0.0', modules: { logic: '>=0.0.0', sandbox: '>=0.0.0' } },
  interfaces: {
    [INTERFACE]: {
      exports: EXPORTS, layout: STATE_LAYOUT, fixtures, planted: Object.values(plantAsset), plants: plantAsset,
      digest: sha256(canonical({ exports: EXPORTS, layout: STATE_LAYOUT, fixtures })),
    },
  },
  layouts: { [RULES_LAYOUT]: { validator: assembled('team_rules', [], LAYOUT), max_bytes: 1024, twins, doc } },
  libs,
  assets,
};
writeFileSync(join(OUT, 'pack.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`wrote ${OUT}: ${assets.length} assets; ${INTERFACE} ${manifest.interfaces[INTERFACE].digest}`);
