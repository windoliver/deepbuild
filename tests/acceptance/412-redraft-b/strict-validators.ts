import type { Json } from './tool-list.ts';

const isJson = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const JSON_TYPES = new Set(['object', 'array', 'string', 'integer', 'number', 'boolean', 'null']);
const TOOL_NAME = /^[a-zA-Z0-9_-]{1,64}$/;

interface StrictRules {
  api: string;
  keywords: ReadonlySet<string>;
  formats: ReadonlySet<string>;
  everyPropertyRequired: boolean;
  propertyKey?: RegExp;
  plainPatterns: boolean;
  maxObjectDepth?: number;
  maxProperties?: number;
  maxEnumValues?: number;
}

const ANTHROPIC: StrictRules = {
  api: 'Anthropic strict tool use',
  keywords: new Set(['type', 'properties', 'required', 'additionalProperties', 'items', 'enum', 'const', 'anyOf', 'allOf', '$ref', '$defs', 'definitions', 'description', 'title', 'default', 'format', 'pattern', 'minItems']),
  formats: new Set(['date-time', 'time', 'date', 'duration', 'email', 'hostname', 'uri', 'ipv4', 'ipv6', 'uuid']),
  everyPropertyRequired: false,
  propertyKey: /^[a-zA-Z0-9_.-]{1,64}$/,
  plainPatterns: true,
};

const OPENAI: StrictRules = {
  api: 'OpenAI strict function calling',
  keywords: new Set(['type', 'properties', 'required', 'additionalProperties', 'items', 'enum', 'const', 'anyOf', '$ref', '$defs', 'description', 'title', 'pattern', 'format']),
  formats: new Set(['date-time', 'time', 'date', 'duration', 'email', 'hostname', 'ipv4', 'ipv6', 'uuid']),
  everyPropertyRequired: true,
  plainPatterns: false,
  maxObjectDepth: 10,
  maxProperties: 5000,
  maxEnumValues: 1000,
};

function patternProblem(pattern: string): string | undefined {
  try {
    new RegExp(pattern, 'u');
  } catch {
    return 'is not a valid regular expression';
  }
  if (/\\[1-9]|\\k</.test(pattern)) return 'uses a backreference';
  if (/\(\?<?[=!]/.test(pattern)) return 'uses a lookaround';
  if (/\\[bB]/.test(pattern)) return 'uses a word boundary';
  return undefined;
}

function strictProblems(rules: StrictRules, tool: string, schema: unknown): string[] {
  const problems: string[] = [];
  const say = (at: string, what: string) => problems.push(`${rules.api}: ${tool} ${at || '/'} ${what}`);
  if (!TOOL_NAME.test(tool)) say('', `has a name outside ${TOOL_NAME}`);
  if (!isJson(schema) || schema.type !== 'object') say('', 'is not an object schema at its root');
  if (isJson(schema) && 'anyOf' in schema) say('', 'puts anyOf at its root');
  let properties = 0;
  let enumValues = 0;
  const seenRefs = new Set<string>();
  const walk = (node: unknown, at: string, objectDepth: number): void => {
    if (!isJson(node)) { say(at, 'is not a schema object'); return; }
    for (const key of Object.keys(node)) if (!rules.keywords.has(key)) say(at, `uses ${key}`);
    const types = Array.isArray(node.type) ? node.type : node.type === undefined ? [] : [node.type];
    for (const t of types) if (typeof t !== 'string' || !JSON_TYPES.has(t)) say(at, `has type ${JSON.stringify(t)}`);
    if (new Set(types).size !== types.length) say(at, 'repeats a type');
    if (node.minItems !== undefined && node.minItems !== 0 && node.minItems !== 1) say(at, `has minItems ${JSON.stringify(node.minItems)}`);
    if (node.format !== undefined && !rules.formats.has(String(node.format))) say(at, `has format ${JSON.stringify(node.format)}`);
    if (typeof node.pattern === 'string') {
      const why = rules.plainPatterns ? patternProblem(node.pattern) : undefined;
      if (why) say(at, `has a pattern that ${why}`);
    }
    if (node.enum !== undefined) {
      if (!Array.isArray(node.enum)) say(at, 'has an enum that is not a list');
      else {
        enumValues += node.enum.length;
        for (const v of node.enum) if (v !== null && !['string', 'number', 'boolean'].includes(typeof v)) say(at, `has an enum value ${JSON.stringify(v)}`);
      }
    }
    if (typeof node.$ref === 'string') {
      if (seenRefs.has(node.$ref)) say(at, `refers to ${node.$ref} recursively`);
      seenRefs.add(node.$ref);
    }
    const isObject = types.includes('object') || node.properties !== undefined;
    if (isObject) {
      const depth = objectDepth + 1;
      if (rules.maxObjectDepth !== undefined && depth > rules.maxObjectDepth) say(at, `nests objects ${depth} deep`);
      if (node.additionalProperties !== false) say(at, 'is an object without additionalProperties: false');
      const props = isJson(node.properties) ? node.properties : {};
      const keys = Object.keys(props);
      properties += keys.length;
      const required = Array.isArray(node.required) ? node.required.map(String) : [];
      for (const r of required) if (!keys.includes(r)) say(at, `requires ${r}, which it doesn't list`);
      if (rules.everyPropertyRequired) for (const k of keys) if (!required.includes(k)) say(`${at}/properties/${k}`, 'is not in its object\'s required list');
      for (const k of keys) {
        if (rules.propertyKey && !rules.propertyKey.test(k)) say(`${at}/properties/${k}`, `has a key outside ${rules.propertyKey}`);
        walk(props[k], `${at}/properties/${k}`, depth);
      }
    }
    if (node.items !== undefined) walk(node.items, `${at}/items`, objectDepth);
    for (const branch of ['anyOf', 'allOf'] as const) {
      const list = node[branch];
      if (Array.isArray(list)) list.forEach((b, i) => walk(b, `${at}/${branch}/${i}`, objectDepth));
    }
  };
  if (isJson(schema)) walk(schema, '', 0);
  if (rules.maxProperties !== undefined && properties > rules.maxProperties) say('', `lists ${properties} properties`);
  if (rules.maxEnumValues !== undefined && enumValues > rules.maxEnumValues) say('', `lists ${enumValues} enum values`);
  return problems;
}

export const anthropicStrictProblems = (tool: string, schema: unknown): string[] => strictProblems(ANTHROPIC, tool, schema);
export const openAiStrictProblems = (tool: string, schema: unknown): string[] => strictProblems(OPENAI, tool, schema);
