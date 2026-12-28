import { canonicalText } from './canonical.js';
import { ContractError, issue, type ContractIssue } from './errors.js';
import { isNullBranch, isObject, isPlainObject, readJson, resolveRef, segment, tagged, unionTag, type JsonValue, type Schema, type SchemaEntry } from './json.js';

const jsonType = (value: unknown): string => (Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value === 'number' && Number.isInteger(value) ? 'integer' : typeof value);
const byJsonType = (branches: Schema[]): boolean => {
  const types = tagged(branches).map((b) => b.type);
  return types.every((t) => typeof t === 'string' && t !== 'object') && new Set(types).size === types.length;
};

export type Validation = { ok: true } | { ok: false; issues: ContractIssue[] };

export interface Registry {
  validate(name: string, value: unknown): Validation;
  /** Parses one JSON text, validates it and turns every `seq` into a bigint. */
  decode<T = unknown>(name: string, json: string): T;
  /** Writes every `seq` back as its decimal string, validates, and returns the RFC 8785 text. */
  encode(name: string, value: unknown): string;
}

const SEQ_MAX = 9223372036854775807n;
const ULID = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
const DECIMAL = /^(0|[1-9][0-9]{0,18})$/;
const isSeq = (text: string): boolean => DECIMAL.test(text) && BigInt(text) <= SEQ_MAX;

/** The listed string formats. `seq` is a canonical decimal string from 0 to 2^63 - 1, a bigint in code. */
export const FORMATS: Readonly<Record<string, (text: string) => boolean>> = { ulid: (text) => ULID.test(text), seq: isSeq };

type Check = (value: unknown, at: string, out: ContractIssue[]) => void;
type Transform = (value: unknown, toWire: boolean) => unknown;

function sameJson(value: unknown, want: string): boolean {
  try {
    return canonicalText(value as JsonValue) === want;
  } catch {
    return false;
  }
}

const tagOf = (branch: Schema, tag: string): string => canonicalText(((branch.properties as Schema)[tag] as Schema).const!);

const num = (schema: Schema, key: string): number | undefined => (typeof schema[key] === 'number' ? schema[key] : undefined);

