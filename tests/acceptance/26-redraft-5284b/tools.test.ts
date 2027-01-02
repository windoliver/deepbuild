import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import {
  agentWorld, buildingBlocks, callTool, cleanup, Conn, deep, designTools, events, listTools, normalize, pending, propertyNames, REQUIRED_TOOLS,
  rowsNaming, sampleArgs, SKILL, strictProblems, word, type Block, type Ev, type Line, type Tool, type World,
} from '../26/helpers.ts';

afterAll(cleanup, 30_000);

const CORE_TOOLS = ['deep_status', 'deep_search', 'deep_ask', 'deep_wait', 'deep_open_item', 'deep_claim', 'deep_evidence', 'deep_run', 'deep_propose', 'deep_env'];
const GROUP_TOOLS = ['deep_show', 'deep_kinds', 'deep_query', 'deep_job', 'deep_drive', 'deep_root_plan'];
const FULL_LIST = [...CORE_TOOLS, ...GROUP_TOOLS];

let world: Promise<World & { tools: Tool[]; open: string; decided: string }> | undefined;
const setUp = () => (world ??= (async () => {
  let open = '';
  let decided = '';
  const w = await agentWorld({
    seeded: async (s, session, worktree) => {
      await s.start(session.id, worktree);
      open = await s.raise(session.id, 'taste', `Which border for ${word()}?`);
      await s.start('S0past', worktree);
      decided = await s.raise('S0past', 'choice', `Keep ${word()} on SQLite or plain files?`);
    },
  });
  const r = await deep(w.home, ['inbox', 'answer', decided, 'files']);
  if (r.code !== 0) throw Error(`BLOCKED: deep inbox answer ${decided} files exited ${r.code}: ${r.stdout}${r.stderr}`);
  return { ...w, tools: await listTools(w.agent), open, decided };
})());

const holdsFullList = (tools: readonly Tool[]) =>
  expect(tools.map((t) => t.name), 'a client no agent\'s facts name gets every tool in full, the issue\'s tools among them').toEqual(expect.arrayContaining([...REQUIRED_TOOLS, ...FULL_LIST]));

const ANSWERING_NAME = /answer|approve|decide|decision|overrule|resolve|respond|reply|waive|grant/i;
const ANSWER_FIELDS = new Set(['answer', 'option', 'decision', 'overrule', 'approve', 'approval', 'verdict', 'waiver']);
const ANSWERED = new Set(['ask.answered', 'ask.defaulted', 'ask.escalated', 'ask.cancelled', 'decision.created', 'decision.applied', 'decision.overruled', 'decision.revoked']);

function answeringTools(tools: readonly Tool[]): string[] {
  return tools.flatMap((t) => [
    ...(ANSWERING_NAME.test(t.name) ? [`${t.name}: named for answering, deciding or overruling`] : []),
    ...[...propertyNames(t.inputSchema)].filter((p) => ANSWER_FIELDS.has(p)).map((p) => `${t.name}: takes ${p}, a field that carries an answer, a decision or an overrule`),
  ]);
}

const SHELL_FIELDS = new Set(['command', 'cmd', 'shell', 'script', 'argv', 'exec', 'bash', 'sh']);

function unlistedOrShell(tools: readonly Tool[], allowed: ReadonlySet<string>): string[] {
  return tools.flatMap((t) => [
    ...(allowed.has(t.name) ? [] : [`${t.name}: not one the design's MCP tools row names`]),
    ...[...propertyNames(t.inputSchema)].filter((p) => SHELL_FIELDS.has(p)).map((p) => `${t.name}: takes ${p}, a shell command field`),
  ]);
}

function descriptionDrift(rows: readonly Block[], tools: readonly Tool[]): string[] {
  return tools.flatMap((t) => {
    const naming = rowsNaming(rows, t.name);
    if (!naming.length) return [`${t.name}: no row of the Building blocks table gives it to agents`];
    return naming.filter((r) => !normalize(t.description ?? '').includes(normalize(r.never))).map((r) => `${t.name}: its description lacks the ${r.block} row's Never cell: "${r.never}"`);
  });
}

