import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import {
  buildingBlocks, cleanup, initialize, listTools, makeHome, makeWorktree, McpProcess, normalize, propertyNames, REQUIRED_TOOLS, rowsNaming, SKILL,
  startHub, type Block, type Tool,
} from '../26/helpers.ts';

afterAll(cleanup, 30_000);

let listed: Promise<Tool[]> | undefined;
const fullToolList = (): Promise<Tool[]> => (listed ??= (async () => {
  const { tmp, home } = makeHome();
  const wt = makeWorktree(join(tmp, 'work'));
  await startHub(home);
  const mcp = McpProcess.start(home, wt.path);
  await initialize(mcp);
  return listTools(mcp);
})());

function descriptionDrift(rows: readonly Block[], tools: readonly Tool[]): string[] {
  const out: string[] = [];
  for (const t of tools) {
    const naming = rowsNaming(rows, t.name);
    if (!naming.length) out.push(`${t.name}: no row of the Building blocks table names it`);
    for (const r of naming) {
      if (!normalize(t.description ?? '').includes(normalize(r.never))) out.push(`${t.name}: its description lacks the ${r.block} row's Never cell: "${r.never}"`);
    }
  }
  return out;
}

const toolNamesIn = (text: string): string[] => [...new Set([...text.matchAll(/\bdeep_[a-z_]*[a-z]\b/g)].map((m) => m[0]))];

function withoutFrontmatterKeys(skill: string): string {
  const front = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(skill);
  return front ? `${front[1]!.replace(/^[ \t]*[\w-]+[ \t]*:/gm, '')}\n${skill.slice(front[0].length)}` : skill;
}

function skillDrift(rows: readonly Block[], tools: readonly Tool[], skill: string): string[] {
  const out: string[] = [];
  const live = new Set(tools.map((t) => t.name));
  const named = toolNamesIn(skill);
  if (!named.some((n) => live.has(n) && rowsNaming(rows, n).length)) out.push('the skill: names no live tool the Building blocks table gives agents');
  for (const n of named) {
    if (!rowsNaming(rows, n).length) out.push(`the skill: names ${n}, which no row of the Building blocks table gives agents`);
    if (!live.has(n)) out.push(`the skill: names ${n}, which the live tool list lacks`);
  }
  const prose = withoutFrontmatterKeys(skill);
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

test('#26.2d751e6d every tool description in the full tool list carries the Never cell of each Building blocks row naming its tool, and a drifted table or description fails (redraft 5284)', async () => {
  const tools = await fullToolList();
  const rows = buildingBlocks();
  expect(rows.length, 'BLOCKED unless the Building blocks table reads').toBeGreaterThan(20);
  expect(tools.map((t) => t.name), 'a client that names itself acceptance-26 gets every tool, the issue\'s among them').toEqual(expect.arrayContaining(REQUIRED_TOOLS));
  expect(descriptionDrift(rows, tools), 'every tool description follows the Building blocks table').toEqual([]);

  const changed = rows.map((r) => ({ ...r, never: `${r.never}, or anything drifted` }));
  const reported = descriptionDrift(changed, tools);
  for (const t of tools) expect(reported.some((line) => line.startsWith(`${t.name}:`)), `a table whose Never cells changed is reported against ${t.name}`).toBe(true);

  const [first, ...rest] = tools;
  const planted = [{ ...first!, description: `${first!.name} helps. Its result does not prove anything.` }, ...rest];
  expect(descriptionDrift(rows, planted).some((line) => line.startsWith(`${first!.name}: its description lacks`)), `a description of ${first!.name} not written from the table is reported`).toBe(true);
}, 180_000);

test('#26.2d751e6d the core skill names only tools the Building blocks table gives agents and the full list holds, names no tool parameter, and a drifted table or skill fails (redraft 5284)', async () => {
  const tools = await fullToolList();
  const rows = buildingBlocks();
  expect(rows.length, 'BLOCKED unless the Building blocks table reads').toBeGreaterThan(20);
  expect(existsSync(SKILL), `the core skill is at ${SKILL}`).toBe(true);
  const skill = readFileSync(SKILL, 'utf8');
  expect(skillDrift(rows, tools, skill), 'the core skill follows the Building blocks table and the full tool list, and names no parameter').toEqual([]);

  const named = toolNamesIn(skill);
  const untooled = rows.map((r) => ({ ...r, mcp: r.mcp.replace(/`deep_[a-z_]*[a-z]`/g, '`gone`') }));
  const fromUntooled = skillDrift(untooled, tools, skill);
  for (const n of named) expect(fromUntooled, `a table that no longer gives agents ${n} is reported against the skill`).toContain(`the skill: names ${n}, which no row of the Building blocks table gives agents`);
  expect(skillDrift(rows, tools, `${skill}\nUse deep_frobnicate to finish.\n`), 'a skill naming a tool the list lacks is reported').toContain('the skill: names deep_frobnicate, which the live tool list lacks');
  expect(skillDrift(rows, tools, skill.replace(/\bdeep_[a-z_]*[a-z]\b/g, 'the tool')), 'a skill naming no tool from the table is reported').toContain('the skill: names no live tool the Building blocks table gives agents');

  const tool = tools.find((t) => [...propertyNames(t.inputSchema)].some((p) => /^[a-z]+$/.test(p)));
  expect(tool, 'BLOCKED unless a live tool takes a lower-case parameter').toBeDefined();
  const param = [...propertyNames(tool!.inputSchema)].find((p) => /^[a-z]+$/.test(p))!;
  const naming = `the skill: names ${tool!.name}'s parameter ${param}`;
  expect(skillDrift(rows, tools, `${skill}\nPass \`${param}\` to it.\n`), `a body naming \`${param}\` is reported`).toContain(naming);
  expect(skillDrift(rows, tools, `${skill}\n${param}: x\n`), `a body line "${param}: x" is reported`).toContain(naming);
  const withKey = skill.startsWith('---\n') ? skill.replace('---\n', `---\n${param}: deepbuild\n`) : `---\n${param}: deepbuild\n---\n${skill}`;
  expect(skillDrift(rows, tools, withKey), `a frontmatter key "${param}:" alone is not reported`).toEqual([]);
}, 180_000);