/** A check for one schema that pushes every refusal, each at the JSON Pointer it names. */
function compile(root: Schema): Check {
  const refs = new Map<string, Check>();
  const node = (schema: Schema): Check => {
    if (typeof schema.$ref === 'string') {
      const ref = schema.$ref;
      let check = refs.get(ref);
      if (!check) {
        let target: Check | undefined;
        check = (value, at, out) => target!(value, at, out);
        refs.set(ref, check);
        target = node(resolveRef(root, ref));
      }
      return check;
    }
    // Validation has checked the whole value is JSON first, so an opaque one is any JSON.
    if ('x-opaque' in schema) return () => {};
    if ('const' in schema) {
      const fixed = schema.const!;
      // Refuses, when the schema compiles, a const that isn't JSON.
      const want = canonicalText(fixed);
      // A scalar is the same JSON exactly when it is the same value (0 and -0 are both 0), so it needs no text.
      if (fixed === null || typeof fixed !== 'object') return (value, at, out) => { if (value !== fixed) out.push(issue('const', at, value)); };
      return (value, at, out) => { if (!sameJson(value, want)) out.push(issue('const', at, value)); };
    }
    if (Array.isArray(schema.oneOf)) return union(schema.oneOf as Schema[]);
    if (Array.isArray(schema.type)) {
      const inner = typed(String(schema.type.find((t) => t !== 'null')), schema);
      return (value, at, out) => { if (value !== null) inner(value, at, out); };
    }
    return typed(String(schema.type), schema);
  };

  const byType = (branches: Schema[]): Check => {
    const checks = tagged(branches).map((b) => [String(b.type), node(b)] as const);
    const nullable = branches.some(isNullBranch);
    return (value, path, out) => {
      if (value === null && nullable) return;
      const type = jsonType(value);
      const branch = checks.find(([t]) => t === type) ?? checks.find(([t]) => t === 'number' && type === 'integer');
      if (branch) branch[1](value, path, out);
      else out.push(issue('type', path, value));
    };
  };

  const union = (branches: Schema[]): Check => {
    if (byJsonType(branches)) return byType(branches);
    const tag = unionTag(branches);
    const byTag = new Map(tagged(branches).map((b) => [tagOf(b, tag), node(b)]));
    const nullable = branches.some(isNullBranch);
    const at = segment(tag);
    return (value, path, out) => {
      if (value === null && nullable) return;
      if (!isObject(value)) return void out.push(issue('type', path, value));
      if (!Object.hasOwn(value, tag)) return void out.push(issue('required', path + at, undefined));
      let branch: Check | undefined;
      try { branch = byTag.get(canonicalText(value[tag]!)); } catch { /* not JSON: no branch */ }
      if (branch) branch(value, path, out);
      else out.push(issue('union', path + at, value[tag]));
    };
  };

  const typed = (type: string, schema: Schema): Check => {
    switch (type) {
      case 'string': {
        const values = Array.isArray(schema.enum) ? new Set(schema.enum) : undefined;
        const pattern = typeof schema.pattern === 'string' ? new RegExp(schema.pattern, 'u') : undefined;
        const format = typeof schema.format === 'string' ? (Object.hasOwn(FORMATS, schema.format) ? FORMATS[schema.format] : () => false) : undefined;
        const min = num(schema, 'minLength');
        const max = num(schema, 'maxLength');
        return (value, at, out) => {
          if (typeof value !== 'string') return void out.push(issue('type', at, value));
          if (values && !values.has(value)) return void out.push(issue('enum', at, value));
          if (format && !format(value)) return void out.push(issue('format', at, value));
          if (pattern && !pattern.test(value)) return void out.push(issue('pattern', at, value));
          // Lengths count code points, which lie between half the UTF-16 length and all of it; count them
          // only when those bounds don't decide.
          const units = value.length;
          if ((min !== undefined && Math.ceil(units / 2) < min) || (max !== undefined && units > max)) {
            const length = [...value].length;
            if ((min !== undefined && length < min) || (max !== undefined && length > max)) out.push(issue('length', at, value));
          }
        };
      }
      case 'integer':
      case 'number': {
        const min = num(schema, 'minimum');
        const max = num(schema, 'maximum');
        const above = num(schema, 'exclusiveMinimum');
        const below = num(schema, 'exclusiveMaximum');
        const whole = type === 'integer';
        return (value, at, out) => {
          // An integer is one both languages hold exactly: a JavaScript safe integer.
          if (typeof value !== 'number' || !Number.isFinite(value) || (whole && !Number.isSafeInteger(value))) return void out.push(issue('type', at, value));
          if ((min !== undefined && value < min) || (max !== undefined && value > max) || (above !== undefined && value <= above) || (below !== undefined && value >= below)) out.push(issue('range', at, value));
        };
      }
      case 'boolean':
        return (value, at, out) => { if (typeof value !== 'boolean') out.push(issue('type', at, value)); };
      case 'array': {
        const item = node(schema.items as Schema);
        const min = num(schema, 'minItems');
        const max = num(schema, 'maxItems');
        const unique = schema.uniqueItems === true;
        return (value, at, out) => {
          if (!Array.isArray(value)) return void out.push(issue('type', at, value));
          if ((min !== undefined && value.length < min) || (max !== undefined && value.length > max)) out.push(issue('length', at, value));
          else if (unique && new Set(value.map((v) => canonicalText(v as JsonValue))).size < value.length) out.push(issue('length', at, value));
          for (let i = 0; i < value.length; i++) item(value[i], `${at}/${i}`, out);
        };
      }
      case 'object':
        if (isObject(schema.properties)) return record(schema);
        if (isObject(schema.propertyNames)) return map(schema);
        // An object that lists neither fields nor keys, such as an action's `{ "type": "object" }`, is any object
        // (the lint keeps these out of the published schemas).
        return record({ ...schema, properties: {}, ...(schema.additionalProperties === undefined ? { additionalProperties: true } : {}) });
      default:
        throw Error(`not a closed node type: ${type}`);
    }
  };

  const record = (schema: Schema): Check => {
    const properties = new Map(Object.entries(schema.properties as Schema).map(([key, s]) => [key, { check: node(s as Schema), at: segment(key) }]));
    const required = ((schema.required ?? []) as string[]).map((key) => ({ key, at: segment(key) }));
    // A record that allows any other field (the lint keeps these out of the published schemas).
    const open = schema.additionalProperties === true;
    return (value, path, out) => {
      if (!isObject(value)) return void out.push(issue('type', path, value));
      for (const { key, at } of required) if (!Object.hasOwn(value, key)) out.push(issue('required', path + at, undefined));
      for (const key of Object.keys(value)) {
        const property = properties.get(key);
        if (property) property.check(value[key], path + property.at, out);
        else if (!open) out.push(issue('unlisted_field', path + segment(key), value[key]));
      }
    };
  };

  const map = (schema: Schema): Check => {
    const keys = new RegExp(String((schema.propertyNames as Schema).pattern), 'u');
    const item = node(schema.additionalProperties as Schema);
    return (value, path, out) => {
      if (!isObject(value)) return void out.push(issue('type', path, value));
      for (const key of Object.keys(value)) {
        if (!keys.test(key)) out.push(issue('pattern', path + segment(key), key));
        else item(value[key], path + segment(key), out);
      }
    };
  };

  return node(root);
}

