import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validate } from '@deepbuild/contracts';
import { describe, expect, it } from 'vitest';
import {
  CORE, FULL, REPO, SAYS_NOT_PROVEN, SKILL, allEntries, arr, baseToolNames, errorOf, failsNaming, kinds, listAll, none, obj, propertyNames, run, scenario, show,
  skillFailures, str, strictProblems, tempDir, toolList, toolListFailures, useBuilds, useEvidence, useTempDirs, type JsonObject, type Tool,
} from '../412/helpers.ts';

useTempDirs();
const builds = useBuilds([CORE, FULL]);
const evidence = useEvidence();

let tools: Tool[] | undefined;
const fullToolListOfAPlainClient = (): Tool[] => (tools ??= toolList());
function toolsListingDeepKinds(): Tool[] {
  const t = fullToolListOfAPlainClient();
  expect(t.map((x) => x.name), 'deep mcp lists deep_kinds to a client that names no re-reading client').toContain('deep_kinds');
  return t;
}

describe('AC2 every new tool says what its result does not prove, its errors share one shape, and its schemas pass the strict validators', () => {
  it('#412.75a98e00 AC2 every tool the merge base didn\'t list, deep_kinds among them, says what its result does not prove', () => {
    const t = toolsListingDeepKinds();
    const base = baseToolNames();
    const fresh = t.filter((x) => !base.includes(x.name));
    expect(fresh.map((x) => x.name), 'deep_kinds is a new tool').toContain('deep_kinds');
    for (const x of fresh) expect(x.description, `${x.name}'s description says what its result does not prove`).toMatch(SAYS_NOT_PROVEN);
  }, 1_800_000);

  it('#412.75a98e00 AC2 every published input schema is in the strict subset, and the check refuses each pattern a strict validator refuses', () => {
    const planted: [string, JsonObject][] = [
      ['anyOf', { type: 'object', properties: { a: { anyOf: [{ type: 'string' }, { type: 'integer' }] } }, required: ['a'], additionalProperties: false }],
      ['an open object', { type: 'object', properties: { a: { type: 'string' } }, required: ['a'] }],
      ['an optional field', { type: 'object', properties: { a: { type: 'string' } }, required: [], additionalProperties: false }],
      ['a map', { type: 'object', properties: {}, required: [], additionalProperties: { type: 'string' } }],
      ['a length', { type: 'object', properties: { a: { type: 'string', maxLength: 10 } }, required: ['a'], additionalProperties: false }],
      ['a range', { type: 'object', properties: { a: { type: 'integer', minimum: 0 } }, required: ['a'], additionalProperties: false }],
    ];
    for (const [what, schema] of planted) expect(strictProblems(what, schema).length, `the strict check refuses ${what}`).toBeGreaterThan(0);
    expect(strictProblems('clean', { type: 'object', properties: { a: { type: ['string', 'null'] } }, required: ['a'], additionalProperties: false }), 'the strict check takes a clean schema').toEqual([]);
    const t = toolsListingDeepKinds();
    expect(t.flatMap((x) => strictProblems(x.name, x.inputSchema)), 'every tool\'s input schema is in the strict subset').toEqual([]);
  }, 1_800_000);

  it('#412.75a98e00 AC2 every deep_kinds refusal is error@2, at the path of the value it refused', () => {
    const missing = '0'.repeat(64);
    const calls = [kinds('frobnicate'), kinds('list', { bogus: 1 }), kinds('word', {}), kinds('read', { example: missing })];
    const replies = run(builds.bin(CORE), scenario(evidence(), calls));
    const errors = replies.map((r, i) => {
      const e = errorOf(r);
      expect(e, `call ${show(calls[i]!)} is refused with {"error": error@2}: ${show(r)}`).toBeDefined();
      const checked = validate('error@2', e);
      expect(checked.ok ? [] : checked.issues.map((x) => `${x.path}: ${x.code}`), `the refusal of ${show(calls[i]!)} matches error@2: ${show(e)}`).toEqual([]);
      return e!;
    });
    expect(String(errors[0]!['path']), 'an unknown op is refused at op').toMatch(/op$/);
    expect(String(errors[1]!['path']), 'an unlisted field is refused at its path').toMatch(/bogus$/);
    expect(String(errors[2]!['path']), 'a missing word is refused at word').toMatch(/word$/);
    expect(String(errors[3]!['actual']), 'an example nothing holds is refused naming its hash').toContain(missing);
  }, 1_800_000);
});

