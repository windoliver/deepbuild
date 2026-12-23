import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STATE, storyGraph } from './story-graph.mjs';

const assembler = process.argv[2];
if (!assembler) throw Error('usage: node scripts/story-pack.mjs <assembler>');
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(REPO, 'packs', 'story-1.0.0'), LAYOUT = join(REPO, 'crates', 'deep-canvas-sandbox', 'layouts');
for (const d of ['objects', 'fixtures', 'data']) rmSync(join(OUT, d), { recursive: true, force: true });
for (const f of readdirSync(join(OUT, 'src'))) if (f.endsWith('_own.wat') || f === 'drive.wat') rmSync(join(OUT, 'src', f));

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
  const dir = mkdtempSync(join(tmpdir(), 'story-pack-'));
  try { return f(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

const INTERFACE = 'story.lib@1', STATE_LAYOUT = 'story.state@1', GRAPH_LAYOUT = 'story.graph@1', LIBRARY = 'story.ref';
const PARAMS = { story_init: 3, talk: 2, choose: 2, advance: 1, situation: 3, set: 3, step: 2 };
const NAMES = Object.keys(PARAMS);
const EXPORTS = NAMES.map((name) => ({ name, params: Array(PARAMS[name]).fill('i32'), results: ['i32'] }));
const PLANTS = ['story_reads_at_start', 'story_cuts_line', 'story_picks_by_step', 'story_keeps_no_last'];

const channel = /channel\s*=\s*"([^"]+)"/.exec(readFileSync(join(REPO, 'rust-toolchain.toml'), 'utf8'))[1];
function library(file, cfgs) {
  const bytes = scratch((dir) => {
    const out = join(dir, `${file}.o`);
    const run = spawnSync('rustc', [
      '--target', 'wasm32-unknown-unknown', '--crate-type=lib', '--crate-name', 'story', '--edition', '2021', '--emit=obj',
      '-C', 'opt-level=3', '-C', 'panic=abort', '-C', 'target-cpu=mvp', '-C', 'debuginfo=0',
      '-C', 'target-feature=+bulk-memory,+sign-ext,+nontrapping-fptoint', '--check-cfg', `cfg(${PLANTS.join(',')})`,
      ...cfgs.flatMap((c) => ['--cfg', c]), '-o', out, join(OUT, 'src', 'story.rs'),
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
const refAsset = library('story_ref', []);
const plantAsset = Object.fromEntries(PLANTS.map((p) => [p, library(p, [p])]));

function assembled(name, form = [], from = join(OUT, 'src')) {
  const bytes = scratch((dir) => {
    const run = spawnSync(assembler, [dir, ...form, join(from, `${name}.wat`)], { encoding: 'utf8' });
    if (run.status !== 0) throw Error(`${name} doesn't assemble: ${run.stderr}`);
    return readFileSync(join(dir, `${name}.wasm`));
  });
  return put(`objects/${name}.wasm`, bytes);
}
const PAGES = 256, WRITES_AT = 65_536, PICKS_AT = 2 << 20, ASSETS_AT = (4 << 20) + 4, GRAPH_AT = ASSETS_AT + 4, STATE_AT = 8 << 20, LATER_AT = STATE_AT + 65_536;
const LAST_AT = PICKS_AT - 8;
const i32 = (x) => `(i32.const ${x | 0})`;
const SPEAKERS = 3, OBJECTIVES = 4;
const COPIED = {
  node: [STATE.node, 1], speaker: [STATE.speaker, 1], line: [STATE.line, 1], choices: [STATE.choices, 8],
  saying: [STATE.saying, SPEAKERS], said: [STATE.said, SPEAKERS], values: [STATE.values, 1], objectives: [STATE.objectives, OBJECTIVES],
  journal: [STATE.journal, OBJECTIVES], dropped: [STATE.dropped, 1], ended: [STATE.ended, 1],
};
const WRITES = Object.fromEntries([...Object.entries(COPIED).map(([k, [, count]]) => [k, { type: 'i32', count }]), ['moved', { type: 'i32' }], ['repeats', { type: 'i32' }]]);
const at = {};
let end = WRITES_AT;
for (const [k, w] of Object.entries(WRITES)) { at[k] = end; end = (end + 4 * (w.count ?? 1) + 7) & ~7; }

function drive(name, module) {
  const text = `(module
  (import "env" "__linear_memory" (memory ${PAGES} ${PAGES}))
${NAMES.map((n) => `  (import "${module}" "${n}" (func $${n} (param${' i32'.repeat(PARAMS[n])}) (result i32)))`).join('\n')}
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 ${i32(WRITES_AT)})
  (global (export "assets_at") i32 ${i32(ASSETS_AT)})
  (global $events (mut i32) (i32.const 0))
  (global $end (mut i32) (i32.const 0))
  (func $add (param $at i32) (i32.store (local.get $at) (i32.add (i32.load (local.get $at)) (i32.const 1))))
  (func $heard (param $line i32) (param $pick i32) (param $later i32)
    (if (local.get $later)
      (then (if (i32.ne (i32.load (local.get $pick)) (local.get $line)) (then (call $add ${i32(at.moved)}))))
      (else
        (i32.store (local.get $pick) (local.get $line))
        (if (i32.eq (i32.load ${i32(LAST_AT)}) (local.get $line)) (then (call $add ${i32(at.repeats)})))
        (i32.store ${i32(LAST_AT)} (local.get $line)))))
  (func $play (param $s i32) (param $k i32) (param $later i32) (local $e i32) (local $op i32) (local $a i32) (local $b i32)
    (drop (call $step (local.get $s) (local.get $k)))
    (local.set $e (i32.add (global.get $events) (i32.const 16)))
    (block $done (loop $each
      (br_if $done (i32.ge_u (local.get $e) (global.get $end)))
      (if (i32.eq (i32.load (local.get $e)) (i32.sub (local.get $k) (local.get $later))) (then
        (local.set $op (i32.load offset=4 (local.get $e)))
        (local.set $a (i32.load offset=8 (local.get $e)))
        (local.set $b (i32.load offset=12 (local.get $e)))
        (if (i32.eq (local.get $op) (i32.const 1)) (then (drop (call $talk (local.get $s) (local.get $a)))))
        (if (i32.eq (local.get $op) (i32.const 2)) (then (drop (call $choose (local.get $s) (local.get $a)))))
        (if (i32.eq (local.get $op) (i32.const 3)) (then (drop (call $advance (local.get $s)))))
        (if (i32.eq (local.get $op) (i32.const 4)) (then
          (if (i32.ge_s (call $situation (local.get $s) (local.get $a) (local.get $b)) (i32.const 0)) (then
            (call $heard
              (i32.load (i32.add (i32.add (local.get $s) ${i32(STATE.saying)}) (i32.shl (local.get $b) (i32.const 2))))
              (i32.add ${i32(PICKS_AT)} (i32.sub (local.get $e) (global.get $events)))
              (local.get $later))))))
        (if (i32.eq (local.get $op) (i32.const 5)) (then (drop (call $set (local.get $s) (local.get $a) (local.get $b)))))))
      (local.set $e (i32.add (local.get $e) (i32.const 16)))
      (br $each))))
  (func (export "init") (param $seed i64)
    (global.set $events (i32.add ${i32(GRAPH_AT + 4)} (i32.load ${i32(ASSETS_AT)})))
    (global.set $end (i32.add (global.get $events) (i32.load (i32.sub (global.get $events) (i32.const 4)))))
    (i64.store ${i32(STATE_AT + STATE.seed)} (local.get $seed))
    (i64.store ${i32(LATER_AT + STATE.seed)} (local.get $seed))
    (drop (call $story_init ${i32(STATE_AT)} ${i32(GRAPH_AT)} (i32.load (global.get $events))))
    (drop (call $story_init ${i32(LATER_AT)} ${i32(GRAPH_AT)} (i32.load (global.get $events)))))
  (func (export "step") (param $k i64)
    (call $play ${i32(STATE_AT)} (i32.wrap_i64 (local.get $k)) (i32.const 0))
    (call $play ${i32(LATER_AT)} (i32.wrap_i64 (local.get $k)) (i32.const 1))
${Object.entries(COPIED).map(([k, [from, count]]) => `    (memory.copy ${i32(at[k])} ${i32(STATE_AT + from)} ${i32(4 * count)})`).join('\n')}))
`;
  writeFileSync(join(OUT, 'src', `${name}.wat`), text);
  return assembled(name, ['--program']);
}

const OP = { talk: 1, choose: 2, advance: 3, situation: 4, set: 5 };
function eventsBytes(rate, events) {
  const b = Buffer.alloc(16 * (events.length + 1));
  b.writeInt32LE(rate, 0);
  events.forEach(([step, op, a = 0, c = 0], i) => [step, OP[op], a, c].forEach((v, j) => b.writeInt32LE(v, 16 * (i + 1) + 4 * j)));
  return b;
}
function fixture(name, { graph, rate, events, played = name, steps, arrays, names, program, links, answer }) {
  const f = {
    name,
    item: {
      kind: 'logic@1',
      params: {
        program, writes: WRITES, assets: [graph, put(`data/${played}.events`, eventsBytes(rate, events))], step_rate: rate,
        budget: { fuel: 10_000_000, memory: PAGES / 16 }, ...(links ? { links } : {}),
      },
    },
    track: [], steps, expect: { arrays, tolerance: 'exact', ...(names ? { names } : {}) }, answer,
  };
  return put(`fixtures/${name}.json`, Buffer.from(`${JSON.stringify(f, null, 2)}\n`));
}

const speaker = (name) => ({ name });
const TRUST = 0, LETTER = 3;
const talkGraph = storyGraph({
  speakers: [speaker(1), speaker(2), speaker(3)],
  values: [{ min: 0, max: 5, start: 1 }],
  starts: [0],
  nodes: [
    { speaker: 1, line: 100, length: 0.5, next: 1 },
    { speaker: 1, line: 101, length: 0.5, choices: [
      { text: 200, to: 2 },
      { text: 201, when: [[TRUST, 'ge', 1]], then: [['add', TRUST, 1], ['open', LETTER]], to: 3 },
      { text: 202, when: [[TRUST, 'ge', 2]], to: 4 },
    ] },
    { speaker: 1, line: 102, length: 0.5, next: 5 },
    { speaker: 1, line: 103, length: 0.5, next: 5 },
    { speaker: 1, line: 104, length: 0.5, next: 5 },
    { speaker: 2, line: 105, length: 0.5, choices: [
      { text: 203, to: 6 },
      { text: 204, when: [[TRUST, 'ge', 1]], to: 7 },
      { text: 205, when: [[TRUST, 'eq', 2]], then: [['done', LETTER]], to: 8 },
    ] },
    { speaker: 2, line: 106, length: 0.5, next: 9 },
    { speaker: 2, line: 107, length: 0.5, next: 10 },
    { speaker: 2, line: 108, length: 0.5, next: 11 },
    { speaker: 0, line: 109, length: 0.5, next: 10 },
    { speaker: 0, line: 110, length: 0.5, ending: 0 },
    { speaker: 0, line: 111, length: 0.5, ending: 1 },
  ],
  objectives: [
    { source: { speaker: 0 }, hint: 300 }, { source: { node: 9 }, hint: 301 },
    { source: { item: 0 }, hint: 302 }, { source: { speaker: 2 }, hint: 303, opens: [1] },
  ],
  endings: [400, 401],
});
const FOUR = 0, SHOUT = 1, MURMUR = 2, REMARK = 3, GREET = 4;
const barkGraph = storyGraph({
  speakers: [speaker(1), speaker(2)],
  starts: [0],
  nodes: [
    { speaker: 0, line: 100, length: 4 },
    { speaker: 0, line: 101, length: 1 }, { speaker: 0, line: 102, length: 1 },
    ...[0, 1, 2, 3, 4, 5].map((i) => ({ speaker: 1, line: 110 + i, length: 0.1 })),
    ...[0, 1, 2].map((i) => ({ speaker: 1, line: 120 + i, length: 1 })),
  ],
  barks: [
    { situation: SHOUT, speaker: 0, lines: [1], priority: 200, cooldown: 0, wait: 4 },
    { situation: MURMUR, speaker: 0, lines: [2], priority: 50, cooldown: 0 },
    { situation: REMARK, speaker: 1, lines: [3, 4, 5, 6, 7, 8], priority: 10, cooldown: 0 },
    { situation: GREET, speaker: 1, lines: [9, 10, 11], priority: 10, cooldown: 10 },
  ],
});
const talkSha = put('data/talk.stg', talkGraph);
const barkSha = put('data/barks.stg', barkGraph);

const program = drive('drive', `lib:${INTERFACE}`);
const none8 = (...keys) => [...keys, ...Array(8 - keys.length).fill(-1)];
const TALK = [[0, 'talk', 0], [30, 'advance'], [60, 'choose', 1], [90, 'advance'], [120, 'choose', 2], [150, 'advance']];
const talkFixture = fixture('talk', {
  graph: talkSha, rate: 60, events: TALK, steps: 151, program,
  arrays: {
    30: { node: [1], choices: none8(200, 201), values: [1], journal: [-1, -1, -1, -1] },
    60: { node: [3], choices: none8(), values: [2], objectives: [0, 0, 0, 1], journal: [LETTER, -1, -1, -1] },
    90: { node: [5], speaker: [2], choices: none8(203, 204, 205) },
    120: { node: [8], objectives: [0, 1, 0, 2], journal: [1, LETTER, -1, -1] },
    150: { node: [11], line: [111], saying: [111, -1, -1], ended: [1] },
  },
  names: { choices: 'listed choice', objectives: 'objective' },
  answer: 'With trust at 1, node 1 lists the choice with no condition and the one asking for 1 or more, not the one asking for 2; taking the second adds 1 to trust and opens objective 3 at step 60, so node 5, entered at step 90, lists all three; the third closes objective 3, which opens objective 1, and node 11 ends the story at step 150. A library that read node 5\'s conditions when the talk opened lists two there.',
});
function lineFixture(rate) {
  const at4 = 4 * rate;
  return fixture(`line_${rate}`, {
    graph: barkSha, rate, events: [[0, 'talk', FOUR], [rate, 'situation', SHOUT, 0], [rate, 'situation', MURMUR, 0]], steps: at4 + 1, program,
    arrays: {
      0: { saying: [100, -1, -1], said: [at4, -1, -1] },
      [rate]: { saying: [100, -1, -1], dropped: [0] },
      [2 * rate - 1]: { saying: [100, -1, -1], dropped: [0] },
      [2 * rate]: { saying: [100, -1, -1], dropped: [1] },
      [at4 - 1]: { saying: [100, -1, -1], dropped: [1] },
      [at4]: { saying: [101, -1, -1], said: [5 * rate, -1, -1], dropped: [1] },
    },
    names: { saying: 'speaker', said: 'speaker' },
    answer: `Speaker 0 says a 4.0 s line from step 0 at ${rate} Hz. At step ${rate} two situations come: the one with priority 200 may wait 4 s and starts at step ${at4}, when the line ends; the one with priority 50 may wait 1 s and is dropped at step ${2 * rate}, counted once. A library that cuts the playing line says the new one at step ${rate}.`,
  });
}
const lineFixtures = [lineFixture(60), lineFixture(120)];
const laterFixture = fixture('later', {
  graph: barkSha, rate: 60, events: Array.from({ length: 24 }, (_, i) => [30 * i, 'situation', REMARK, 1]), steps: 720, program,
  arrays: { 719: { moved: [0], dropped: [0] } },
  answer: 'Twenty-four situations 0.5 s apart, each with a line picked from six, played again with every one posted a step later: the pick reads the run\'s seed and the situation\'s number, so all 24 lines are the same. A pick from the step\'s number moves some of them.',
});
const cooldownFixture = fixture('cooldown', {
  graph: barkSha, rate: 60, events: Array.from({ length: 121 }, (_, i) => [60 * i, 'situation', GREET, 1]), steps: 7201, program,
  arrays: {
    0: { said: [-1, 60, -1], repeats: [0] }, 599: { said: [-1, 60, -1], repeats: [0] }, 600: { said: [-1, 660, -1], repeats: [0] },
    1199: { said: [-1, 660, -1] }, 1200: { said: [-1, 1260, -1] }, 7200: { said: [-1, 7260, -1], repeats: [0], dropped: [0] },
  },
  names: { said: 'speaker' },
  answer: 'A greeting with a 10 s cooldown asked for every second for 120 s at 60 Hz: it starts at steps 0, 600, 1200 and so on, 13 times, and no start repeats the line before it. A library that keeps no last line repeats one.',
});

const ownFixture = (lib, asset) => {
  const name = `${lib.replace('.', '_')}_own`;
  return fixture(name, {
    graph: barkSha, rate: 60, events: [[0, 'talk', FOUR], [240, 'advance']], played: 'own', steps: 241, program: drive(name, `lib:${lib}`), links: [{ name: `${lib}@1.0.0`, asset }],
    arrays: { 0: { node: [0], line: [100], saying: [100, -1, -1] }, 239: { saying: [100, -1, -1] }, 240: { node: [-1], line: [-1], saying: [-1, -1, -1], said: [240, -1, -1] } },
    answer: `${lib} by its own name: a talk opened at step 0 says its 4.0 s line until step 240, and closes when it is advanced there.`,
  });
};
const libs = Object.fromEntries([[LIBRARY, refAsset], ...Object.entries(plantAsset)].map(([lib, asset]) => [
  `${lib}@1.0.0`, { asset, exports: NAMES, fixtures: [ownFixture(lib, asset)], ...(lib === LIBRARY ? { implements: [INTERFACE] } : {}) },
]));

const soundGraph = storyGraph({
  speakers: [speaker(1), speaker(7)], starts: [0],
  nodes: [{ speaker: 0, line: 1, length: 1, choices: [{ text: 2, to: 1 }] }, { speaker: 0, line: 3, length: 1 }, { speaker: 1, line: 5, length: 1 }],
  barks: [{ situation: 0, speaker: 1, lines: [2], priority: 0, cooldown: 0 }],
  objectives: [{ source: { speaker: 0 }, hint: 4 }],
});
writeFileSync(join(LAYOUT, 'story_graph.stg'), soundGraph);
const CHOICE_TO = 180, BARK_SPEAKER = 3044, SOURCE = 3136;
const twin = (name, offset, value) => {
  const bytes = Buffer.from(soundGraph);
  bytes.writeInt32LE(value, offset);
  return put(`data/${name}.stg`, bytes);
};
const twins = [twin('no_source', SOURCE, 0), twin('unreached', CHOICE_TO, -1), twin('past_end', CHOICE_TO, 3), twin('not_theirs', BARK_SPEAKER, 0)];

const fixtures = [talkFixture, ...lineFixtures, laterFixture, cooldownFixture];
const doc = readFileSync(join(LAYOUT, 'story_graph.txt'), 'utf8').trim();
const manifest = {
  name: 'story', version: '1.0.0', license: 'Apache-2.0',
  description: 'Talk, barks and objectives for story games (#6004): story.lib@1 steps a conversation node by node with choices listed by the values at the step their node is entered, picks a bark for a situation by priority, cooldown and the run\'s seed without cutting off a line being said, and keeps objectives that name who gave them. Its graph is story.graph@1, copy keys and numbers only; its state is story.state@1. Its reference library is story.ref, and every planted library fails a fixture. Written by scripts/story-pack.mjs; the library is src/story.rs and each program\'s text is in src/.',
  requires: { core: '>=0.0.0', modules: { logic: '>=0.0.0', sandbox: '>=0.0.0' } },
  interfaces: {
    [INTERFACE]: {
      exports: EXPORTS, layout: STATE_LAYOUT, fixtures, planted: Object.values(plantAsset), plants: plantAsset,
      digest: sha256(canonical({ exports: EXPORTS, layout: STATE_LAYOUT, fixtures })),
    },
  },
  layouts: { [GRAPH_LAYOUT]: { validator: assembled('story_graph', [], LAYOUT), max_bytes: 4_142_720, twins, doc } },
  libs,
  assets,
};
writeFileSync(join(OUT, 'pack.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`wrote ${OUT}: ${assets.length} assets; ${INTERFACE} ${manifest.interfaces[INTERFACE].digest}`);