const CARRIED_WORDS = 4;
const TOOL_NAME = /\bdeep_[a-z_]*[a-z]\b/g;

function skillDrift(rows: readonly Block[], tools: readonly Tool[], skill: string): string[] {
  const out: string[] = [];
  const given = new Set(rows.flatMap((r) => [...r.mcp.matchAll(/`(deep_[a-z_]*[a-z])`/g)].map((m) => m[1]!)));
  const listed = new Set(tools.map((t) => t.name));
  for (const named of new Set([...skill.matchAll(TOOL_NAME)].map((m) => m[0]))) {
    if (!given.has(named)) out.push(`the skill: names ${named}, which no row of the Building blocks table gives agents`);
    if (!listed.has(named)) out.push(`the skill: names ${named}, which the full tool list lacks`);
  }
  const text = normalize(skill);
  for (const r of rows) {
    for (const [column, cell] of [['Built on', r.builtOn], ['Agents, through MCP', r.mcp], ['Extensions, through the API', r.api], ['Never', r.never]] as const) {
      const n = normalize(cell);
      if (n.split(' ').length >= CARRIED_WORDS && text.includes(n)) out.push(`the skill: carries the ${r.block} row's ${column} cell: "${cell}"`);
    }
  }
  const front = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(skill);
  const prose = front ? `${front[1]!.replace(/^[ \t]*[\w-]+[ \t]*:/gm, '')}\n${skill.slice(front[0].length)}` : skill;
  for (const t of tools) {
    for (const p of propertyNames(t.inputSchema)) {
      const esc = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const asCode = new RegExp('`' + esc + '`|\\b' + esc + '\\s*[:=]|"' + esc + '"');
      const bare = /[_A-Z0-9]/.test(p) && new RegExp(`\\b${esc}\\b`).test(prose);
      if (asCode.test(prose) || bare) out.push(`the skill: names ${t.name}'s parameter ${p}`);
    }
  }
  return out;
}

test('#26.281a87e3 the full tool list holds nothing that can answer, decide or overrule, and no tool answers, decides or overrules whatever it is sent', async () => {
  const { tools, agent, hub, open, decided } = await setUp();
  holdsFullList(tools);
  expect(answeringTools(tools), 'no listed tool is named for answering, deciding or overruling, or takes a field that carries one').toEqual([]);
  const planted: Tool[] = [
    { name: 'deep_overrule', inputSchema: { type: 'object', properties: { ask: { type: 'string' } } } },
    { name: 'deep_note', inputSchema: { type: 'object', properties: { ask: { type: 'string' }, answer: { type: 'string' } } } },
  ];
  expect(answeringTools([...tools, ...planted]).filter((l) => /^deep_(overrule|note):/.test(l)), 'a planted tool named for overruling, and one taking an answer, are each reported').toHaveLength(2);

  const before = new Set((await events(hub)).filter((e) => ANSWERED.has(e.kind)).map((e) => e.id));
  await Promise.all(tools.flatMap((t) => [open, decided].map((handle) => pending(callTool(agent, t.name, sampleArgs(t.inputSchema, handle), 30_000)))));
  const after = (await events(hub)).filter((e) => ANSWERED.has(e.kind) && !before.has(e.id));
  expect(after.map((e: Ev) => `${e.kind} ${e.subject ?? ''} ${JSON.stringify(e.data).slice(0, 200)}`), `calling every tool with ${open} and ${decided} in every field answers, decides and overrules nothing`).toEqual([]);
}, 120_000);