describe('AC3 no tool runs an agent\'s code outside the sandbox, drives a live editor or your app, or can answer, decide or overrule', () => {
  it('#412.252096c0 AC3 checked against the full tool list a plain client reads: deep_kinds beside the others, and none of them runs code, drives a live editor or app, answers, decides or overrules', () => {
    const t = toolsListingDeepKinds();
    none(toolListFailures(t), 'the tool list');
  }, 1_800_000);

  it('#412.252096c0 AC3 the same check fails a tool list that adds deep_render, a deep_kinds that takes code, a live editor driver or an answering tool, naming each', () => {
    const t = toolsListingDeepKinds();
    const object = (properties: JsonObject): JsonObject => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
    const stub = (name: string, properties: JsonObject = {}): Tool => ({ name, description: 'A planted tool.', inputSchema: object(properties) });
    failsNaming(toolListFailures([...t, stub('deep_render')]), ['deep_render'], 'a list with deep_render');
    const kindsWithCode = t.map((x) => (x.name === 'deep_kinds' ? { ...x, inputSchema: object({ ...((x.inputSchema['properties'] ?? {}) as JsonObject), code: { type: 'string' } }) } : x));
    failsNaming(toolListFailures(kindsWithCode), ['deep_kinds'], 'deep_kinds taking code');
    failsNaming(toolListFailures([...t, stub('deep_live_editor')]), ['deep_live_editor'], 'a live editor driver');
    failsNaming(toolListFailures([...t, stub('deep_answer', { ask: { type: 'string' }, option: { type: 'string' } })]), ['deep_answer'], 'an answering tool');
  }, 1_800_000);
});

const CANVAS_GUIDE = 'deep://guides/canvas';

function skillScriptOutput(): { skill: string; descriptions: Record<string, string> } {
  const script = join(REPO, 'scripts/skill.mjs');
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `import { generate } from ${JSON.stringify(script)}; process.stdout.write(JSON.stringify(generate()));`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  expect(r.status, `scripts/skill.mjs generates: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  return JSON.parse(r.stdout) as { skill: string; descriptions: Record<string, string> };
}
function namesDeepKindsListsOnFullBuild(): Set<string> {
  const l = listAll(builds.bin(FULL), evidence());
  return new Set([...allEntries(l).map((e) => e.name), ...l.listed.map((x) => x.name), ...l.interfaces.map((i) => String(i['name']))]);
}
function readFromDeepMcp(uri: string): string {
  const cli = join(REPO, 'packages/cli/dist/main.js');
  const home = tempDir('home');
  const lines = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-412', version: '0' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'resources/read', params: { uri } },
  ];
  const r = spawnSync(process.execPath, [cli, 'mcp'], { cwd: home, env: { ...process.env, HOME: home }, input: `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`, encoding: 'utf8', timeout: 60_000, killSignal: 'SIGKILL' });
  const replies = (r.stdout ?? '').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l) as JsonObject; } catch { return {}; } });
  const read = replies.find((m) => m['id'] === 2);
  const result = obj(read?.['result'],`deep mcp serves ${uri} (reply ${show(read)}; stderr ${(r.stderr ?? '').slice(-800)})`);
  return str(obj(arr(result['contents'], `${uri}'s contents`)[0], `${uri}'s first content`)['text'], `${uri}'s text`);
}
const namingFailures = (skill: string, t: readonly Tool[], names: ReadonlySet<string>): string[] =>
  skillFailures(skill, t, names).filter((f) => !f.startsWith('the working order:') && !f.startsWith('deep_open_item:'));
const workingOrderFailures = (text: string): string[] =>
  skillFailures(text, [], new Set()).filter((f) => f.startsWith('the working order:') || f.startsWith('deep_open_item:'));

describe('AC6 the generated skill and the canvas guide it names state the canvas working order and name deep_open_item for a missing kind or field', () => {
  it('#412.1ae06fb4 AC6 the skill is the one scripts/skill.mjs generates and names no tool parameter or unlisted kind, and the check fails a skill that names either, naming each', () => {
    const skill = readFileSync(SKILL, 'utf8');
    const made = skillScriptOutput();
    expect(skill, 'skills/deepbuild/SKILL.md is what scripts/skill.mjs generates').toBe(made.skill);
    const t = toolsListingDeepKinds();
    expect(made.descriptions['deep_kinds'], 'scripts/skill.mjs generates deep_kinds\' description').toBe(t.find((x) => x.name === 'deep_kinds')!.description);
    const names = namesDeepKindsListsOnFullBuild();
    none(namingFailures(skill, t, names), 'the generated skill');
    const param = [...propertyNames(t.find((x) => x.name === 'deep_kinds')!.inputSchema)][0];
    expect(param, 'deep_kinds takes a parameter').toBeDefined();
    failsNaming(namingFailures(`${skill}\nPass \`${param}\` to deep_kinds.\n`, t, names), [param!], 'a skill naming a deep_kinds parameter');
    failsNaming(namingFailures(`${skill}\nStart from circel@1 for a ring.\n`, t, names), ['circel@1'], 'a skill naming a kind deep_kinds doesn\'t list');
  }, 1_800_000);

  it('#412.1ae06fb4 AC6 the skill names deep://guides/canvas, and that guide, read from deep mcp, states the canvas working order and names deep_open_item for a missing kind or field', () => {
    const skill = readFileSync(SKILL, 'utf8');
    expect(skill, `the skill names ${CANVAS_GUIDE}`).toContain(CANVAS_GUIDE);
    none(workingOrderFailures(readFromDeepMcp(CANVAS_GUIDE)), `${CANVAS_GUIDE} as deep mcp serves it`);
  }, 1_800_000);
});
