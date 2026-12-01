import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(REPO, 'packs', 'network-1.0.0');
const MEMORY = 16 * 1024 * 1024;
const channel = /channel\s*=\s*"([^"]+)"/.exec(readFileSync(join(REPO, 'rust-toolchain.toml'), 'utf8'))[1];
const iterations = { iterations: { type: 'u32', unit: '', default: 300, range: [0, 3000] } };
const heavy = { fuel: 10_000_000_000 };

const PROVIDERS = [
  { name: 'circular', rows: 16384, says: 'One ring: node k of n, in stable-ID order, at the angle 360k/n degrees, on a circle wide enough that neighbours clear.' },
  { name: 'shell', rows: 16384, says: 'Rings about one centre: each list of rings is a circle, laid as circular lays it, outside the ring before.' },
  { name: 'spiral', rows: 16384, says: 'A spiral from the centre out: node k turns by the golden angle and stands at the square root of k.' },
  { name: 'force', rows: 1024, params: iterations, budget: heavy, says: 'Springs along the edges and every pair pushing apart, from places drawn from the seed, for a fixed count of steps.' },
  { name: 'stress', rows: 512, params: iterations, budget: heavy, says: 'Each pair as far apart as the edges between them, sweep by sweep from the ring, never raising the energy.' },
  { name: 'spectral', rows: 256, budget: heavy, says: 'The two lowest directions of the graph, with its axes fixed by node order whatever an eigensolver returns.' },
  { name: 'bipartite', rows: 16384, says: 'Two lines along the direction: a node stands on the first when its depth from the first node of its component is even.' },
  { name: 'spectral_reversed', layout: 'spectral', cfg: ['--cfg', 'reversed'], rows: 256, budget: heavy },
];

function built({ name, layout = name, cfg = [] }) {
  const dir = mkdtempSync(join(tmpdir(), 'network-pack-'));
  try {
    const out = join(dir, `${name}.wasm`);
    const run = spawnSync('rustc', [
      '--target', 'wasm32-unknown-unknown', '--crate-type=cdylib', '--crate-name', 'network', '--edition', '2021',
      '-C', 'opt-level=3', '-C', 'panic=abort', '-C', 'target-cpu=mvp', '-C', 'debuginfo=0', '-C', 'strip=symbols',
      '-C', 'target-feature=+bulk-memory,+sign-ext,+nontrapping-fptoint',
      ...['params_at', 'assets_at', 'out_at'].flatMap((symbol) => ['-C', `link-arg=--export=${symbol}`]),
      '-C', `link-arg=--initial-memory=${MEMORY}`, '-C', `link-arg=--max-memory=${MEMORY}`,
      '--cfg', `layout="${layout}"`, ...cfg, '-o', out, 'src/network.rs',
    ], { cwd: OUT, encoding: 'utf8', env: { ...process.env, RUSTUP_TOOLCHAIN: channel } });
    if (run.status !== 0) throw Error(`${name} doesn't build: ${run.stderr}`);
    const bytes = readFileSync(out);
    const module = new WebAssembly.Module(bytes);
    if (WebAssembly.Module.imports(module).length) throw Error(`${name} imports ${JSON.stringify(WebAssembly.Module.imports(module))}: a provider imports nothing`);
    const exported = WebAssembly.Module.exports(module).map((e) => e.name);
    for (const needed of ['memory', 'gen', 'params_at', 'assets_at', 'out_at']) if (!exported.includes(needed)) throw Error(`${name} doesn't export ${needed}`);
    return bytes;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

rmSync(join(OUT, 'objects'), { recursive: true, force: true });
mkdirSync(join(OUT, 'objects'), { recursive: true });
const assets = [];
const providers = {};
for (const p of PROVIDERS) {
  const bytes = built(p);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  writeFileSync(join(OUT, 'objects', `${p.name}.wasm`), bytes);
  assets.push({ path: `objects/${p.name}.wasm`, sha256, size: bytes.length });
  providers[p.name] = {
    program: sha256, params: p.params ?? {}, out: { rows: { columns: { node: 'i64', x: 'f64', y: 'f64' }, max_rows: p.rows } },
    ...(p.budget ? { budget: p.budget } : {}),
  };
}
const manifest = {
  name: 'network', version: '1.0.0', license: 'Apache-2.0',
  description: 'The first-party network layouts (#227; canvas primitives: Graph and layout memory: network layouts): entries of graph.layout@1, each a gen@1 provider that reads a graph\'s columns and writes its nodes\' centres. Written by scripts/network-pack.mjs from src/network.rs.',
  requires: { core: '>=0.0.0', modules: { graph: '>=0.0.0', sandbox: '>=0.0.0' } },
  providers,
  entries: { 'graph.layout@1': PROVIDERS.filter((p) => p.says).map((p) => ({ name: p.name, provider: p.name, description: p.says })) },
  assets,
};
writeFileSync(join(OUT, 'pack.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`wrote ${OUT}: ${assets.length} programs, ${manifest.entries['graph.layout@1'].length} entries of graph.layout@1`);
