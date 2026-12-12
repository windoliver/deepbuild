import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const assembler = process.argv[2];
if (!assembler) throw Error('usage: node scripts/tileslib-pack.mjs <assembler>');
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(REPO, 'packs', 'tileslib-1.0.0');
for (const d of ['objects', 'fixtures']) rmSync(join(OUT, d), { recursive: true, force: true });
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
  const dir = mkdtempSync(join(tmpdir(), 'tileslib-pack-'));
  try { return f(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

const INTERFACE = 'tiles.lib@1';
const REF = 'tiles.masks@1.0.0';
const EXPORTS = [
  { name: 'fill', params: ['i32'], results: [] },
  { name: 'retile', params: ['i32', 'i32', 'i32'], results: [] },
];
const PLANTS = ['ignores_diagonals', 'edited_cell_only', 'counter_variants'];

const channel = /channel\s*=\s*"([^"]+)"/.exec(readFileSync(join(REPO, 'rust-toolchain.toml'), 'utf8'))[1];
function library(name, plant) {
  const bytes = scratch((dir) => {
    const out = join(dir, `${name}.o`);
    const run = spawnSync('rustc', [
      '--target', 'wasm32-unknown-unknown', '--crate-type=lib', '--crate-name', 'tiles', '--edition', '2021', '--emit=obj',
      '-C', 'opt-level=3', '-C', 'panic=abort', '-C', 'target-cpu=mvp', '-C', 'debuginfo=0',
      '-C', 'target-feature=+bulk-memory,+sign-ext,+nontrapping-fptoint', '--check-cfg', `cfg(${PLANTS.join(',')})`,
      ...(plant ? ['--cfg', plant] : []), '-o', out, join(OUT, 'src', 'tiles.rs'),
    ], { encoding: 'utf8', env: { ...process.env, RUSTUP_TOOLCHAIN: channel } });
    if (run.status !== 0) throw Error(`${name} doesn't build: ${run.stderr}`);
    return readFileSync(out);
  });
  const imports = WebAssembly.Module.imports(new WebAssembly.Module(bytes));
  if (JSON.stringify(imports) !== JSON.stringify([{ module: 'env', name: '__linear_memory', kind: 'memory' }])) {
    throw Error(`${name} imports ${JSON.stringify(imports)}: a library imports only the caller's memory`);
  }
  return put(`objects/${name}.wasm`, bytes);
}
const reference = library('tiles_masks', null);
const plants = Object.fromEntries(PLANTS.map((p) => [p, library(p, p)]));

const PAGES = 8, WRITES_AT = 65_536, HEADER_AT = 131_072, LIST_AT = 196_608, DATA_AT = 200_704, ASSETS_AT = 262_144;
const FUEL = 10_000_000;
const SEED = 934;
const writesOf = (n) => ({ terrain: { type: 'i32', count: n }, tile: { type: 'i32', count: n }, flip: { type: 'i32', count: n } });
function offsets(writes) {
  const at = {};
  let off = 0;
  for (const [name, w] of Object.entries(writes)) { at[name] = WRITES_AT + off; off = (off + 4 * w.count + 7) & ~7; }
  return at;
}
const dataText = (b) => Array.from(b, (x) => `\\${x.toString(16).padStart(2, '0')}`).join('');
const i32Bytes = (xs) => { const b = Buffer.alloc(4 * xs.length); xs.forEach((x, i) => b.writeInt32LE(x, 4 * i)); return b; };

