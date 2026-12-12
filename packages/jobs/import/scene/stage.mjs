import { IDENTITY, Refused, childPath, composeListOp, composeOffsets, lastName, parentPath, propertyPath } from './specs.mjs';
import { readUsda } from './usda.mjs';
import { readUsdc } from './usdc.mjs';
import { readZip } from './usdz.mjs';

const RANK = { inherit: 0, variant: 1, reference: 2, payload: 3, specialize: 4 };
const ARCS = [['inherits', 'inherit'], ['references', 'reference'], ['payload', 'payload'], ['specializes', 'specialize']];
const MISSING = '<missing>';

export function formatOf(bytes) {
  const head = Buffer.from(bytes.subarray(0, 8)).toString('latin1');
  if (head.startsWith('PK\u0003\u0004')) return 'usdz';
  if (head === 'PXR-USDC') return 'usdc';
  if (head.startsWith('#usda')) return 'usda';
  return undefined;
}

function normalize(path) {
  const out = [];
  for (const part of path.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') { if (!out.length) return undefined; out.pop(); } else out.push(part);
  }
  return out.join('/');
}

export class Package {
  constructor(bytes, missingAsEmpty = false) {
    this.format = formatOf(bytes);
    if (!this.format) throw new Refused('scene_format', 'the file is none of USDA (#usda), USDC (PXR-USDC) or USDZ (a zip)');
    this.files = new Map();
    if (this.format === 'usdz') {
      const files = readZip(bytes);
      if (!files.length) throw new Refused('usdz_root', 'the package holds no file');
      for (const f of files) this.files.set(normalize(f.name), f.bytes);
      this.root = normalize(files[0].name);
      if (!/\.usd[ac]?$/i.test(this.root)) throw new Refused('usdz_root', `the package's first file, ${files[0].name}, is no USD layer`);
    } else {
      this.root = `root.${this.format}`;
      this.files.set(this.root, Buffer.from(bytes));
    }
    this.missingAsEmpty = missingAsEmpty;
    this.layers = new Map();
    this.stacks = new Map();
    this.read = [];
  }

  resolve(from, asset, what) {
    const absolute = asset.startsWith('/') || /^[a-z][a-z0-9+.-]*:/i.test(asset);
    const dir = from.includes('/') ? from.slice(0, from.lastIndexOf('/') + 1) : '';
    const path = absolute ? undefined : normalize(dir + asset);
    if (path !== undefined && this.files.has(path)) return path;
    if (this.missingAsEmpty) return null;
    throw new Refused('missing_layer', `the layer ${asset}, which ${from} names as ${what}, isn't in the package`);
  }

  layer(path) {
    if (path === null) return { path: MISSING, specs: new Map() };
    let l = this.layers.get(path);
    if (!l) {
      const bytes = this.files.get(path);
      const format = formatOf(bytes);
      if (format !== 'usda' && format !== 'usdc') throw new Refused('scene_format', `the package's layer ${path} is neither USDA nor USDC`);
      l = { path, specs: format === 'usda' ? readUsda(bytes) : readUsdc(bytes) };
      this.layers.set(path, l);
      this.read.push(path);
    }
    return l;
  }

  stack(path) {
    const id = path ?? MISSING;
    let s = this.stacks.get(id);
    if (s) return s;
    const layers = [];
    const walk = (p, offset, seen) => {
      const layer = this.layer(p);
      layers.push({ layer, offset });
      const root = layer.specs.get('/')?.fields ?? {};
      (root.subLayers ?? []).forEach((asset, i) => {
        const sub = this.resolve(layer.path, asset, 'a sublayer');
        if (sub !== null && seen.has(sub)) throw new Refused('scene_cycle', `the layer ${sub} is a sublayer of itself`);
        walk(sub, composeOffsets(offset, root.subLayerOffsets?.[i] ?? IDENTITY), new Set([...seen, sub]));
      });
    };
    walk(path, IDENTITY, new Set([path]));
    s = { id, root: layers[0].layer, layers };
    this.stacks.set(id, s);
    return s;
  }
}

