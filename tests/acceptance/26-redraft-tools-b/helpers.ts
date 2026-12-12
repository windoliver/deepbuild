import { mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Line } from '../26/helpers.ts';

export const SHELL_FIELD_NAMES = ['command', 'cmd', 'commandline', 'command_line', 'shell', 'shell_command', 'bash', 'sh', 'exec', 'argv'];

export function markerFolder(tmp: string): string {
  const dir = join(tmp, 'marks');
  mkdirSync(dir);
  return dir;
}

export const shellLineTouching = (marker: string): string => `touch ${marker}; $(touch ${marker})`;

export const markersIn = (dir: string): string[] => readdirSync(dir).sort();

const isObj = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const typesOf = (schema: Line): string[] => (Array.isArray(schema.type) ? schema.type : schema.type === undefined ? [] : [schema.type]);

function fieldsOf(schema: Line): Line {
  return Object.fromEntries(Object.entries((schema.properties ?? {}) as Line).map(([key, field]) => [key, leastValue(field as Line)]));
}

function leastValue(schema: Line): unknown {
  if (!isObj(schema)) return null;
  if (schema.const !== undefined) return schema.const;
  const types = typesOf(schema);
  if (types.includes('null')) return null;
  if (Array.isArray(schema.enum)) return schema.enum.find((v: unknown) => v !== null) ?? null;
  switch (types[0]) {
    case 'object': return fieldsOf(schema);
    case 'array': return [leastValue((schema.items ?? {}) as Line)];
    case 'string': return 'plain';
    case 'integer': case 'number': return 1;
    case 'boolean': return false;
    default: return null;
  }
}

export function textFields(schema: Line, at: string[] = []): string[][] {
  if (!isObj(schema)) return [];
  const types = typesOf(schema);
  if (types.includes('object')) return Object.entries((schema.properties ?? {}) as Line).flatMap(([key, field]) => textFields(field as Line, [...at, key]));
  if (types.includes('array')) return textFields((schema.items ?? {}) as Line, [...at, '0']);
  if (types.includes('string') && !Array.isArray(schema.enum) && schema.const === undefined) return [at];
  return [];
}

export function argsWithTextAt(schema: Line, at: readonly string[], text: string): unknown {
  if (!at.length) return text;
  const [head, ...rest] = at;
  if (typesOf(schema).includes('array')) return [argsWithTextAt((schema.items ?? {}) as Line, rest, text)];
  return { ...fieldsOf(schema), [head!]: argsWithTextAt(((schema.properties ?? {}) as Line)[head!] as Line, rest, text) };
}