function program(name, module, g, steps) {
  const n = g.cols * g.rows;
  const at = offsets(writesOf(n));
  const edits = steps.map((s, k) => !s.length ? '' : `
    (if (i64.eq (local.get $k) (i64.const ${k})) (then
      ${s.map(([c, v], j) => `(i32.store (i32.const ${at.terrain + 4 * c}) (i32.const ${v})) (i32.store (i32.const ${LIST_AT + 4 * j}) (i32.const ${c}))`).join('\n      ')}
      (call $retile (i32.const ${HEADER_AT}) (i32.const ${LIST_AT}) (i32.const ${s.length}))))`).join('');
  const text = `
(module
  (import "env" "__linear_memory" (memory ${PAGES} ${PAGES}))
  (import "${module}" "fill" (func $fill (param i32)))
  (import "${module}" "retile" (func $retile (param i32 i32 i32)))
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "assets_at") i32 (i32.const ${ASSETS_AT}))
  (func (export "init") (param $seed i64)
    (memory.copy (i32.const ${at.terrain}) (i32.const ${DATA_AT}) (i32.const ${4 * n}))
    (i32.store (i32.const ${HEADER_AT}) (i32.const ${ASSETS_AT + 4}))
    (i32.store (i32.const ${HEADER_AT + 4}) (i32.const ${at.terrain}))
    (i32.store (i32.const ${HEADER_AT + 8}) (i32.const ${at.tile}))
    (i32.store (i32.const ${HEADER_AT + 12}) (i32.const ${at.flip}))
    (call $fill (i32.const ${HEADER_AT})))
  (func (export "step") (param $k i64)${edits})
  (data (i32.const ${DATA_AT}) "${dataText(i32Bytes(g.initial))}"))`;
  writeFileSync(join(OUT, 'src', `${name}.wat`), text.trimStart());
  const bytes = scratch((dir) => {
    writeFileSync(join(dir, `${name}.wat`), text);
    const run = spawnSync(assembler, [dir, '--program', join(dir, `${name}.wat`)], { encoding: 'utf8' });
    if (run.status !== 0) throw Error(`${name} doesn't assemble: ${run.stderr}`);
    return readFileSync(join(dir, `${name}.wasm`));
  });
  return put(`objects/${name}.wasm`, bytes);
}

const PIXEL = JSON.parse(readFileSync(join(REPO, 'packs', 'pixel-1.0.0', 'pack.json'), 'utf8')).rules;
const MASKS = { sides: PIXEL.sides, corners: [...Array(16).keys()], corners_and_sides: PIXEL.corners_and_sides };
const OFFSETS = {
  sides: [[0, -1], [1, 0], [0, 1], [-1, 0]],
  corners: [[1, -1], [1, 1], [-1, 1], [-1, -1]],
  corners_and_sides: [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]],
};
const pointyOdd = (y) => { const s = y % 2 === 1 ? 1 : 0; return [[1, 0], [s, -1], [s - 1, -1], [-1, 0], [s - 1, 1], [s, 1]]; };

function squareTiles(rules, terrains, variants) {
  const n = OFFSETS[rules].length;
  const out = [];
  for (const a of terrains) {
    for (let v = 0; v < (a === 'grass' ? variants : 1); v++) out.push({ tile: out.length, terrain: a, labels: Array(n).fill(a) });
    for (const b of terrains) {
      if (b === a) continue;
      for (const m of MASKS[rules].filter((x) => x !== 0)) out.push({ tile: out.length, terrain: a, labels: Array.from({ length: n }, (_, i) => ((m >> i) & 1 ? b : a)) });
    }
  }
  return out;
}

const masked = (rules, raw) => (PIXEL[rules] ?? []).filter((m) => (m & raw) === raw)
  .sort((p, q) => p.toString(2).replaceAll('0', '').length - q.toString(2).replaceAll('0', '').length || p - q)[0] ?? raw;
