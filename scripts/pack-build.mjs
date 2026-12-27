import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
export const channel = /channel\s*=\s*"([^"]+)"/.exec(readFileSync(join(REPO, 'rust-toolchain.toml'), 'utf8'))[1];
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const canonical = (v) => Array.isArray(v) ? `[${v.map(canonical).join(',')}]`
  : v !== null && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`
  : JSON.stringify(v);
export const digestOf = (v) => sha256(canonical(v));
export const json = (v) => Buffer.from(`${JSON.stringify(v, null, 2)}\n`);
export const dataText = (b) => Array.from(b, (x) => `\\${x.toString(16).padStart(2, '0')}`).join('');
export const sig = (e) => `${e.params.length ? `(param ${e.params.join(' ')})` : ''}${e.results.length ? ` (result ${e.results.join(' ')})` : ''}`;
export const must = (ok, what) => { if (!ok) throw Error(`a fixture's answer doesn't hold: ${what}`); };

const SIZE = { i32: 4, f64: 8, vec3: 24 };
export function offsets(writes, from) {
  const at = {};
  let off = 0;
  for (const [name, w] of Object.entries(writes)) { at[name] = from + off; off = (off + SIZE[w.type] * (w.count ?? 1) + 7) & ~7; }
  return at;
}
export function gridGraph(name, cell, radius, cells, diagonal) {
  const nodes = [...cells].sort((p, q) => p[1] - q[1] || p[0] - q[0]);
  const index = new Map(nodes.map((c, i) => [`${c[0]},${c[1]}`, i]));
  const at = (x, z) => index.get(`${x},${z}`);
  const links = [];
  nodes.forEach(([x, z], a) => {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const b = at(x + dx, z + dz);
      if (b === undefined) continue;
      if (dx && dz && !(diagonal && at(x + dx, z) !== undefined && at(x, z + dz) !== undefined)) continue;
      links.push({ a, b, cost: Math.fround(Math.hypot(dx, dz) * cell) });
    }
  });
  links.sort((p, q) => p.a - q.a || p.b - q.b);
  const head = Buffer.alloc(72);
  head.write('NAVG', 0, 'latin1'); head.writeUInt32LE(1, 4); head.writeUInt32LE(0, 8);
  [radius, 1.8, 0.35, 45, cell].forEach((v, i) => head.writeFloatLE(v, 12 + 4 * i));
  head.write(name.slice(0, 32), 32, 'latin1'); head.writeUInt32LE(nodes.length, 64); head.writeUInt32LE(links.length, 68);
  const rows = Buffer.alloc(12 * nodes.length);
  nodes.forEach(([x, z], i) => { rows.writeFloatLE(0, 12 * i); rows.writeInt32LE(x, 12 * i + 4); rows.writeInt32LE(z, 12 * i + 8); });
  const body = Buffer.alloc(16 * links.length);
  links.forEach((l, i) => { body.writeUInt32LE(l.a, 16 * i); body.writeUInt32LE(l.b, 16 * i + 4); body.writeFloatLE(l.cost, 16 * i + 8); });
  return { name, cell, nodes, links, at, bytes: Buffer.concat([head, rows, body]) };
}

export function built(command, argsIn, refusal, made, options) {
  const dir = mkdtempSync(join(tmpdir(), 'pack-'));
  try {
    const run = spawnSync(command, argsIn(dir), { encoding: 'utf8', ...options });
    if (run.status !== 0) throw Error(`${refusal}: ${run.stderr}`);
    return readFileSync(join(dir, made));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
export const assembled = (assembler, name, text, flags = []) => built(assembler, (dir) => {
  writeFileSync(join(dir, `${name}.wat`), text);
  return [dir, ...flags, join(dir, `${name}.wat`)];
}, `${name} doesn't assemble`, `${name}.wasm`);
const rustc = (name, made, crate, [type, emit, strip], flags, source, cwd) => built('rustc', (dir) => [
  '--target', 'wasm32-unknown-unknown', type, '--crate-name', crate, '--edition', '2021', ...emit,
  '-C', 'opt-level=3', '-C', 'panic=abort', '-C', 'target-cpu=mvp', '-C', 'debuginfo=0', ...strip,
  '-C', 'target-feature=+bulk-memory,+sign-ext,+nontrapping-fptoint', ...flags, '-o', join(dir, made), source,
], `${name} doesn't build`, made, { cwd, env: { ...process.env, RUSTUP_TOOLCHAIN: channel } });
const cfg = (names) => names.filter(Boolean).flatMap((name) => ['--cfg', name]);

export const GEN_EXPORTS = ['params_at', 'assets_at', 'out_at'].map((symbol) => `--export=${symbol}`);
export const memoryOf = (bytes) => [`--initial-memory=${bytes}`, `--max-memory=${bytes}`];
export const cdylib = (name, crate, link, cfgs, source, cwd) => rustc(name, `${name}.wasm`, crate, ['--crate-type=cdylib', [], ['-C', 'strip=symbols']],
  [...link.flatMap((arg) => ['-C', `link-arg=${arg}`]), ...cfg(cfgs)], source, cwd);