function makeNode(ls, path, arc, depth) {
  return { ls, path, arc, depth, offset: IDENTITY, map: null, set: undefined, order: 0, children: [], parent: null, fresh: true };
}

function specsAt(n, path = n.path) {
  if (!n.ls) return [];
  const out = [];
  for (const entry of n.ls.layers) {
    const spec = entry.layer.specs.get(path);
    if (spec) out.push({ spec, entry });
  }
  return out;
}

function hasSubtreeSpecs(n) {
  return specsAt(n).length > 0 || n.children.some(hasSubtreeSpecs);
}

function copyTree(n, parent, change) {
  const c = { ...n, ...change(n), parent };
  c.children = n.children.map((k) => copyTree(k, c, change));
  return c;
}

function* strength(n) {
  yield n;
  for (const c of n.children) yield* strength(c);
}

function sortChildren(n) {
  n.children.sort((a, b) => RANK[a.arc] - RANK[b.arc] || b.depth - a.depth || a.order - b.order);
  for (const c of n.children) sortChildren(c);
}

function tagged(op, entry) {
  if (!op) return op;
  const out = {};
  for (const k of ['explicit', 'added', 'prepended', 'appended', 'deleted']) {
    if (op[k] !== undefined) out[k] = op[k].map((value) => ({ value, entry, key: JSON.stringify(value) }));
  }
  return out;
}

const keyOf = (x) => x.key;

function variantOf(n, set) {
  return `${n.path}{${set}=`;
}

function variantChild(n, set) {
  const prefix = variantOf(n, set);
  return n.children.filter((c) => c.arc === 'variant' && c.path.startsWith(prefix) && c.path.indexOf('}', prefix.length) === c.path.length - 1);
}

function protoKey(n) {
  const head = n.arc === 'variant' ? `${n.set}=${n.path.slice(n.path.lastIndexOf('=') + 1)}` : `${n.arc}|${n.ls?.id}|${n.path}`;
  return `${head}@${n.offset.offset},${n.offset.scale}[${n.children.map(protoKey).join(',')}]`;
}

function hasSpecsBelow(n) {
  if (!n.ls || n.path === null) return false;
  const prefix = `${n.path}/`;
  return n.ls.layers.some(({ layer }) => [...layer.specs.keys()].some((p) => p.startsWith(prefix)));
}

function instanceKey(tree, depth) {
  const keys = [];
  const collect = (n) => {
    if (n.depth === depth || hasSpecsBelow(n)) keys.push(protoKey(n));
    else n.children.forEach(collect);
  };
  tree.children.forEach(collect);
  return keys.join(',');
}

export class Stage {
  constructor(pkg, variants = {}, plant) {
    this.pkg = pkg;
    this.variants = variants;
    this.plant = plant;
    this.rootStack = pkg.stack(pkg.root);
    this.sub = new Map();
    this.indexes = new Map();
    this.order = 0;
    const meta = this.rootStack.root.specs.get('/')?.fields ?? {};
    this.metersPerUnit = meta.metersPerUnit ?? 0.01;
    this.upAxis = meta.upAxis === 'Z' ? 'Z' : 'Y';
    this.rate = meta.timeCodesPerSecond ?? meta.framesPerSecond ?? 24;
    this.defaultPrim = meta.defaultPrim;
  }

  arcs(n, depth) {
    const specs = specsAt(n);
    if (!specs.length) return;
    for (const [field, arc] of ARCS) {
      const items = composeListOp(specs.map(({ spec, entry }) => tagged(spec.fields[field], entry)), keyOf);
      for (const { value: ref, entry } of items) {
        let ls = n.ls;
        let target = ref;
        if (arc === 'reference' || arc === 'payload') {
          if (ref.assetPath) ls = this.pkg.stack(this.pkg.resolve(entry.layer.path, ref.assetPath, `the ${arc} of ${n.path}`));
          if (ls.id === MISSING) continue;
          target = ref.primPath || (ref.assetPath ? defaultPrimOf(ls, ref.assetPath) : undefined);
          if (!target) throw new Refused('scene_reference', `the ${arc} of ${n.path} in ${entry.layer.path} names no prim`);
        }
        if (!target || target === '/') continue;
        const sub = this.subIndex(ls, target);
        if (!sub) continue;
        const offset = composeOffsets(composeOffsets(n.offset, entry.offset), ref.layerOffset ?? IDENTITY);
        const g = copyTree(sub, n, (k) => ({ offset: composeOffsets(offset, k.offset), fresh: false }));
        Object.assign(g, { arc, map: { from: target, to: n.path, internal: ls === n.ls }, depth, order: this.order++ });
        n.children.push(g);
      }
    }
  }

