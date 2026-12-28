import { Refused, childPath, propertyPath } from './specs.mjs';

const PUNCT = new Set(['(', ')', '[', ']', '{', '}', '=', ',', ';', ':', '<', '>']);
const OPS = { prepend: 'prepended', append: 'appended', add: 'added', delete: 'deleted', reorder: 'ordered' };
const SPECIFIERS = new Set(['def', 'over', 'class']);
const VARIABILITY = new Set(['uniform', 'varying', 'config']);

function lex(text) {
  const tokens = [];
  let i = 0;
  let line = 1;
  const at = (j) => text[j];
  while (i < text.length) {
    const c = at(i);
    if (c === '\n') { line++; i++; continue; }
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === '#') { while (i < text.length && at(i) !== '\n') i++; continue; }
    const start = line;
    if (c === '"' || c === "'") {
      const triple = text.startsWith(c.repeat(3), i);
      const quote = triple ? c.repeat(3) : c;
      let j = i + quote.length;
      let s = '';
      while (j < text.length && !text.startsWith(quote, j)) {
        if (at(j) === '\\') { const n = at(j + 1); s += n === 'n' ? '\n' : n === 't' ? '\t' : n; j += 2; continue; }
        if (at(j) === '\n') line++;
        s += at(j++);
      }
      if (j >= text.length) throw new Refused('usda_syntax', `a string from line ${start} never ends`);
      tokens.push({ t: 'str', v: s, line: start });
      i = j + quote.length;
      continue;
    }
    if (c === '@') {
      const triple = text.startsWith('@@@', i);
      const quote = triple ? '@@@' : '@';
      const end = text.indexOf(quote, i + quote.length);
      if (end < 0) throw new Refused('usda_syntax', `an asset path on line ${start} never ends`);
      tokens.push({ t: 'asset', v: text.slice(i + quote.length, end), line: start });
      i = end + quote.length;
      continue;
    }
    if (c === '<') {
      const end = text.indexOf('>', i);
      if (end < 0) throw new Refused('usda_syntax', `a path on line ${start} never ends`);
      tokens.push({ t: 'path', v: text.slice(i + 1, end), line: start });
      i = end + 1;
      continue;
    }
    const num = /^[-+]?(?:\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?|inf\b|nan\b)/.exec(text.slice(i, i + 64));
    if (num && (c !== 'i' && c !== 'n' || /^(inf|nan)\b/.test(num[0]))) {
      const s = num[0];
      const v = /inf$/.test(s) ? (s.startsWith('-') ? -Infinity : Infinity) : /nan$/.test(s) ? NaN : Number(s);
      tokens.push({ t: 'num', v, line: start });
      i += s.length;
      continue;
    }
    if (PUNCT.has(c)) { tokens.push({ t: c, line: start }); i++; continue; }
    const id = /^[A-Za-z_][A-Za-z0-9_:.]*/.exec(text.slice(i, i + 512));
    if (!id) throw new Refused('usda_syntax', `line ${start} holds ${JSON.stringify(c)}, which no USDA token starts with`);
    tokens.push({ t: 'id', v: id[0], line: start });
    i += id[0].length;
  }
  tokens.push({ t: 'eof', line });
  return tokens;
}

class Parser {
  constructor(tokens) { this.tokens = tokens; this.i = 0; this.specs = new Map(); }
  peek(k = 0) { return this.tokens[this.i + k]; }
  next() { return this.tokens[this.i++]; }
  is(t, v) { const x = this.peek(); return x.t === t && (v === undefined || x.v === v); }
  eat(t, v) { if (this.is(t, v)) return this.next(); return undefined; }
  want(t, v) {
    const x = this.next();
    if (x.t !== t || (v !== undefined && x.v !== v)) throw new Refused('usda_syntax', `line ${x.line} holds ${x.v ?? x.t} where ${v ?? t} belongs`);
    return x;
  }

  value() {
    const x = this.next();
    if (x.t === 'num' || x.t === 'str') return x.v;
    if (x.t === 'asset') return { asset: x.v };
    if (x.t === 'path') return { path: x.v };
    if (x.t === 'id') return x.v === 'true' ? true : x.v === 'false' ? false : x.v === 'None' ? null : x.v;
    if (x.t === '(' || x.t === '[') {
      const close = x.t === '(' ? ')' : ']';
      const list = [];
      while (!this.eat(close)) {
        list.push(this.value());
        if (!this.eat(',') && !this.is(close)) throw new Refused('usda_syntax', `line ${this.peek().line}: a list holds no comma between its values`);
      }
      return list;
    }
    if (x.t === '{') return this.dictionary();
    throw new Refused('usda_syntax', `line ${x.line} holds ${x.v ?? x.t} where a value belongs`);
  }