function tabled(rules, own, want) {
  const others = [...new Set(want.filter((l) => l !== own))];
  if (others.length !== 1) return want;
  const m = masked(rules, want.reduce((r, l, j) => r | (l === others[0] ? 1 << j : 0), 0));
  return want.map((_, j) => ((m >> j) & 1 ? others[0] : own));
}
function wanted(g, names, x, y) {
  const own = names[y * g.cols + x];
  const rank = (t) => g.precedence.indexOf(t);
  const want = (g.shape === 'hex' ? pointyOdd(y) : OFFSETS[g.rules]).map(([dx, dy]) => {
    const [nx, ny] = [x + dx, y + dy];
    if (nx < 0 || ny < 0 || nx >= g.cols || ny >= g.rows) return own;
    const near = names[ny * g.cols + nx];
    if (g.shape !== 'hex') return near;
    const [a, b] = [rank(near), rank(own)];
    return a >= 0 && b >= 0 && a < b ? near : own;
  });
  return g.shape === 'hex' ? want : tabled(g.rules, own, want);
}
const draw = (x, y, n) => Number(createHash('sha256').update(`${SEED}:${x},${y}`).digest().readBigUInt64LE(0) % BigInt(n));
function expand(g, terrain) {
  const names = terrain.map((v) => g.terrains[v]);
  return names.map((own, i) => {
    const [x, y] = [i % g.cols, Math.floor(i / g.cols)];
    const want = wanted(g, names, x, y).join();
    let found = g.tiles.filter((t) => t.terrain === own && t.labels.join() === want).map((t) => t.tile);
    if (!found.length && g.shape === 'hex') throw Error(`${g.name}: no tile matches (${x}, ${y}), ${own} with edges [${want}]`);
    if (!found.length) found = g.tiles.filter((t) => t.terrain === own).map((t) => t.tile);
    return found[draw(x, y, found.length)];
  });
}
const after = (g, steps, k) => {
  const t = [...g.initial];
  for (const s of steps.slice(0, k + 1)) for (const [c, v] of s) t[c] = v;
  return t;
};

function hexTiles(g, steps, variants) {
  const seen = new Map();
  for (let k = -1; k < steps.length; k++) {
    const names = (k < 0 ? g.initial : after(g, steps, k)).map((v) => g.terrains[v]);
    names.forEach((own, i) => {
      const labels = wanted(g, names, i % g.cols, Math.floor(i / g.cols));
      seen.set(`${own}|${labels.join()}`, { terrain: own, labels });
    });
  }
  const plain = { terrain: 'grass', labels: Array(6).fill('grass') };
  const listed = [...seen.values()].sort((p, q) => `${p.terrain}|${p.labels}`.localeCompare(`${q.terrain}|${q.labels}`));
  const extra = Array.from({ length: listed.some((t) => t.terrain === 'grass' && t.labels.every((l) => l === 'grass')) ? variants - 1 : variants }, () => plain);
  return [...listed, ...extra].map((t, tile) => ({ tile, ...t }));
}

function declaration(g) {
  const key = g.shape === 'hex' ? 'edges' : 'labels';
  return {
    grid: { shape: g.shape, size: [g.cols, g.rows], ...(g.shape === 'hex' ? { hex: { orient: 'pointy', offset: 'odd' } } : {}) },
    rules: g.rules, ...(g.precedence.length ? { precedence: g.precedence } : {}), seed: SEED, terrains: g.terrains,
    tiles: g.tiles.map((t) => ({ tile: t.tile, terrain: t.terrain, [key]: t.labels })),
  };
}
const item = (prog, g, links) => ({
  kind: 'logic@1', params: { program: prog, writes: writesOf(g.cols * g.rows), budget: { fuel: FUEL }, tiles: declaration(g), ...(links ? { links } : {}) },
});
const fixture = (name, f) => put(`fixtures/${name}.json`, Buffer.from(`${JSON.stringify({ name, ...f }, null, 2)}\n`));
function worked(name, g, steps, answer) {
  const prog = program(name, `lib:${INTERFACE}`, g, steps);
  const arrays = Object.fromEntries(steps.map((_, k) => [k, { tile: expand(g, after(g, steps, k)), flip: Array(g.cols * g.rows).fill(0) }]));
  return fixture(name, { item: item(prog, g), track: [], steps: steps.length, expect: { arrays }, answer });
}