test('#26.e335d28b every tool in the full list is one the design allowlists, an unlisted one is refused, and none takes free-form shell input', async () => {
  const { tools, agent, hub, tmp } = await setUp();
  holdsFullList(tools);
  const allowed = designTools();
  expect(new Set(tools.map((t) => t.name)).size, 'no tool is listed twice').toBe(tools.length);
  expect(unlistedOrShell(tools, allowed), `every listed tool is one the design's MCP tools row names (${[...allowed].join(', ')}) and none takes a shell command field`).toEqual([]);
  const planted: Tool[] = [
    { name: 'deep_shell', inputSchema: { type: 'object', properties: { note: { type: 'string' } } } },
    { name: 'deep_status', inputSchema: { type: 'object', properties: { command: { type: 'string' } } } },
  ];
  expect(unlistedOrShell(planted, allowed), 'a planted unlisted tool and a planted shell field are each reported').toHaveLength(2);

  const count = (await events(hub)).length;
  const fake = 'ask:01K74FKZVK8Q2X5R7M3N9P4T6W';
  for (const name of ['deep_shell', 'deep_answer', 'ask.answer']) {
    const o = await callTool(agent, name, { command: 'true', ask: fake, option: 'blue' });
    expect(o.isError, `tools/call of the unlisted ${name} is refused: ${JSON.stringify(o.reply).slice(0, 800)}`).toBe(true);
  }
  const { conn } = await Conn.open(hub.socket, { hello: 'mcp', parent: { pid: agent.pid, start: agent.start() } });
  const raw = await conn.call('mcp.call', { tool: 'deep_shell', arguments: { command: 'true', ask: fake } });
  conn.close();
  expect(raw.error, `mcp.call of the unlisted deep_shell on the hub's socket is refused: ${JSON.stringify(raw)}`).toBeDefined();
  const acted = (await events(hub)).slice(count).filter((e) => ANSWERED.has(e.kind) || ['claim.made', 'run.started', 'evidence.stored', 'open_item.opened'].includes(e.kind));
  expect(acted.map((e) => `${e.kind} ${e.id}`), 'the unlisted calls did nothing: no claim, answer, decision, run, evidence or open item').toEqual([]);

  const marker = join(tmp, `ran-${word()}`);
  const payload = `$(touch ${marker}) ; touch ${marker} \`touch ${marker}\` | touch ${marker} && touch ${marker}`;
  await Promise.all(tools.map((t) => pending(callTool(agent, t.name, sampleArgs(t.inputSchema, payload), 30_000))));
  expect(existsSync(marker), `a shell payload in every field of every tool (${tools.map((t) => t.name).join(', ')}) ran nothing`).toBe(false);
}, 120_000);

test('#26.done-when every tool\'s published input schema in the full list passes strict validation', async () => {
  const { tools } = await setUp();
  const planted: [string, Line][] = [
    ['anyOf', { type: 'object', properties: { a: { anyOf: [{ type: 'string' }, { type: 'integer' }] } }, required: ['a'], additionalProperties: false }],
    ['an open object', { type: 'object', properties: { a: { type: 'string' } }, required: ['a'] }],
    ['an optional field', { type: 'object', properties: { a: { type: 'string' } }, required: [], additionalProperties: false }],
    ['a map', { type: 'object', properties: {}, required: [], additionalProperties: { type: 'string' } }],
    ['$ref', { type: 'object', properties: { a: { $ref: '#/$defs/a' } }, required: ['a'], additionalProperties: false, $defs: { a: { type: 'string' } } }],
    ['a length', { type: 'object', properties: { a: { type: 'string', maxLength: 10 } }, required: ['a'], additionalProperties: false }],
    ['a format', { type: 'object', properties: { a: { type: 'string', format: 'ulid' } }, required: ['a'], additionalProperties: false }],
    ['a range', { type: 'object', properties: { a: { type: 'integer', minimum: 0 } }, required: ['a'], additionalProperties: false }],
    ['a root union', { anyOf: [{ type: 'object', properties: {}, required: [], additionalProperties: false }] }],
  ];
  for (const [what, schema] of planted) expect(strictProblems(what, schema).length, `the strict check refuses ${what}`).toBeGreaterThan(0);
  expect(strictProblems('clean', { type: 'object', properties: { a: { type: ['string', 'null'] }, b: { type: 'array', items: { type: 'string', enum: ['x', 'y'] } } }, required: ['a', 'b'], additionalProperties: false }), 'the strict check takes a clean schema').toEqual([]);

  holdsFullList(tools);
  expect(tools.flatMap((t) => strictProblems(t.name, t.inputSchema)), 'every tool\'s input schema is in the strict subset').toEqual([]);
}, 120_000);