  dictionary() {
    const d = {};
    while (!this.eat('}')) {
      if (this.is('num')) {
        const t = this.next().v;
        this.want(':');
        d[t] = this.value();
      } else {
        this.want('id');
        if (this.eat('[')) this.want(']');
        const key = this.next();
        this.want('=');
        d[key.v] = this.value();
      }
      this.eat(',');
      this.eat(';');
    }
    return d;
  }

  timeSamples() {
    this.want('{');
    const samples = [];
    while (!this.eat('}')) {
      const t = this.want('num').v;
      this.want(':');
      samples.push([t, this.value()]);
      this.eat(',');
    }
    return samples.sort((a, b) => a[0] - b[0]);
  }

  reference() {
    const ref = { assetPath: '', primPath: '', layerOffset: { offset: 0, scale: 1 } };
    if (this.is('asset')) ref.assetPath = this.next().v;
    if (this.is('path')) ref.primPath = this.next().v;
    if (this.eat('(')) {
      while (!this.eat(')')) {
        const k = this.want('id').v;
        this.want('=');
        const v = this.value();
        if (k === 'offset' || k === 'scale') ref.layerOffset[k] = v;
        this.eat(';');
        this.eat(',');
      }
    }
    return ref;
  }

  references() {
    if (this.eat('id', 'None')) return [];
    if (!this.eat('[')) return [this.reference()];
    const list = [];
    while (!this.eat(']')) { list.push(this.reference()); this.eat(','); }
    return list;
  }

  metadata(fields, into) {
    while (!this.eat(')')) {
      if (this.eat(';')) continue;
      if (this.is('str')) { fields.documentation = this.next().v; continue; }
      let op;
      if (this.is('id') && OPS[this.peek().v] && this.peek(1).t === 'id') op = OPS[this.next().v];
      const key = this.want('id').v;
      this.want('=');
      if (key === 'references' || key === 'payload') into[key === 'payload' ? 'payload' : 'references'] = listOp(into[key === 'payload' ? 'payload' : 'references'], op, this.references());
      else if (key === 'inherits' || key === 'specializes') into[key] = listOp(into[key], op, paths(this.value()));
      else if (key === 'variantSets') { const v = this.value(); into.variantSetNames = listOp(into.variantSetNames, op, Array.isArray(v) ? v : [v]); }
      else if (key === 'variants') into.variantSelection = this.value();
      else if (key === 'subLayers') this.subLayers(into);
      else if (key === 'apiSchemas') { const v = this.value(); into.apiSchemas = listOp(into.apiSchemas, op, Array.isArray(v) ? v : [v]); }
      else into[key] = this.value();
    }
  }

  subLayers(into) {
    this.want('[');
    const layers = [];
    const offsets = [];
    while (!this.eat(']')) {
      const r = this.reference();
      layers.push(r.assetPath);
      offsets.push(r.layerOffset);
      this.eat(',');
    }
    into.subLayers = layers;
    into.subLayerOffsets = offsets;
  }

  spec(path, type) {
    let s = this.specs.get(path);
    if (!s) { s = { type, fields: {} }; this.specs.set(path, s); }
    return s;
  }

  layer() {
    const root = this.spec('/', 'pseudoRoot');
    root.fields.primChildren = [];
    if (this.eat('(')) this.metadata(root.fields, root.fields);
    while (!this.is('eof')) this.prim('/', root.fields.primChildren);
    return this.specs;
  }

  prim(parent, siblings) {
    const specifier = this.want('id').v;
    if (!SPECIFIERS.has(specifier)) throw new Refused('usda_syntax', `line ${this.peek(-1).line} holds ${specifier} where def, over or class belongs`);
    const typeName = this.is('id') ? this.next().v : '';
    const name = this.want('str').v;
    const path = childPath(parent, name);
    siblings.push(name);
    const spec = this.spec(path, 'prim');
    Object.assign(spec.fields, { specifier, typeName, primChildren: [], properties: [] });
    if (this.eat('(')) this.metadata(spec.fields, spec.fields);
    this.body(path, spec);
  }

