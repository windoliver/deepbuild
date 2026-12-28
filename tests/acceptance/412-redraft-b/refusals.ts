import { listSchemas, validate } from '@deepbuild/contracts';
import { checkArguments } from '../../../packages/hub/src/tools.ts';
import type { Json, PublishedTool } from './tool-list.ts';

const isJson = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const brief = (v: unknown): string => (JSON.stringify(v) ?? String(v)).slice(0, 400);

export function sharedErrorShape(): string {
  const versions = listSchemas().map((e) => /^error@(\d+)$/.exec(e.name)).filter((m) => m !== null).map((m) => Number(m[1]));
  if (!versions.length) throw Error('BLOCKED: the contracts publish no error@<major> schema');
  return `error@${Math.max(...versions)}`;
}

const typesOf = (s: unknown): string[] => (isJson(s) ? (Array.isArray(s.type) ? s.type.map(String) : s.type === undefined ? [] : [String(s.type)]) : []);

function acceptedValue(field: unknown): unknown {
  const types = typesOf(field).filter((t) => t !== 'null');
  if (isJson(field) && Array.isArray(field.enum)) return field.enum.find((v) => v !== null);
  switch (types[0]) {
    case 'array': return [];
    case 'integer': case 'number': return 1;
    case 'boolean': return false;
    case 'object': return minimalArguments(field);
    default: return 'x';
  }
}

function minimalArguments(schema: unknown): Json {
  const props = isJson(schema) && isJson(schema.properties) ? schema.properties : {};
  return Object.fromEntries(Object.entries(props).filter(([, f]) => !typesOf(f).includes('null')).map(([k, f]) => [k, acceptedValue(f)]));
}

function wrongValue(field: unknown): unknown {
  const types = typesOf(field);
  return types.includes('string') ? 12345 : 'not-of-its-type';
}

export interface BadCall { tool: string; what: string; args: unknown }

export function badCallsOf(tool: PublishedTool): BadCall[] {
  const schema = tool.inputSchema;
  const minimal = minimalArguments(schema);
  const props = isJson(schema.properties) ? schema.properties : {};
  const calls: BadCall[] = [
    { tool: `${tool.name}x`, what: 'a misspelt tool name', args: minimal },
    { tool: tool.name, what: 'arguments that are not an object', args: 'not-an-object' },
    { tool: tool.name, what: 'a field the schema does not list', args: { ...minimal, zz_unlisted: 1 } },
  ];
  for (const key of Object.keys(minimal)) {
    calls.push({ tool: tool.name, what: `its required field ${key} left out`, args: Object.fromEntries(Object.entries(minimal).filter(([k]) => k !== key)) });
  }
  for (const [key, field] of Object.entries(props)) {
    calls.push({ tool: tool.name, what: `${key} of the wrong type`, args: { ...minimal, [key]: wrongValue(field) } });
    if (isJson(field) && Array.isArray(field.enum)) calls.push({ tool: tool.name, what: `${key} outside its enum`, args: { ...minimal, [key]: 'zz-not-listed' } });
    if (isJson(field) && typeof field.pattern === 'string') calls.push({ tool: tool.name, what: `${key} outside its pattern`, args: { ...minimal, [key]: '!! not of the form' } });
  }
  return calls;
}

export function refusalShapeProblems(call: BadCall, shape: string): string[] {
  let thrown: unknown;
  try {
    checkArguments(call.tool, call.args);
  } catch (error) {
    thrown = error;
  }
  const label = `${call.tool} with ${call.what}`;
  if (thrown === undefined) return [`${label} was taken, not refused: ${brief(call.args)}`];
  const refusal = isJson(thrown) && isJson(thrown.refusal) ? thrown.refusal : undefined;
  if (!refusal) return [`${label} threw something that carries no refusal: ${brief(String(thrown))}`];
  const { next: _carriedApart, ...error } = refusal;
  const checked = validate(shape, error);
  return checked.ok ? [] : [`${label} was refused outside ${shape}: ${brief(checked.issues)} in ${brief(error)}`];
}