/** Moves every `seq` between its wire form (a decimal string) and a bigint; undefined when a schema has none. */
function seqTransform(root: Schema): Transform | undefined {
  // null while a definition is being built, so a $ref back into it waits for the finished transform.
  const refs = new Map<string, Transform | undefined | null>();
  const node = (schema: Schema): Transform | undefined => {
    if (typeof schema.$ref === 'string') {
      const ref = schema.$ref;
      if (refs.has(ref)) {
        const done = refs.get(ref);
        return done !== null ? done : (value, toWire) => { const f = refs.get(ref); return f ? f(value, toWire) : value; };
      }
      refs.set(ref, null);
      const built = node(resolveRef(root, ref));
      refs.set(ref, built);
      return built;
    }
    if (schema.format === 'seq') {
      return (value, toWire) => (toWire ? (typeof value === 'bigint' ? value.toString() : value)
        : typeof value === 'string' && isSeq(value) ? BigInt(value) : value);
    }
    if (Array.isArray(schema.oneOf) && byJsonType(schema.oneOf as Schema[])) {
      const branches = tagged(schema.oneOf as Schema[]).map((b) => [String(b.type), node(b)] as const);
      if (branches.every(([, b]) => !b)) return undefined;
      return (value, toWire) => (branches.find(([t]) => t === jsonType(value))?.[1] ?? ((v: unknown) => v))(value, toWire);
    }
    if (Array.isArray(schema.oneOf)) {
      const branches = schema.oneOf as Schema[];
      const tag = unionTag(branches);
      const byTag = new Map(tagged(branches).map((b) => [tagOf(b, tag), node(b)]));
      if ([...byTag.values()].every((b) => !b)) return undefined;
      // Only the branch the value's tag names; validation has already refused any other tag.
      return (value, toWire) => {
        if (!isPlainObject(value) || !Object.hasOwn(value, tag)) return value;
        let branch: Transform | undefined;
        try { branch = byTag.get(canonicalText(value[tag]!)); } catch { /* not JSON: no branch */ }
        return branch ? branch(value, toWire) : value;
      };
    }
    if (isObject(schema.items)) {
      const item = node(schema.items);
      // By index, never through the array's own map, which a caller could override.
      return item && ((value, toWire) => (Array.isArray(value) ? Array.from({ length: value.length }, (_, i) => item(value[i], toWire)) : value));
    }
    if (isObject(schema.properties)) {
      const fields = Object.entries(schema.properties).flatMap(([key, s]) => {
        const f = node(s as Schema);
        return f ? [[key, f] as const] : [];
      });
      if (!fields.length) return undefined;
      return (value, toWire) => {
        // Not a plain object: left as it is, so validation refuses it as it would without a seq.
        if (!isPlainObject(value)) return value;
        const copy: Record<string, unknown> = { ...value };
        for (const [key, f] of fields) if (Object.hasOwn(copy, key)) copy[key] = f(copy[key], toWire);
        return copy;
      };
    }
    if (isObject(schema.additionalProperties)) {
      const item = node(schema.additionalProperties);
      return item && ((value, toWire) => (isPlainObject(value)
        ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, item(v, toWire)])) : value));
    }
    return undefined;
  };
  return node(root);
}

export function registry(entries: readonly SchemaEntry[]): Registry {
  // By name, a later entry in place of an earlier one; each schema is read only when its name is first validated.
  const schemas = new Map(entries.map((entry) => [entry.name, entry]));
  const compiled = new Map<string, { check: Check; seq: Transform | undefined }>();
  const get = (name: string) => {
    let found = compiled.get(name);
    if (!found) {
      const schema = schemas.get(name)?.schema;
      if (!schema) throw new ContractError(issue('unknown_schema', '', name));
      found = { check: compile(schema), seq: seqTransform(schema) };
      compiled.set(name, found);
    }
    return found;
  };
  // Checks the plain copy read once from the value, which encode then writes.
  const checked = (name: string, value: unknown): { result: Validation; json?: JsonValue } => {
    const { check } = get(name);
    let read: ReturnType<typeof readJson>;
    try {
      read = readJson(value);
    } catch {
      // A getter or a proxy that throws, on any read: the value can't be read as JSON.
      read = { path: '', value };
    }
    if (!('json' in read)) return { result: { ok: false, issues: [issue('not_json', read.path, read.value)] } };
    const { json } = read;
    const out: ContractIssue[] = [];
    check(json, '', out);
    return out.length ? { result: { ok: false, issues: out } } : { result: { ok: true }, json };
  };
  const validate = (name: string, value: unknown): Validation => checked(name, value).result;
  const refuse = (result: Validation): void => { if (!result.ok) throw new ContractError(result.issues[0]!); };
  return {
    validate,
    decode<T = unknown>(name: string, json: string): T {
      const { seq } = get(name);
      let value: unknown;
      try { value = JSON.parse(json); } catch { throw new ContractError(issue('not_json', '', json)); }
      refuse(validate(name, value));
      return (seq ? seq(value, false) : value) as T;
    },
    encode(name: string, value: unknown): string {
      const { seq } = get(name);
      let wire: unknown;
      try {
        wire = seq ? seq(value, true) : value;
      } catch {
        throw new ContractError(issue('not_json', '', value));
      }
      const { result, json } = checked(name, wire);
      refuse(result);
      return canonicalText(json!);
    },
  };
}