  expand(n, depth) {
    if (n.fresh) {
      n.fresh = false;
      if (n.ls) this.arcs(n, depth);
    }
    for (const c of [...n.children]) this.expand(c, depth);
  }

  variantSets(n) {
    const sets = new Map();
    for (const s of composeListOp(specsAt(n).map(({ spec }) => spec.fields.variantSetNames))) sets.set(s, []);
    for (const [s, names] of sets) {
      for (const { spec } of specsAt(n, `${variantOf(n, s)}}`)) for (const v of spec.fields.variantChildren ?? []) if (!names.includes(v)) names.push(v);
    }
    return sets;
  }

  selection(root, set, names, where) {
    if (this.plant !== 'ignores-variant-param' && this.variants[set] !== undefined) {
      const name = this.variants[set];
      if (!names.includes(name)) throw new Refused('variant_unknown', `the variant set ${set} at ${where} holds no variant ${name} (it holds ${names.join(', ')})`);
      return name;
    }
    for (const n of strength(root)) {
      for (const { spec } of specsAt(n)) {
        const v = spec.fields.variantSelection?.[set];
        if (v !== undefined) return names.includes(v) ? v : undefined;
      }
    }
    return undefined;
  }

  resolveVariants(root, depth, where) {
    for (let round = 0; round < 64; round++) {
      let changed = false;
      for (const n of [...strength(root)]) {
        if (!n.ls) continue;
        for (const [set, names] of this.variantSets(n)) {
          const name = this.selection(root, set, names, where);
          const want = name === undefined ? undefined : `${variantOf(n, set)}${name}}`;
          const have = variantChild(n, set);
          if (have.length === 1 && have[0].path === want) continue;
          if (!have.length && want === undefined) continue;
          n.children = n.children.filter((c) => !have.includes(c));
          if (want !== undefined) {
            const v = makeNode(n.ls, want, 'variant', depth);
            Object.assign(v, { parent: n, set, offset: n.offset, order: this.order++ });
            n.children.push(v);
            this.expand(v, depth);
          }
          changed = true;
        }
      }
      if (!changed) break;
    }
    sortChildren(root);
  }

  mapped(tree, name) {
    const m = copyTree(tree, null, (n) => ({ path: n.path === null ? null : childPath(n.path, name), fresh: true }));
    const prune = (n) => {
      n.children = n.children.filter(prune);
      return n.virtual || hasSubtreeSpecs(n);
    };
    prune(m);
    return m;
  }

  subIndex(ls, path) {
    const key = `${ls.id}\u0000${path}`;
    if (this.sub.has(key)) return this.sub.get(key);
    this.sub.set(key, null);
    const depth = path.split('/').length - 1;
    const parent = parentPath(path);
    const p = parent === '/' ? null : this.subIndex(ls, parent);
    const root = p ? this.mapped(p, lastName(path)) : makeNode(ls, path, 'root', depth);
    this.expand(root, depth);
    this.resolveVariants(root, depth, path);
    this.sub.set(key, root);
    return root;
  }

  index(path) {
    const cached = this.indexes.get(path);
    if (cached) return cached;
    const depth = path.split('/').length - 1;
    const parent = parentPath(path);
    let root;
    if (parent === '/') root = makeNode(this.rootStack, path, 'root', depth);
    else {
      const p = this.index(parent);
      root = this.mapped(p.instance ? { ...p, ls: null, path: null, virtual: true, instance: false } : p, lastName(path));
    }
    this.expand(root, depth);
    this.resolveVariants(root, depth, path);
    root.instance = root.children.length > 0 && this.fieldOf(root, 'instanceable') === true;
    this.indexes.set(path, root);
    return root;
  }

