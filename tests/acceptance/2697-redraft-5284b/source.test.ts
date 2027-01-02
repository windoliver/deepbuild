import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import {
  REPO, SKILL, TIMEOUT, baseChecks, buildShow, checkoutCopy, clonedTarget, generatedSkill, guideFailures, guideName, guideText, isObject, none,
  normalize, runGenerator, sameFailures, show, toolsOf, useCleanup, useShow, type Check, type JsonObject,
} from '../2697/helpers.ts';
import { agentWorld, buildingBlocks, cleanup as stopAgentWorlds, drift, listTools, propertyNames, REQUIRED_TOOLS, type Block, type Tool } from '../26/helpers.ts';

const TAG = '#2697.09d255e9 AC3';

const bin = useShow();
useCleanup();
afterAll(stopAgentWorlds, 30_000);

const ADDED: Check & { defaults: JsonObject } = {
  name: 'reveal_hold',
  defaults: { min: 1.5 },
  description: 'After a shot that reveals the subject, the next shot holds at least min seconds before it cuts (added by the #2697 acceptance test).',
  threshold: 'min 1.5 s after a reveal',
  fix: 'Hold the shot after the reveal for at least 1.5 s, or cut the reveal later.',
};

const TABLE_CELLS_THE_SKILL_NEED_NOT_CARRY = /^the skill: (lacks the block |lacks the .+ row's Never cell: |doesn't name the live tool )/;

const toolsTheTableGivesAgents = (rows: readonly Block[]): Set<string> =>
  new Set(rows.flatMap((r) => [...r.mcp.matchAll(/`(deep_[a-z_]*[a-z])`/g)].map((m) => m[1]!)));

function driftFromTableAndFullList(rows: readonly Block[], tools: readonly Tool[], skill: string): string[] {
  const given = toolsTheTableGivesAgents(rows);
  return [
    ...drift(rows, tools, skill).filter((line) => !TABLE_CELLS_THE_SKILL_NEED_NOT_CARRY.test(line)),
    ...toolsOf(skill).filter((t) => !given.has(t)).map((t) => `the skill: names ${t}, which no row of the Building blocks table gives agents`),
  ];
}

it(`${TAG} a check added to craft.json shows in the guide, with its description, threshold and fix, and the skill is unchanged`, () => {
  const b = bin();
  const skill = readFileSync(SKILL, 'utf8');
  const named = guideName(b, skill);
  expect(named.failure, 'the skill\'s craft line names the guide deep_kinds serves').toBeUndefined();
  const before = guideText(b, named.name!);
  expect(before.failure, `deep_kinds read guide: ${named.name}`).toBeUndefined();
  expect(normalize(before.text).includes(normalize(ADDED.description)), 'the checkout\'s guide doesn\'t already hold the added check').toBe(false);

  const copy = checkoutCopy();
  const craftFile = join(copy, 'crates/deep-canvas/src/craft.json');
  const craft = JSON.parse(readFileSync(craftFile, 'utf8')) as JsonObject;
  expect(Array.isArray(craft['checks']), `craft.json holds a list of checks: ${show(craft, 300)}`).toBe(true);
  (craft['checks'] as JsonObject[]).push({ name: ADDED.name, defaults: ADDED.defaults, description: ADDED.description, threshold: ADDED.threshold, fix: ADDED.fix });
  writeFileSync(craftFile, `${JSON.stringify(craft, null, 2)}\n`);
  expect(runGenerator(copy), 'the skill\'s generator runs in the copy').toBeUndefined();
  none(sameFailures(skill, readFileSync(join(copy, 'skills/deepbuild/SKILL.md'), 'utf8'), 'the checkout\'s skill and the copy\'s, regenerated with a check added to craft.json,'), 'a check added to craft.json needs no edit to the skill');

  const gallery = join(copy, 'crates/deep-show/gallery');
  let index: unknown;
  try { index = JSON.parse(readFileSync(join(gallery, 'gallery.json'), 'utf8')); } catch { index = undefined; }
  const entry = isObject(index) && Array.isArray(index['guides']) ? index['guides'].filter(isObject).find((g) => g['name'] === named.name) : undefined;
  let file = '';
  try { file = typeof entry?.['file'] === 'string' ? readFileSync(join(gallery, entry['file']), 'utf8') : ''; } catch { file = ''; }
  let guide: { text: string; failure?: string };
  if (normalize(file).includes(normalize(ADDED.description))) {
    console.log(`the generator wrote the guide into the copy's gallery (${String(entry!['file'])}): read from that folder`);
    const again = guideName(b, readFileSync(join(copy, 'skills/deepbuild/SKILL.md'), 'utf8'), gallery);
    expect(again.failure, 'the copy\'s skill names the guide its gallery serves').toBeUndefined();
    guide = guideText(b, again.name!, gallery);
  } else {
    console.log('the copy\'s gallery holds no guide with the added check: deep-show is built in the copy');
    const built = buildShow(copy, { CARGO_TARGET_DIR: clonedTarget(copy) });
    expect(built.error, 'deep-show builds in the copy').toBe('');
    const again = guideName(built.bin, readFileSync(join(copy, 'skills/deepbuild/SKILL.md'), 'utf8'));
    expect(again.failure, 'the copy\'s skill names the guide its deep-show serves').toBeUndefined();
    guide = guideText(built.bin, again.name!);
  }
  expect(guide.failure, 'deep_kinds reads the copy\'s guide').toBeUndefined();
  none(guideFailures(guide.text, [ADDED, ...baseChecks()]), `the copy's guide, with ${ADDED.name} added to craft.json`);
}, 3 * TIMEOUT);

