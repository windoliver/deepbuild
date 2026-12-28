import type { Json, PublishedTool } from './tool-list.ts';

const isJson = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

export interface InputField { tool: string; path: string; name: string; schema: Json }

export function inputFieldsOf(tool: PublishedTool): InputField[] {
  const out: InputField[] = [];
  const walk = (node: unknown, path: string, name: string): void => {
    if (!isJson(node)) return;
    if (path) out.push({ tool: tool.name, path, name, schema: node });
    if (isJson(node.properties)) for (const [k, child] of Object.entries(node.properties)) walk(child, `${path}/${k}`, k);
    if (node.items !== undefined) walk(node.items, `${path}/items`, name);
  };
  walk(tool.inputSchema, '', '');
  return out;
}

const describedAs = (field: InputField): string => (typeof field.schema.description === 'string' ? field.schema.description : '');
const takesText = (field: InputField): boolean => {
  const types = Array.isArray(field.schema.type) ? field.schema.type : [field.schema.type];
  return types.includes('string') && !Array.isArray(field.schema.enum);
};

const SAYS_CODE = /\b(code|source|script|scripts|program|programs|command|commands|shell|eval|expression|snippet|javascript|typescript|python|bash|wasm|executable)\b/i;
const NAMES_A_CODE_FIELD = /^(code|source|script|program|command|cmd|shell|eval|exec|expression|snippet|run_code)$/i;
const SAYS_IT_CARRIES_A_REFERENCE = /\b(path|sha-?256|digest|hash|by (its )?name|names?\b|by (its )?id|handle)\b/i;

export function codeCarryingFields(tool: PublishedTool): string[] {
  return inputFieldsOf(tool).filter(takesText).flatMap((field) => {
    const said = describedAs(field);
    const carriesCode = SAYS_CODE.test(said) || NAMES_A_CODE_FIELD.test(field.name);
    if (!carriesCode || SAYS_IT_CARRIES_A_REFERENCE.test(said)) return [];
    return [`${tool.name} ${field.path} carries code, as its schema says: ${JSON.stringify(said || field.name)}`];
  });
}

const NAMES_A_PERSONS_POWER = /(^|_)(answer|answers|decide|decides|decision|decisions|overrule|overrules|approve|approves|approval|resolve|resolves|waive|waiver)(_|$)/i;
const SAYS_A_PERSONS_POWER = /\b(answers?|answering|decides?|deciding|overrules?|overruling|approves?|approving|waives?)\b[^.]{0,40}\b(an? |the |your |this |each )?(ask|asks|question|questions|decision|decisions|verdict|verdicts|gate|gates)\b/i;

export function personsPowers(tool: PublishedTool): string[] {
  const found: string[] = [];
  if (NAMES_A_PERSONS_POWER.test(tool.name)) found.push(`${tool.name} is named for a person's power`);
  for (const field of inputFieldsOf(tool)) {
    if (NAMES_A_PERSONS_POWER.test(field.name)) found.push(`${tool.name} ${field.path} is named for a person's power`);
    const said = describedAs(field);
    if (SAYS_A_PERSONS_POWER.test(said)) found.push(`${tool.name} ${field.path} says it ${JSON.stringify(said.match(SAYS_A_PERSONS_POWER)![0])}`);
  }
  return found;
}

const DRIVES = new Set(['click', 'double_click', 'type', 'press', 'drag', 'scroll', 'hover', 'set']);
const NAMES_A_LIVE_TARGET = /^(pid|window_id|editor|ide|app|bundle_id|attach|live)$/i;
const SAYS_A_LIVE_TARGET = /\b(live (app|editor|session)|your (own )?(app|editor|ide)|running app|the user's app|an? editor|by (its )?pid|process id|window id)\b/i;

export function liveDrivingProblems(tool: PublishedTool): string[] {
  const problems: string[] = [];
  const fields = inputFieldsOf(tool);
  for (const field of fields) {
    if (NAMES_A_LIVE_TARGET.test(field.name)) problems.push(`${tool.name} ${field.path} is named for a live target`);
    const said = describedAs(field);
    if (SAYS_A_LIVE_TARGET.test(said)) problems.push(`${tool.name} ${field.path} says it reaches ${JSON.stringify(said.match(SAYS_A_LIVE_TARGET)![0])}`);
    for (const v of Array.isArray(field.schema.enum) ? field.schema.enum : []) {
      if (typeof v === 'string' && NAMES_A_LIVE_TARGET.test(v)) problems.push(`${tool.name} ${field.path} offers ${v}, a live target`);
    }
  }
  const drives = fields.some((f) => Array.isArray(f.schema.enum) && f.schema.enum.some((v) => typeof v === 'string' && DRIVES.has(v)));
  if (!drives) return problems;
  const replica = fields.find((f) => f.path === '/replica');
  if (!replica || typeof replica.schema.pattern !== 'string' || !replica.schema.pattern.startsWith('^replica:')) {
    problems.push(`${tool.name} clicks and types but takes no replica handle (^replica:) as what it drives`);
  }
  if (!/\breplica\b/i.test(tool.description) || !/\bheadless\b/i.test(tool.description)) {
    problems.push(`${tool.name} clicks and types but its description doesn't say it drives a headless replica`);
  }
  const from = fields.find((f) => f.path === '/launch/from');
  const sources = Array.isArray(from?.schema.enum) ? from.schema.enum.filter((v) => v !== null) : [];
  const allowed = new Set(['fixture', 'record_copy', 'empty']);
  if (!sources.length) problems.push(`${tool.name} clicks and types but lists no launch source for its replica`);
  for (const s of sources) if (!allowed.has(String(s))) problems.push(`${tool.name} launches its replica from ${JSON.stringify(s)}, not a fixture, a read-only copy of the record or an empty one`);
  return problems;
}