const DIAGONAL_TERRAINS = ['grass', 'water'];
const five = { name: 'diagonals', shape: 'square', cols: 5, rows: 5, rules: 'corners_and_sides', terrains: DIAGONAL_TERRAINS, precedence: [], tiles: squareTiles('corners_and_sides', DIAGONAL_TERRAINS, 1), initial: Array(25).fill(0) };
const fiveSteps = [[[12, 1]]];
const fiveTiles = expand(five, after(five, fiveSteps, 0));
const corner = (i) => five.tiles.find((t) => t.terrain === 'grass' && t.labels.every((l, j) => l === (j === i ? 'water' : 'grass'))).tile;
const must = (ok, what) => { if (!ok) throw Error(`a fixture's answer doesn't hold: ${what}`); };
must([6, 8, 16, 18].map((c) => fiveTiles[c]).join() === [3, 5, 1, 7].map(corner).join(), 'each diagonal cell of the 5 × 5 grid takes the tile whose corner toward (2, 2) is water');
const diagonalsFixture = worked('diagonals', five, fiveSteps, 'A 5 × 5 grass grid under corners_and_sides, its tiles the grass and water pair under pixel@1\'s 47 masks with one plain tile each, and step 0 sets (2, 2) to water. Labels run N, NE, E, SE, S, SW, W, NW. (1, 1) sees water only to its SE, (3, 1) to its SW, (1, 3) to its NE and (3, 3) to its NW: each takes the tile whose one corner label toward (2, 2) is water (masks 8, 32, 2 and 128, each in the table). (2, 1) sees water only to its S, mask 16, which the table doesn\'t hold: it reads as the table\'s smallest mask that holds it, 56 (SE, S and SW), and (1, 2), (3, 2) and (2, 3) likewise take 14, 224 and 131; (2, 2) is water with all eight labels grass (mask 255 of water\'s pair). Every other cell is the plain grass tile. A library that reads the corners as the cell\'s own terrain gives (1, 1) the plain grass tile.');

const TERRAINS = ['water', 'sand', 'grass'];
const banded = Array.from({ length: 64 }, (_, i) => { const s = (i % 8) + Math.floor(i / 8); return s < 4 ? 0 : s < 7 ? 1 : 2; });
const at8 = (x, y) => y * 8 + x;
const track8 = [[[at8(5, 5), 0], [at8(6, 2), 1]], [[at8(1, 6), 2]], [[at8(3, 3), 0], [at8(4, 3), 0]], [[at8(5, 5), 2]], []];
const square8 = (rules) => ({ name: rules, shape: 'square', cols: 8, rows: 8, rules, terrains: TERRAINS, precedence: [], tiles: squareTiles(rules, TERRAINS, 4), initial: banded });
const squareAnswer = (rules, labels) => `An 8 × 8 grid of water, sand and grass in diagonal bands (x + y under 4 water, under 7 sand, else grass) under ${rules}, its tiles for each terrain one plain tile (grass in 4 variants) and, for each other terrain, a tile for each nonzero mask of ${rules === 'corners' ? 'the 16 corner masks' : `pixel@1's ${rules} table`}, labels ${labels}. Five steps edit (5, 5) to water and (6, 2) to sand, (1, 6) to grass, (3, 3) and (4, 3) to water, (5, 5) back to grass, then nothing. Each step's tiles are the recipe's expansion over that step's terrain: a cell takes the tiles of its terrain whose labels equal what its neighbours give it, off the grid its own terrain, and where they give one other terrain, the smallest mask of pixel@1's table for the rule that holds theirs; or every tile of its terrain when none match, and among them the one SHA-256 of "934:cx,cy" picks, its first 8 bytes little-endian modulo their count. flip is 0 throughout.`;
const sidesFixture = worked('sides', square8('sides'), track8, squareAnswer('sides', 'N, E, S, W'));
const cornersFixture = worked('corners', square8('corners'), track8, squareAnswer('corners', 'NE, SE, SW, NW'));
const bothFixture = worked('corners_and_sides', square8('corners_and_sides'), track8, squareAnswer('corners_and_sides', 'N, NE, E, SE, S, SW, W, NW'));