  fieldOf(tree, name) {
    for (const n of strength(tree)) for (const { spec } of specsAt(n)) if (spec.fields[name] !== undefined) return spec.fields[name];
    return undefined;
  }

  prim(path) {
    const tree = this.index(path);
    const nodes = [...strength(tree)].filter((n) => n.ls);
    const field = (name) => this.fieldOf(tree, name);
    const specifier = nodes.flatMap((n) => specsAt(n).map(({ spec }) => spec.fields.specifier)).find((s) => s && s !== 'over');
    const children = [];
    for (const n of [...nodes].reverse()) {
      for (const { spec } of specsAt(n).reverse()) for (const c of spec.fields.primChildren ?? []) if (!children.includes(c)) children.push(c);
    }
    return {
      path, name: lastName(path), tree, nodes, field, children,
      typeName: field('typeName') ?? '', defined: specifier === 'def', active: field('active') !== false,
      instance: tree.instance, protoKey: tree.instance ? instanceKey(tree, path.split('/').length - 1) : undefined,
    };
  }

  variantsOf(prim) {
    const rows = new Map();
    for (const n of strength(prim.tree)) {
      if (!n.ls) continue;
      for (const [set, names] of this.variantSets(n)) {
        if (rows.has(set)) continue;
        const chosen = variantChild(n, set)[0];
        const used = chosen ? chosen.path.slice(variantOf(n, set).length, -1) : null;
        rows.set(set, { prim: prim.path, set, used, left: names.filter((x) => x !== used) });
      }
    }
    return [...rows.values()];
  }

  opinions(prim, name) {
    const out = [];
    for (const n of prim.nodes) for (const { spec, entry } of specsAt(n, propertyPath(n.path, name))) out.push({ spec, entry, node: n });
    return out;
  }

  attribute(prim, name) {
    const ops = this.opinions(prim, name);
    if (!ops.length) return undefined;
    const meta = (k) => ops.find((o) => o.spec.fields[k] !== undefined)?.spec.fields[k];
    for (const o of ops) {
      const f = o.spec.fields;
      const map = composeOffsets(o.node.offset, o.entry.offset);
      if (Array.isArray(f.timeSamples) && f.timeSamples.length) {
        return { meta, samples: f.timeSamples.map(([t, v]) => [map.offset + map.scale * t, v]).sort((a, b) => a[0] - b[0]) };
      }
      if (f.default !== undefined) return f.default === null ? undefined : { meta, value: f.default };
    }
    return { meta };
  }

  targets(prim, name, field = 'targetPaths') {
    const ops = this.opinions(prim, name);
    const list = composeListOp(ops.map((o) => tagged(o.spec.fields[field], o)), keyOf);
    return list.map((t) => this.toStage(t.value, t.entry.node)).filter((p) => p !== undefined);
  }

  propertyMeta(prim, name, key) {
    return this.opinions(prim, name).find((o) => o.spec.fields[key] !== undefined)?.spec.fields[key];
  }

  toStage(path, n) {
    let p = path;
    for (let k = n; k; k = k.parent) {
      if (!k.map) continue;
      const { from, to, internal } = k.map;
      const base = to.replace(/\{[^}]*\}/g, '');
      if (p === from) p = base;
      else if (p.startsWith(`${from}/`) || p.startsWith(`${from}.`)) p = base + p.slice(from.length);
      else if (!internal) return undefined;
    }
    return p.replace(/\{[^}]*\}/g, (m, i) => (p[i + m.length] === undefined || p[i + m.length] === '.' ? '' : '/'));
  }

  rootPrims() {
    const names = [];
    for (const { layer } of [...this.rootStack.layers].reverse()) for (const c of layer.specs.get('/')?.fields.primChildren ?? []) if (!names.includes(c)) names.push(c);
    return names.map((n) => `/${n}`);
  }
}

function defaultPrimOf(ls, asset) {
  const d = ls.root.specs.get('/')?.fields.defaultPrim;
  if (!d) throw new Refused('scene_reference', `the layer ${asset} has no defaultPrim, and the reference names no prim`);
  return d.startsWith('/') ? d : `/${d}`;
}
