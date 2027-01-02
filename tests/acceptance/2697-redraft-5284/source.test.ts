import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  AC, REPO, SKILL, TIMEOUT, baseChecks, buildShow, candidateNames, checkoutCopy, clonedTarget, generatedSkill, guideFailures, guideText,
  kindsReplies, namesWord, none, normalize, runGenerator, sameFailures, show, useCleanup, useShow, type Check, type JsonObject,
} from '../2697/helpers.ts';
import {
  agentWorld, buildingBlocks, cleanup, listTools, normalize as tableText, propertyNames, rowsNaming, type Block, type Tool,
} from '../26/helpers.ts';

const bin = useShow();
useCleanup();
afterAll(cleanup, 60_000);

const ADDED: Check & { defaults: JsonObject } = {
  name: 'reveal_hold',
  defaults: { min: 1.5 },
  description: 'After a shot that reveals the subject, the next shot holds at least min seconds before it cuts (added by the #2697 redraft after #5284).',
  threshold: 'min 1.5 s after a reveal',
  fix: 'Hold the shot after the reveal for at least 1.5 s, or cut the reveal later.',
};

function craftGuideOf(b: string, skill: string, checks: readonly Check[], gallery?: string): { name?: string; text?: string; failure?: string } {
  const names = candidateNames(skill);
  const replies = kindsReplies(b, names.map((guide) => ({ call: 'deep_kinds', op: 'read', guide })), gallery);
  const tried: string[] = [];
  for (const [i, reply] of replies.entries()) {
    if (reply['error'] !== undefined || typeof reply['text'] !== 'string' || reply['text'] === '') continue;
    const read = guideText(b, names[i]!, gallery);
    if (read.failure) { tried.push(`${names[i]}: ${read.failure}`); continue; }
    const failures = guideFailures(read.text, checks);
    if (!failures.length) return { name: names[i]!, text: read.text };
    tried.push(`${names[i]}: ${failures.slice(0, 4).join('; ')}`);
  }
  return { failure: `no guide a craft line of the skill names states the ${checks.length} checks (${checks.map((c) => c.name).join(', ')}); guides served and what each lacks: ${show(tried, 3000)}` };
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function skillDrift(rows: readonly Block[], tools: readonly Tool[], skill: string): string[] {
  const out: string[] = [];
  const live = new Set(tools.map((t) => t.name));
  for (const t of tools) {
    const naming = rowsNaming(rows, t.name);
    if (!naming.length) out.push(`${t.name}: no row of the Building blocks table names it`);
    for (const r of naming) if (!tableText(t.description ?? '').includes(tableText(r.never))) out.push(`${t.name}: its description lacks the ${r.block} row's Never cell: "${r.never}"`);
  }
  for (const named of new Set(skill.match(/\bdeep_[a-z_]*[a-z]\b/g) ?? [])) {
    if (!rowsNaming(rows, named).length) out.push(`the skill: names ${named}, which no row of the Building blocks table gives agents`);
    if (!live.has(named)) out.push(`the skill: names ${named}, which the full tool list lacks`);
  }
  const front = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(skill);
  const prose = front ? `${front[1]!.replace(/^[ \t]*[\w-]+[ \t]*:/gm, '')}\n${skill.slice(front[0].length)}` : skill;
  for (const t of tools) {
    for (const p of propertyNames(t.inputSchema)) {
      const e = escape(p);
      const asCode = new RegExp('`' + e + '`|\\b' + e + '\\s*[:=]|"' + e + '"');
      const bare = /[_A-Z0-9]/.test(p) && new RegExp(`\\b${e}\\b`).test(prose);
      if (asCode.test(prose) || bare) out.push(`the skill: names ${t.name}'s parameter ${p}`);
    }
  }
  return out;
}

describe(`${AC.source} the craft guide and the skill's craft line come from craft.json alone, after the lean start list`, () => {
  it(`${AC.source} a check added to craft.json shows in the guide the skill's craft line names, with its description, threshold and fix, and the regenerated skill is byte for byte the checkout's`, () => {
    const b = bin();
    const skill = readFileSync(SKILL, 'utf8');
    const named = craftGuideOf(b, skill, baseChecks());
    expect(named.failure, 'the skill\'s craft line names the guide that states the sixteen checks').toBeUndefined();
    expect(normalize(named.text!).includes(normalize(ADDED.description)), 'the checkout\'s guide does not already hold the added check').toBe(false);

    const copy = checkoutCopy();
    const craftFile = join(copy, 'crates/deep-canvas/src/craft.json');
    const craft = JSON.parse(readFileSync(craftFile, 'utf8')) as JsonObject;
    expect(Array.isArray(craft['checks']), `craft.json holds a list of checks: ${show(craft, 300)}`).toBe(true);
    (craft['checks'] as JsonObject[]).push({ name: ADDED.name, defaults: ADDED.defaults, description: ADDED.description, threshold: ADDED.threshold, fix: ADDED.fix });
    writeFileSync(craftFile, `${JSON.stringify(craft, null, 2)}\n`);
    expect(runGenerator(copy), 'node scripts/skill.mjs runs in the copy').toBeUndefined();
    const copySkill = readFileSync(join(copy, 'skills/deepbuild/SKILL.md'), 'utf8');
    none(sameFailures(skill, copySkill, 'the checkout\'s skill and the copy\'s, regenerated with a check added to craft.json,'), 'a check added to craft.json needs no edit to the skill');

    const all = [ADDED, ...baseChecks()];
    const gallery = join(copy, 'crates/deep-show/gallery');
    const fromGallery = craftGuideOf(b, copySkill, all, gallery);
    let guide = fromGallery;
    if (guide.failure) {
      const built = buildShow(copy, { CARGO_TARGET_DIR: clonedTarget(copy) });
      expect(built.error, `the copy's gallery serves no guide with the added check (${fromGallery.failure}), so deep-show builds in the copy`).toBe('');
      guide = craftGuideOf(built.bin, copySkill, all);
    }
    expect(guide.failure, `the copy's guide, named by the copy's craft line, states ${ADDED.name} and the sixteen`).toBeUndefined();
    expect(guide.name, 'the copy\'s craft line names the same guide as the checkout\'s').toBe(named.name);
  }, 3 * TIMEOUT);

  it(`${AC.source} the skill is its generator's byte for byte, and the skill and the full tool list show no drift from the Building blocks table, a craft line naming a parameter or a tool the list lacks reported`, async () => {
    const b = bin();
    const skill = readFileSync(SKILL, 'utf8');
    const named = craftGuideOf(b, skill, baseChecks());
    expect(named.failure, 'the skill\'s craft line names the guide that states the sixteen checks').toBeUndefined();
    const generated = generatedSkill(REPO);
    expect(generated.failure, 'scripts/skill.mjs generates the skill').toBeUndefined();
    none(sameFailures(generated.text, skill, 'the generated skill and skills/deepbuild/SKILL.md'), 'the checkout\'s skill is its generator\'s, byte for byte');

    const world = await agentWorld();
    const tools = await listTools(world.agent);
    const rows = buildingBlocks();
    expect(rows.length, 'BLOCKED unless the Building blocks table reads').toBeGreaterThan(20);
    const kinds = tools.find((t) => t.name === 'deep_kinds');
    expect(kinds !== undefined && propertyNames(kinds.inputSchema).has('guide'), `BLOCKED unless a client that names no shipped agent gets the full list, deep_kinds taking guide: ${show(tools.map((t) => t.name))}`).toBe(true);
    none(skillDrift(rows, tools, skill), 'the skill and the full tool list against the Building blocks table');

    const line = skill.split('\n').find((l) => /craft/i.test(l) && namesWord(l, named.name!));
    expect(line, `the skill has a craft line naming ${named.name}`).toBeDefined();
    const withParameter = skill.replace(line!, `${line!} Pass \`guide\` with its name.`);
    expect(skillDrift(rows, tools, withParameter), 'a craft line naming deep_kinds\'s parameter guide is reported').toContain('the skill: names deep_kinds\'s parameter guide');
    expect(skillDrift(rows, tools, `${skill}\nUse deep_frobnicate to finish.\n`), 'a skill naming a tool the list lacks is reported').toContain('the skill: names deep_frobnicate, which the full tool list lacks');
    const drifted = skillDrift(rows.map((r) => ({ ...r, never: `${r.never}, or anything drifted` })), tools, skill);
    for (const t of tools.filter((tool) => rowsNaming(rows, tool.name).length)) {
      expect(drifted.some((l) => l.startsWith(`${t.name}:`)), `a drifted table is reported against ${t.name}'s description`).toBe(true);
    }
  }, TIMEOUT);
});