test('#26.2d751e6d every tool description carries its Building blocks rows\' Never cells, and a drifted table is reported against each', async () => {
  const { tools } = await setUp();
  const rows = buildingBlocks();
  expect(rows.length, 'BLOCKED unless the Building blocks table reads').toBeGreaterThan(20);
  holdsFullList(tools);
  expect(descriptionDrift(rows, tools), 'each listed tool is given to agents by a row of the table and its description carries each such row\'s Never cell').toEqual([]);
  const changed = rows.map((r) => ({ ...r, never: `${r.never}, or anything drifted` }));
  const reported = descriptionDrift(changed, tools);
  for (const t of tools) expect(reported.some((line) => line.startsWith(`${t.name}:`)), `a drifted table is reported against ${t.name}'s description`).toBe(true);
  expect(descriptionDrift(rows, [...tools, { name: 'deep_frobnicate', description: 'frobnicates', inputSchema: { type: 'object', properties: {} } }]), 'a tool no row gives agents is reported').toContain('deep_frobnicate: no row of the Building blocks table gives it to agents');
}, 120_000);

test('#26.2d751e6d the core skill names only tools the table gives agents and the full list holds, carries no cell of the table, names no parameter, and each drift is reported', async () => {
  const { tools } = await setUp();
  const rows = buildingBlocks();
  expect(rows.length, 'BLOCKED unless the Building blocks table reads').toBeGreaterThan(20);
  holdsFullList(tools);
  expect(existsSync(SKILL), `the skill is at ${SKILL}`).toBe(true);
  const skill = readFileSync(SKILL, 'utf8');
  expect(skillDrift(rows, tools, skill), 'the skill follows the Building blocks table and the full tool list').toEqual([]);

  expect(skillDrift(rows, tools, skill.replace(TOOL_NAME, 'the tool')), 'a skill that names no tool is not reported, since it need not name every tool').toEqual([]);
  expect(skillDrift(rows, tools, `${skill}\nUse deep_frobnicate to finish.\n`), 'a skill naming a tool the table and the list lack is reported').toEqual(expect.arrayContaining([
    'the skill: names deep_frobnicate, which no row of the Building blocks table gives agents',
    'the skill: names deep_frobnicate, which the full tool list lacks',
  ]));
  const row = rowsNaming(rows, 'deep_claim')[0]!;
  expect(skillDrift(rows, tools, `${skill}\n${row.never}.\n`), `a skill carrying the ${row.block} row's Never cell is reported`).toContain(`the skill: carries the ${row.block} row's Never cell: "${row.never}"`);

  const tool = tools.find((t) => [...propertyNames(t.inputSchema)].some((p) => /^[a-z]+$/.test(p)));
  expect(tool, 'BLOCKED unless a listed tool takes a lower-case parameter').toBeDefined();
  const param = [...propertyNames(tool!.inputSchema)].find((p) => /^[a-z]+$/.test(p))!;
  const named = `the skill: names ${tool!.name}'s parameter ${param}`;
  expect(skillDrift(rows, tools, `${skill}\nPass \`${param}\` to it.\n`), `a body naming \`${param}\` is reported`).toContain(named);
  const withKey = skill.startsWith('---\n') ? skill.replace('---\n', `---\n${param}: deepbuild\n`) : `---\n${param}: deepbuild\n---\n${skill}`;
  expect(skillDrift(rows, tools, withKey), `a frontmatter key "${param}:" alone is not reported`).toEqual([]);
}, 120_000);
