import { afterAll, describe, expect, it } from 'vitest';
import {
  CLAUDE, CODEX, DOC, REFUSAL_CHARS, call, cleanup, client, fmt, keeps, listTools, pageDocument, sizeReceived, tryWorld,
  type HubWorld, type Line, type Received,
} from '../2896/helpers.ts';

const AC5 = '#2896.8a6ba5bb';
const TEST_MS = 1_800_000;

interface Refusal { tool: string; what: string; r: Received }

const isObj = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const takesNull = (schema: unknown): boolean => isObj(schema) && Array.isArray(schema.type) && schema.type.includes('null');

function requiredFieldsThatCannotBeNull(inputSchema: unknown): string[] {
  if (!isObj(inputSchema) || !isObj(inputSchema.properties)) return [];
  const properties = inputSchema.properties;
  const required: unknown[] = Array.isArray(inputSchema.required) ? inputSchema.required : [];
  return required.filter((k): k is string => typeof k === 'string' && k in properties && !takesNull(properties[k]));
}

function withEveryBlockTheClientReceives(r: Received): Received {
  if (r.protocolError) return r;
  const content: Line[] = Array.isArray(r.reply.result?.content) ? r.reply.result.content : [];
  const texts = content.map((c) => (c?.type === 'text' ? String(c.text) : c?.type === 'resource' && typeof c.resource?.text === 'string' ? c.resource.text : null));
  return { ...r, text: texts.filter((t): t is string => t !== null).join('\n') };
}

async function largestRefusals(w: HubWorld): Promise<{ refused: Refusal[]; problems: string[]; nullable: string[] }> {
  const refused: Refusal[] = [];
  const problems: string[] = [];
  const nullable: string[] = [];
  const cc = client(w, CLAUDE);
  for (const t of await listTools(cc)) {
    const fields = requiredFieldsThatCannotBeNull(t.inputSchema);
    if (!fields.length) { nullable.push(t.name); continue; }
    const r = withEveryBlockTheClientReceives(await call(w, cc, t.name, {}));
    const v = r.value as Line;
    if (!r.isError || v?.code !== 'missing_field') { problems.push(`${t.name}, which requires ${fields.join(', ')} and takes no null there, with every field left out isn't refused with missing_field: ${r.text.slice(0, 400)}`); continue; }
    refused.push({ tool: t.name, what: 'missing_field', r });
  }
  if (!refused.some((x) => x.tool === 'deep_drive')) problems.push('deep mcp sent no missing_field refusal for deep_drive');
  const bad = pageDocument();
  for (const item of Object.values(bad.items as Line)) (item as Line).bogus = 1;
  const r = withEveryBlockTheClientReceives(await call(w, cc, 'deep_show', { doc: DOC.page, document: JSON.stringify(bad), include: ['issues'] }, 600_000));
  const v = r.value as Line;
  if (v?.outcome === 'presented') problems.push(`deep_show presented a revision whose every item has an unknown field: ${r.text.slice(0, 400)}`);
  else refused.push({ tool: 'deep_show', what: `${String(v?.code ?? v?.outcome ?? 'refusal')} of a whole revision whose 1,000 items each fail its check`, r });
  return { refused, problems, nullable };
}

function overRefusalLimit(refused: readonly Refusal[]): string[] {
  const out: string[] = [];
  for (const x of refused) {
    for (const spec of [CLAUDE, CODEX]) {
      const kept = keeps(spec, x.r);
      const n = kept.text.length;
      if (n >= REFUSAL_CHARS) out.push(`${x.tool}: its ${x.what} is ${fmt(n)} characters as the ${spec === CODEX ? 'Codex' : 'Claude Code'} stand-in receives it (${kept.how}; ${fmt(sizeReceived(x.r).chars)} sent), not under ${fmt(REFUSAL_CHARS)}`);
    }
  }
  return out;
}

describe('#2896 AC5, redrafted for #4446: the largest refusal of each tool that can send one', () => {
  afterAll(cleanup, 60_000);

  it(`AC5 ${AC5} the largest refusal of each tool that can send one, missing_field on deep_drive among them, is under 9,000 characters as each stand-in client receives it`, async () => {
    const opened = await tryWorld([CLAUDE, CODEX]);
    try {
      expect(opened.error, 'the world opened').toBe('');
      const { refused, problems, nullable } = await largestRefusals(opened.w!);
      console.log(`AC5 each refusal as sent: ${refused.map((x) => `${x.tool} ${x.what}: ${fmt(sizeReceived(x.r).chars)} characters, isError ${x.r.isError}`).join('; ')}; left out, every required field nullable or none required: ${nullable.join(', ')}`);
      expect([...problems, ...overRefusalLimit(refused)], 'every refusal reaches both stand-ins under 9,000 characters (each failure names the tool, the code and its size)').toEqual([]);
    } finally {
      await cleanup();
    }
  }, TEST_MS);
});
