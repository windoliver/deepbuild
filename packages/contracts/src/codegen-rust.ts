import { canonicalText } from './canonical.js';
import { nameClaims, RESERVED_TYPES, typeName } from './codegen-ts.js';
import { isNullBranch, isObject, resolveRef, segment, tagged, unionTag, type Schema, type SchemaEntry } from './json.js';
import { compilePattern } from './pattern.js';

const KEYWORDS = new Set(['as', 'break', 'const', 'continue', 'crate', 'else', 'enum', 'extern', 'false', 'fn', 'for', 'if', 'impl', 'in',
  'let', 'loop', 'match', 'mod', 'move', 'mut', 'pub', 'ref', 'return', 'self', 'static', 'struct', 'super', 'trait', 'true', 'type',
  'unsafe', 'use', 'where', 'while', 'async', 'await', 'dyn', 'abstract', 'become', 'box', 'do', 'final', 'macro', 'override', 'priv',
  'typeof', 'unsized', 'virtual', 'yield', 'try']);

const pascal = (text: string): string => text.split(/[^A-Za-z0-9]+/).filter(Boolean)
  .map((w) => w[0]!.toUpperCase() + (w === w.toUpperCase() ? w.slice(1).toLowerCase() : w.slice(1))).join('') || 'Empty';
/** Names no raw identifier can take, so they get a trailing underscore instead. */
const NOT_RAW = new Set(['self', 'Self', 'super', 'crate', '_']);
const field = (key: string): string => {
  const ident = key.replace(/[^A-Za-z0-9_]/g, '_').replace(/^(?=[0-9])/, '_') || '_';
  return NOT_RAW.has(ident) ? `${ident}_` : KEYWORDS.has(ident) ? `r#${ident}` : ident;
};
/** One enum variant per value, each a valid identifier, numbered where two values read alike. */
const variants = (values: string[]): string[] => {
  const used = new Set<string>();
  return values.map((value) => {
    let base = pascal(value).replace(/^(?=[0-9])/, 'V');
    if (base === 'Self') base = 'Self_';
    let variant = base;
    for (let i = 2; used.has(variant); i++) variant = `${base}${i}`;
    used.add(variant);
    return variant;
  });
};
/** A Rust string literal for any text. */
const literal = (text: string): string => `"${[...text].map((c) => {
  if (c === '"' || c === '\\') return `\\${c}`;
  const code = c.codePointAt(0)!;
  return code < 0x20 || code > 0x7e ? `\\u{${code.toString(16)}}` : c;
}).join('')}"`;

/** A Rust f64 literal for a schema bound. */
const float = (n: number): string => {
  const text = String(n).replace('e+', 'e');
  return /[.e]/.test(text) ? text : `${text}.0`;
};
const bound = (schema: Schema, key: string, write: (n: number) => string): string =>
  (typeof schema[key] === 'number' ? `Some(${write(schema[key])})` : 'None');

/** What a nullable node holds beside null: a type list's one type, or a union's tagged branches; undefined when it isn't nullable. */
const nonNull = (schema: Schema): Schema | undefined => {
  if (Array.isArray(schema.type)) return { ...schema, type: schema.type.find((t) => t !== 'null')! };
  if (Array.isArray(schema.oneOf) && (schema.oneOf as Schema[]).some(isNullBranch)) return { ...schema, oneOf: tagged(schema.oneOf as Schema[]) };
  return undefined;
};

const FAMILIES: [string, RegExp][] = [
  ['hook', /^(hook|mcp)\./],
  ['canvas', /^(doc|layer)\./],
  ['app', /^(card|card_rule|row|answer|question|permission)\./],
];
const family = (schema: string): string => FAMILIES.find(([, test]) => test.test(schema))?.[0] ?? 'hub';