const hex8 = { name: 'edges_6', shape: 'hex', cols: 8, rows: 8, rules: 'edges_6', terrains: TERRAINS, precedence: TERRAINS, initial: banded };
hex8.tiles = hexTiles(hex8, track8, 4);
const hexFixture = worked('edges_6', hex8, track8, 'The 8 × 8 bands and five steps of edits of the square fixtures on a pointy hex grid, odd rows shifted, under edges_6 with precedence [water, sand, grass]. Edges run E, NE, NW, W, SW, SE; on an odd row NE is (x + 1, y − 1), on an even one (x, y − 1). An edge takes its neighbour\'s terrain only where that terrain comes before the cell\'s own, else the cell\'s own, and off the grid the cell\'s own. The tiles are each terrain and edges the grid wants at any step, sorted, and 4 variants of the plain grass tile; a cell takes the one SHA-256 of "934:cx,cy" picks among its matches.');

const own = { name: 'own', shape: 'square', cols: 3, rows: 3, rules: 'sides', terrains: ['grass'], precedence: [], tiles: [{ tile: 0, terrain: 'grass', labels: Array(4).fill('grass') }], initial: Array(9).fill(0) };
const ownProgram = program('own', 'lib:tiles.masks', own, [[]]);
const ownFixture = fixture('own', {
  item: item(ownProgram, own, [{ name: REF, asset: reference }]), track: [], steps: 1,
  expect: { arrays: { 0: { tile: Array(9).fill(0), flip: Array(9).fill(0) } } },
  answer: 'tiles.masks by its own name: a 3 × 3 grass grid under sides with one tile, tile 0 and flip 0 in every cell.',
});

const fixtures = [diagonalsFixture, sidesFixture, cornersFixture, bothFixture, hexFixture];
const planted = PLANTS.map((p) => plants[p]);
const manifest = {
  name: 'tileslib', version: '1.0.0', license: 'Apache-2.0',
  description: 'tiles.lib@1 (#934): run-time autotiling over a grid a logic item edits. The check builds the item\'s tiles, the terrain recipe\'s own fields, into asset 0: each terrain\'s tiles keyed by their labels, every tile of each terrain in order, each terrain\'s place in the precedence, for each cell the first 8 bytes of SHA-256 of "seed:cx,cy", the recipe\'s draw, and for each mask of one other terrain the smallest mask of pixel@1\'s table for the rule that holds it. fill(t) tiles every cell and retile(t, cells, n) rewrites each changed cell and its 3 × 3 block, or the cell and its six neighbours on a hex grid, from the header at t (asset 0, terrain, tile and flip addresses; the 64 KiB from t is the library\'s), each as the recipe expands it: the tiles of its terrain whose labels equal what its neighbours give it (sides, corners, corners_and_sides, or edges_6 under precedence), on a square grid where they give one other terrain read as that table\'s mask, else every tile of its terrain on a square grid, and among them the one the cell\'s draw picks; flip 0. The check tiles.agree holds a library to the recipe at every checkpoint. Its fixtures\' expected values are worked here from the recipe\'s rules over tile sets made from pixel@1\'s mask tables; its planted libraries ignore diagonals, retile only the edited cell, and draw variants from a counter. Written by scripts/tileslib-pack.mjs; the library is src/tiles.rs and each program\'s text is in src/.',
  requires: { core: '>=0.0.0', modules: { logic: '>=0.0.0', sandbox: '>=0.0.0' } },
  interfaces: {
    [INTERFACE]: {
      exports: EXPORTS, fixtures, planted, plants, digest: sha256(canonical({ exports: EXPORTS, layout: null, fixtures })),
      rules: { 'tiles.agree': {} },
    },
  },
  libs: { [REF]: { asset: reference, exports: EXPORTS.map((e) => e.name), fixtures: [ownFixture], implements: [INTERFACE] } },
  assets,
};
writeFileSync(join(OUT, 'pack.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`wrote ${OUT}: ${assets.length} assets; ${INTERFACE} digest ${manifest.interfaces[INTERFACE].digest}`);
