import { cdylib, GEN_EXPORTS, json, memoryOf, openPack } from './pack-build.mjs';

const { OUT, assets, put, write } = openPack('network-1.0.0', ['objects']);
const MEMORY = 16 * 1024 * 1024;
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
  { name: 'spectral_reversed', layout: 'spectral', cfg: ['reversed'], rows: 256, budget: heavy },
];

function built({ name, layout = name, cfg = [] }) {
  const bytes = cdylib(name, 'network', [...GEN_EXPORTS, ...memoryOf(MEMORY)], [`layout="${layout}"`, ...cfg], 'src/network.rs', OUT);
  const module = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(module).length) throw Error(`${name} imports ${JSON.stringify(WebAssembly.Module.imports(module))}: a provider imports nothing`);
  const exported = WebAssembly.Module.exports(module).map((e) => e.name);
  for (const needed of ['memory', 'gen', 'params_at', 'assets_at', 'out_at']) if (!exported.includes(needed)) throw Error(`${name} doesn't export ${needed}`);
  return bytes;
}

const providers = {};
for (const p of PROVIDERS) {
  providers[p.name] = {
    program: put(`objects/${p.name}.wasm`, built(p)), params: p.params ?? {}, out: { rows: { columns: { node: 'i64', x: 'f64', y: 'f64' }, max_rows: p.rows } },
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
write('pack.json', json(manifest));
console.log(`wrote ${OUT}: ${assets.length} programs, ${manifest.entries['graph.layout@1'].length} entries of graph.layout@1`);