const HEX = /^\^([a-z0-9]+:)?\[0-9a-f\]\{([0-9]+)\}\$$/;
const WORD = /^\^\[([^\]\\^]+)\]\[([^\]\\^]+)\]\*\$$/;
const HANDLE = /^\^(?:\(([a-z_]+(?:\|[a-z_]+)*)\)|([a-z_]+)):\[0-9A-Za-z\]\+(\(#\[A-Za-z0-9\]\[A-Za-z0-9\._-\]\*\)\?)?\$$/;

const asciiRanges = (body: string): string | undefined => {
  const out: string[] = [];
  for (let i = 0; i < body.length; i++) {
    const lo = body[i]!;
    const hi = body[i + 1] === '-' && i + 2 < body.length ? body[(i += 2)]! : lo;
    if (lo > '~' || hi > '~' || lo < ' ' || hi < lo) return undefined;
    out.push(`(${lo.charCodeAt(0)}, ${hi.charCodeAt(0)})`);
  }
  return `&[${out.join(', ')}]`;
};

/** The pattern's matcher: a byte check for the hex digests, handles, words and lines, the compiled program for any other. */
const matcher = (source: string): string => {
  compilePattern(source);
  if (source === '^[^\\n]+$') return 'deep_contracts::Line';
  const word = WORD.exec(source);
  const [head, tail] = word ? [asciiRanges(word[1]!), asciiRanges(word[2]!)] : [];
  if (head && tail) return `deep_contracts::Word(${head}, ${tail})`;
  const hex = HEX.exec(source);
  if (hex) return `deep_contracts::Hex(${literal(hex[1] ?? '')}, ${hex[2]})`;
  const handle = HANDLE.exec(source);
  if (handle) return `deep_contracts::Handle(&[${(handle[1] ?? handle[2]!).split('|').map(literal).join(', ')}], ${handle[3] !== undefined})`;
  return `deep_contracts::Program::new(${literal(source)})`;
};

const HOLE = '\0';
const utf16 = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * What every schema's types share: each schema's items, the type names they, or a schema, hold, the statics
 * written for rules and patterns, by their text, and each family's types by their shape.
 */
interface Output { items: string[]; statics: string[]; taken: Set<string>; reserved: Set<string>; shared: Map<string, string>; shapes: Map<string, string>; aliases: Map<string, string> }

/** Emits one schema's Rust types and their Contract impls into the shared output. */
class Module {
  /** The schema's own or a definition's type name while it is being emitted, which takes that name exactly. */
  private exact: string | undefined;

  constructor(private readonly root: Schema, private readonly rootName: string, private readonly schemaName: string, private readonly output: Output, private readonly family: string) {}

  get out(): string[] { return this.output.items; }

  /** The name of a static holding `text`, written once however many fields share it. */
  private shared(prefix: string, text: string): string {
    const type = /^deep_contracts::\w+/.exec(text)![0];
    const key = `${type} = ${text}`;
    let name = this.output.shared.get(key);
    if (!name) {
      name = `${prefix}_${this.output.shared.size}`;
      this.output.shared.set(key, name);
      this.output.statics.push(`static ${name}: ${type} = ${text};\n`);
    }
    return name;
  }

  private pattern(source: string): string {
    return this.shared('PATTERN', matcher(source));
  }

  /**
   * The static rule for what a schema node says of its value beyond its type, or undefined when it says
   * nothing more or its type checks itself: a record, a union, an enum's or a constant's.
   */
  rule(schema: Schema): string | undefined {
    if (typeof schema.$ref === 'string') return this.rule(resolveRef(this.root, schema.$ref));
    if ('x-opaque' in schema || 'const' in schema || Array.isArray(schema.oneOf)) return undefined;
    if (Array.isArray(schema.type)) {
      const inner = this.rule({ ...schema, type: schema.type.find((t) => t !== 'null')! });
      return inner && this.shared('RULE', `deep_contracts::Nullable(&${inner})`);
    }
    const count = (n: number) => String(n);
    let text: string | undefined;
    switch (schema.type) {
      case 'string': {
        const format = schema.format === 'ulid' ? 'Some(deep_contracts::Format::Ulid)' : 'None';
        const pattern = typeof schema.pattern === 'string' ? `Some(&${this.pattern(schema.pattern)})` : 'None';
        if (format !== 'None' && pattern === 'None' && !('minLength' in schema) && !('maxLength' in schema)) text = 'deep_contracts::Ulid';
        else if (format !== 'None' || pattern !== 'None' || 'minLength' in schema || 'maxLength' in schema) {
          text = `deep_contracts::StringRule { min: ${bound(schema, 'minLength', count)}, max: ${bound(schema, 'maxLength', count)}, format: ${format}, pattern: ${pattern} }`;
        }
        break;
      }
      case 'integer':
      case 'number':
        if (['minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum'].some((k) => k in schema)) {
          text = `deep_contracts::NumberRule { min: ${bound(schema, 'minimum', float)}, max: ${bound(schema, 'maximum', float)}, exclusive_min: ${bound(schema, 'exclusiveMinimum', float)}, exclusive_max: ${bound(schema, 'exclusiveMaximum', float)} }`;
        }
        break;
      case 'array': {
        const items = this.rule(schema.items as Schema);
        if (items || 'minItems' in schema || 'maxItems' in schema || schema.uniqueItems === true) {
          text = `deep_contracts::ArrayRule { min: ${bound(schema, 'minItems', count)}, max: ${bound(schema, 'maxItems', count)}, unique: ${schema.uniqueItems === true}, items: ${items ? `Some(&${items})` : 'None'} }`;
        }
        break;
      }
      case 'object':
        if (!isObject(schema.properties)) {
          const values = this.rule(schema.additionalProperties as Schema);
          text = `deep_contracts::MapRule { keys: &${this.pattern(String((schema.propertyNames as Schema).pattern))}, values: ${values ? `Some(&${values})` : 'None'} }`;
        }
        break;
    }
    return text && this.shared('RULE', text);
  }

  private claim(name: string): string {
    const { taken, reserved } = this.output;
    if (name === this.exact) {
      this.exact = undefined;
      taken.add(name);
      return name;
    }
    let unique = name;
    for (let i = 2; taken.has(unique) || reserved.has(unique) || RESERVED_TYPES.has(unique); i++) unique = `${name}${i}`;
    taken.add(unique);
    return unique;
  }

  private defineOncePerShape(name: string, exact: boolean, body: string): string {
    const shape = `${this.family} ${body}`;
    const first = this.output.shapes.get(shape);
    if (first === undefined) {
      this.output.shapes.set(shape, name);
      this.out.push(body.replaceAll(HOLE, name));
      return name;
    }
    if (exact) this.exact = name;
    return first;
  }

  /** The Rust type for a schema node, emitting any named type it needs under `name`. */
  type(schema: Schema, name: string): string {
    if (typeof schema.$ref === 'string') {
      const def = this.rootName + pascal(schema.$ref.slice('#/$defs/'.length));
      return this.output.aliases.get(def) ?? def;
    }
    if ('x-opaque' in schema) return 'deep_contracts::Value';
    if ('const' in schema) return this.constant(canonicalText(schema.const!), name);
    const inner = nonNull(schema);
    if (inner) return `Option<${this.type(inner, name)}>`;
    if (Array.isArray(schema.oneOf)) return this.union(schema.oneOf as Schema[], name);
    switch (schema.type) {
      case 'string':
        if (Array.isArray(schema.enum)) return this.enumeration(schema.enum.map(String), name);
        return schema.format === 'seq' ? 'deep_contracts::Seq' : 'String';
      case 'integer':
        return 'i64';
      case 'number':
        return 'f64';
      case 'boolean':
        return 'bool';
      case 'array':
        return `Vec<${this.type(schema.items as Schema, `${name}Item`)}>`;
      case 'object':
        if (!isObject(schema.properties)) return `std::collections::BTreeMap<String, ${this.type(schema.additionalProperties as Schema, `${name}Value`)}>`;
        return this.record(schema, name);
      default:
        throw Error(`no Rust type for ${JSON.stringify(schema)}`);
    }
  }

  private constant(text: string, wanted: string): string {
    const exact = wanted === this.exact;
    const name = this.claim(wanted);
    return this.defineOncePerShape(name, exact, `#[derive(Debug, Clone, PartialEq)]
pub struct ${HOLE};

impl Contract for ${HOLE} {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, ${literal(text)}).map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str(${literal(text)});
    }
}
`);
  }

  private enumeration(values: string[], wanted: string): string {
    const exact = wanted === this.exact;
    const name = this.claim(wanted);
    const names = variants(values);
    return this.defineOncePerShape(name, exact, `deep_contracts::enumeration!(${HOLE} [${values.map((value, i) => `${literal(value)} => Ok(Self::${names[i]})`).join(', ')}]);\n`);
  }

  private union(branches: Schema[], wanted: string): string {
    const exact = wanted === this.exact;
    const name = this.claim(wanted);
    const tag = unionTag(branches);
    const consts = branches.map((branch) => ((branch.properties as Schema)[tag] as Schema).const!);
    const names = variants(consts.map(String));
    const arms = branches.map((branch, i) => ({
      text: canonicalText(consts[i]!), variant: names[i]!, type: this.type(branch, `${name}${names[i]}`),
    }));
    return this.defineOncePerShape(name, exact, `#[derive(Debug, Clone, PartialEq)]
pub enum ${HOLE} {
${arms.map((a) => `    ${a.variant}(${a.type}),\n`).join('')}}

impl Contract for ${HOLE} {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, ${literal(tag)})?.as_str() {
${arms.map((a) => `            ${literal(a.text)} => Ok(Self::${a.variant}(<${a.type} as Contract>::read(node, at)?)),\n`).join('')}            other => Err(format!("{at}{}: {other} is not a listed tag", ${literal(segment(tag))})),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
${arms.map((a) => `            Self::${a.variant}(inner) => inner.write_json(out),\n`).join('')}        }
    }
}
`);
  }

  private record(schema: Schema, wanted: string): string {
    const exact = wanted === this.exact;
    const name = this.claim(wanted);
    const required = new Set((schema.required ?? []) as string[]);
    const idents = new Map<string, string>();
    const fields = Object.entries(schema.properties as Schema).map(([key, s]) => {
      const ident = field(key);
      const other = idents.get(ident);
      if (other !== undefined) throw Error(`${this.schemaName}: properties ${other} and ${key} would both be the Rust field ${ident}`);
      idents.set(ident, key);
      const inner = this.type(s as Schema, name + pascal(key));
      const rule = this.rule(s as Schema);
      return { key, ident, kind: required.has(key) ? 'req' : 'opt', type: inner, rule };
    });
    const named = (f: { key: string; ident: string }) => (f.ident === f.key ? f.ident : `${f.ident} ${literal(f.key)}`);
    const key = (f: { key: string; ident: string }) => (f.ident === f.key ? '' : ` ${literal(f.key)}`);
    const written = [...fields].sort((a, b) => utf16(a.key, b.key)).map((f) => `${f.kind} ${named(f)}`);
    return this.defineOncePerShape(name, exact, `deep_contracts::record!(${HOLE} {
${fields.map((f) => `    pub ${f.ident}: ${f.type} => ${f.kind}${key(f)}${f.rule ? `, ${f.rule}` : ''};\n`).join('')}} [${written.join(', ')}]);
`);
  }

  /** The schema's own type, its definitions first. */
  emit(): string {
    const defs = isObject(this.root.$defs) ? this.root.$defs : {};
    for (const [def, s] of Object.entries(defs)) this.named(s as Schema, this.rootName + pascal(def));
    return this.named(this.root, this.rootName);
  }

  private named(schema: Schema, name: string): string {
    this.exact = name;
    // A nullable root is an alias of Option over its own type, which takes the name `…Value`.
    const inner = nonNull(schema);
    const type = inner ? `Option<${this.type(inner, `${name}Value`)}>` : this.type(schema, name);
    if (type !== name) {
      if (this.exact !== name) throw Error(`${this.schemaName}: the type ${name} would be written twice`);
      this.claim(name);
      this.out.push(`pub type ${name} = ${type};\n`);
      this.output.aliases.set(name, type);
    }
    return name;
  }
}

/**
 * The Rust types of the given schemas as one module of a crate that depends on `deep-contracts`, reaching
 * it only through `deep_contracts::` paths, each schema's types under its family's Cargo feature of
 * deep-contracts, with `roundtrip(schema, json)` decoding into a schema's type and returning its RFC 8785 text.
 */
export function generateRust(entries: readonly SchemaEntry[]): string {
  // Each schema's own and definitions' names first, so no nested type takes one and two schemas never share one.
  const output: Output = { items: [], statics: [], taken: new Set(), reserved: new Set(), shared: new Map(), shapes: new Map(), aliases: new Map() };
  const claim = nameClaims();
  for (const { name, schema } of entries) {
    const names = [typeName(name), ...Object.keys(isObject(schema.$defs) ? schema.$defs : {}).map((def) => typeName(name) + pascal(def))];
    for (const type of names) {
      claim(type, name);
      output.reserved.add(type);
    }
  }
  const blocks: string[] = [];
  // A root that is itself a map, array or bounded scalar has a rule no record checks for it; roundtrip does.
  const arms = entries.map(({ name, schema }) => {
    output.items = [];
    const module = new Module(schema, typeName(name), name, output, family(name));
    const arm = { name, family: family(name), type: module.emit(), rule: module.rule(schema) };
    blocks.push(`deep_contracts::${arm.family}! {{\n${output.items.join('\n')}} {}}\n`);
    return arm;
  });
  const encode = (a: { type: string; rule: string | undefined }) => `deep_contracts::encode::<${a.type}>(node, ${a.rule ? `Some(&${a.rule})` : 'None'}, &mut out)`;
  return `// Generated from packages/contracts/schemas by generateRust. Do not edit.
#![allow(dead_code, unused_imports)]
use deep_contracts::{Contract, Node, Path};

${output.statics.join('')}
${blocks.join('\n')}
/// Decodes \`json\` into the generated type for \`schema\` and returns its RFC 8785 text.
pub fn roundtrip(schema: &str, json: &str) -> Result<String, String> {
    let doc = deep_contracts::Doc::of(json)?;
    let node = doc.root();
    let mut out = String::with_capacity(json.len());
    match schema {
${arms.map((a) => `        ${literal(a.name)} => deep_contracts::${a.family}!({${encode(a)}} {Err(format!("no generated type for {schema}"))})?,\n`).join('')}        _ => return Err(format!("no generated type for {schema}")),
    }
    Ok(out)
}
`;
}