it(`${TAG} the skill is what its generator gives, its craft line names the guide, and it and every tool description agree with the Building blocks table and the full tool list`, async () => {
  const b = bin();
  const skill = readFileSync(SKILL, 'utf8');
  const named = guideName(b, skill);
  expect(named.failure, 'the skill\'s craft line names the guide deep_kinds serves').toBeUndefined();
  const generated = generatedSkill(REPO);
  expect(generated.failure, 'scripts/skill.mjs generates the skill').toBeUndefined();
  none(sameFailures(generated.text, skill, 'the generated skill and skills/deepbuild/SKILL.md'), 'the checkout\'s skill is its generator\'s, byte for byte');

  const rows = buildingBlocks();
  expect(rows.length, 'BLOCKED unless the Building blocks table reads').toBeGreaterThan(20);
  const world = await agentWorld();
  const tools = await listTools(world.agent);
  expect(tools.map((t) => t.name), 'the full tool list holds #26\'s tools').toEqual(expect.arrayContaining(REQUIRED_TOOLS));
  none(driftFromTableAndFullList(rows, tools, skill), 'the skill and the tool descriptions against the Building blocks table and the full tool list');

  const changed = rows.map((r) => ({ ...r, never: `${r.never}, or anything drifted` }));
  const reported = driftFromTableAndFullList(changed, tools, skill);
  for (const t of tools) {
    expect(reported.some((line) => line.startsWith(`${t.name}: its description lacks`)), `a drifted table is reported against ${t.name}'s description`).toBe(true);
  }
  expect(driftFromTableAndFullList(rows, tools, `${skill}\nUse deep_frobnicate to finish.\n`), 'a skill naming a tool neither the table gives agents nor the full list holds is reported').toEqual(expect.arrayContaining([
    'the skill: names deep_frobnicate, which the live tool list lacks',
    'the skill: names deep_frobnicate, which no row of the Building blocks table gives agents',
  ]));
  const tool = tools.find((t) => [...propertyNames(t.inputSchema)].some((p) => /^[a-z]+$/.test(p)));
  expect(tool, 'BLOCKED unless a live tool takes a lower-case parameter').toBeDefined();
  const param = [...propertyNames(tool!.inputSchema)].find((p) => /^[a-z]+$/.test(p))!;
  expect(driftFromTableAndFullList(rows, tools, `${skill}\nPass \`${param}\` to it.\n`), `a skill naming \`${param}\` is reported`).toContain(`the skill: names ${tool!.name}'s parameter ${param}`);
}, TIMEOUT);