  body(path, spec) {
    this.want('{');
    while (!this.eat('}')) {
      if (this.eat(';')) continue;
      const x = this.peek();
      if (x.t === 'id' && SPECIFIERS.has(x.v) && this.peek(1).t !== '=') this.prim(path, spec.fields.primChildren);
      else if (x.t === 'id' && x.v === 'variantSet') this.variantSet(path, spec);
      else if (x.t === 'id' && x.v === 'reorder' && this.peek(1).t === 'id' && (this.peek(1).v === 'nameChildren' || this.peek(1).v === 'properties')) { this.next(); this.next(); this.want('='); this.value(); }
      else this.property(path, spec);
    }
  }

  variantSet(path, spec) {
    this.want('id', 'variantSet');
    const set = this.want('str').v;
    this.want('=');
    this.want('{');
    const setSpec = this.spec(`${path}{${set}=}`, 'variantSet');
    setSpec.fields.variantChildren ??= [];
    (spec.fields.variantSetChildren ??= []).push(set);
    while (!this.eat('}')) {
      const name = this.want('str').v;
      const vpath = `${path}{${set}=${name}}`;
      const v = this.spec(vpath, 'variant');
      setSpec.fields.variantChildren.push(name);
      v.fields.primChildren ??= [];
      v.fields.properties ??= [];
      if (this.eat('(')) this.metadata(v.fields, v.fields);
      this.body(vpath, v);
    }
  }

  property(path, spec) {
    let op;
    if (this.is('id') && OPS[this.peek().v]) op = OPS[this.next().v];
    const custom = !!this.eat('id', 'custom');
    let variability = 'varying';
    if (this.is('id') && VARIABILITY.has(this.peek().v) && this.peek(1).t === 'id') variability = this.next().v === 'uniform' ? 'uniform' : 'varying';
    const kind = this.want('id').v;
    if (kind === 'rel') {
      const name = this.want('id').v;
      const p = this.prop(path, spec, name, 'relationship');
      Object.assign(p.fields, { custom, variability });
      if (this.eat('=')) p.fields.targetPaths = listOp(p.fields.targetPaths, op, paths(this.value()));
      if (this.eat('(')) this.metadata(p.fields, p.fields);
      return;
    }
    let typeName = kind;
    if (this.eat('[')) { this.want(']'); typeName += '[]'; }
    let name = this.want('id').v;
    let part = 'default';
    for (const suffix of ['timeSamples', 'connect', 'spline']) if (name.endsWith(`.${suffix}`)) { part = suffix; name = name.slice(0, -suffix.length - 1); }
    const p = this.prop(path, spec, name, 'attribute');
    Object.assign(p.fields, { custom, variability, typeName });
    if (this.eat('=')) {
      if (part === 'timeSamples') p.fields.timeSamples = this.timeSamples().map(([t, v]) => [t, typed(typeName, v)]);
      else if (part === 'connect') p.fields.connectionPaths = listOp(p.fields.connectionPaths, op, paths(this.value()));
      else if (part === 'spline') this.value();
      else p.fields.default = typed(typeName, this.value());
    }
    if (this.eat('(')) this.metadata(p.fields, p.fields);
  }

  prop(path, spec, name, type) {
    const p = this.spec(propertyPath(path, name), type);
    p.type = type;
    if (!spec.fields.properties.includes(name)) spec.fields.properties.push(name);
    return p;
  }
}

function paths(v) {
  if (v === null || v === undefined) return [];
  return (Array.isArray(v) ? v : [v]).map((x) => (typeof x === 'object' && x !== null ? x.path : x));
}

function listOp(prior, op, items) {
  const l = prior ?? {};
  if (!op) return { explicit: items };
  return { ...l, [op]: items };
}

function typed(typeName, v) {
  if (v === null || v === undefined) return v;
  const base = typeName.replace('[]', '');
  const array = typeName.endsWith('[]');
  const one = (x) => {
    if (/^quat[dfh]$/.test(base)) return [x[1], x[2], x[3], x[0]];
    if (/^matrix\dd$/.test(base)) return x.flat();
    if (base === 'asset') return typeof x === 'object' ? x.asset : x;
    return x;
  };
  return array ? v.map(one) : one(v);
}

export function readUsda(bytes) {
  const text = Buffer.from(bytes).toString('utf8');
  if (!/^#usda\s/.test(text)) throw new Refused('usda_syntax', 'the layer doesn\'t start with #usda');
  return new Parser(lex(text.slice(text.indexOf('\n') + 1))).layer();
}