export function provider(name, ...how) {
  const bytes = cdylib(name, ...how);
  const module = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(module).length) throw Error(`${name} imports something: a provider imports nothing`);
  const exported = WebAssembly.Module.exports(module).map((e) => e.name);
  for (const need of ['memory', 'gen', 'params_at', 'assets_at', 'out_at']) if (!exported.includes(need)) throw Error(`${name} exports no ${need}`);
  return bytes;
}
export function generated(bytes, setParams, assets) {
  const e = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  const view = new DataView(e.memory.buffer);
  setParams(view, e.params_at.value);
  let at = e.assets_at.value;
  for (const one of assets) {
    view.setUint32(at, one.length, true);
    new Uint8Array(e.memory.buffer).set(one, at + 4);
    at += 4 + one.length;
  }
  e.gen(0n);
  return { view, out: e.out_at.value };
}
export function graphColumns(graph) {
  const byId = (p, q) => Buffer.compare(Buffer.from(p.id), Buffer.from(q.id));
  const nodes = [...graph.nodes].sort(byId), edges = [...graph.edges].sort(byId);
  const row = new Map(nodes.map((n, i) => [n.id, i]));
  const bytes = Buffer.alloc(40 + 40 * nodes.length + 16 * edges.length);
  bytes.writeUInt32LE(nodes.length, 0);
  bytes.writeUInt32LE(edges.length, 4);
  [24, 48, 12].forEach((v, i) => bytes.writeDoubleLE(v, 8 + 8 * i));
  nodes.forEach((n, i) => { bytes.writeDoubleLE(n.w, 40 + 40 * i); bytes.writeDoubleLE(n.h, 48 + 40 * i); });
  edges.forEach((e, k) => {
    const at = 40 + 40 * nodes.length + 16 * k;
    bytes.writeUInt32LE(row.get(e.a), at);
    bytes.writeUInt32LE(row.get(e.b), at + 4);
    bytes.writeFloatLE(1, at + 8);
    bytes.writeUInt32LE(1, at + 12);
  });
  return { nodes, edges, bytes };
}
export function centresOf(nodes, { view, out }) {
  const n = view.getUint32(out, true);
  const at = (column, i) => view.getFloat64(out + 4 + 8 * (column * n + i), true);
  return Object.fromEntries(Array.from({ length: n }, (_, i) => [nodes[Number(view.getBigInt64(out + 4 + 8 * i, true))].id, [at(1, i), at(2, i)]]));
}

export function openPack(folder, cleared, { assembler, license } = {}) {
  const OUT = join(REPO, 'packs', folder);
  for (const sub of cleared) rmSync(join(OUT, sub), { recursive: true, force: true });
  const assets = [];
  function write(path, bytes) {
    mkdirSync(dirname(join(OUT, path)), { recursive: true });
    writeFileSync(join(OUT, path), bytes);
  }
  function put(path, bytes) {
    write(path, bytes);
    const sha = sha256(bytes);
    if (!assets.some((a) => a.path === path)) assets.push({ path, sha256: sha, size: bytes.length, ...(license ? { license } : {}) });
    return sha;
  }
  function object(name, text, form) {
    write(`src/${name}.wat`, text.trimStart());
    return put(`objects/${name}.wasm`, assembled(assembler, name, text, form === 'module' ? [] : [`--${form}`]));
  }
  const fixture = (name, f) => put(`fixtures/${name}.json`, json({ name, ...f }));
  return { OUT, assets, write, put, object, fixture };
}
export function libraryPack(folder, crate, assembler, { known, source = join(REPO, 'packs', folder, 'src', `${crate}.rs`) } = {}) {
  const pack = openPack(folder, ['objects', 'fixtures', 'data'], { assembler });
  const src = join(pack.OUT, 'src');
  mkdirSync(src, { recursive: true });
  for (const f of readdirSync(src)) if (f.endsWith('.wat')) rmSync(join(src, f));
  function library(name, ...cfgs) {
    const bytes = rustc(name, `${name}.o`, crate, ['--crate-type=lib', ['--emit=obj'], []], [...(known ? ['--check-cfg', `cfg(${known.join(',')})`] : []), ...cfg(cfgs)], source);
    const imports = WebAssembly.Module.imports(new WebAssembly.Module(bytes));
    if (JSON.stringify(imports) !== JSON.stringify([{ module: 'env', name: '__linear_memory', kind: 'memory' }])) {
      throw Error(`${name} imports ${JSON.stringify(imports)}: a library imports only the caller's memory`);
    }
    return pack.put(`objects/${name}.wasm`, bytes);
  }
  return { ...pack, library, program: (name, text) => pack.object(name, text, 'program') };
}
