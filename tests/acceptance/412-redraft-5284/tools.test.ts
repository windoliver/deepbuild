import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validate } from '@deepbuild/contracts';
import { describe, expect, it } from 'vitest';
import {
  CORE, FULL, REPO, SAYS_NOT_PROVEN, SKILL, allEntries, arr, errorOf, failsNaming, isObject, kinds, listAll, none, obj, propertyNames, run, scenario, show,
  skillFailures, str, strictProblems, tempDir, toolList, toolListFailures, useBuilds, useEvidence, useTempDirs, type JsonObject, type Tool,
} from '../412/helpers.ts';

useTempDirs();
const builds = useBuilds([CORE, FULL]);
const evidence = useEvidence();

let tools: Tool[] | undefined;
const fullToolList = (): Tool[] => (tools ??= toolList());
function fullToolListWithDeepKinds(): Tool[] {
  const t = fullToolList();
  expect(t.map((x) => x.name), 'deep mcp lists deep_kinds to a client outside the lean start list').toContain('deep_kinds');
  return t;
}

describe('AC2 every new tool says what its result does not prove, its errors share one shape, and its schemas pass the strict validators', () => {
  it('#412.75a98e00 AC2 deep_kinds, the tool #412 adds, is in the full tool list and its description says what its result does not prove', () => {
    const t = fullToolListWithDeepKinds();
    expect(t.find((x) => x.name === 'deep_kinds')!.description, 'deep_kinds\' description says what its result does not prove').toMatch(SAYS_NOT_PROVEN);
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
    const t = fullToolListWithDeepKinds();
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
  it('#412.252096c0 AC3 checked against the full tool list: deep_kinds beside the others, and none of them runs code, drives a live editor or app, answers, decides or overrules', () => {
    none(toolListFailures(fullToolListWithDeepKinds()), 'the tool list');
  }, 1_800_000);

  it('#412.252096c0 AC3 the same check fails a tool list that adds deep_render, a deep_kinds that takes code, a live editor driver or an answering tool, naming each', () => {
    const t = fullToolListWithDeepKinds();
    const object = (properties: JsonObject): JsonObject => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
    const stub = (name: string, properties: JsonObject = {}): Tool => ({ name, description: 'A planted tool.', inputSchema: object(properties) });
    failsNaming(toolListFailures([...t, stub('deep_render')]), ['deep_render'], 'a list with deep_render');
    const kindsWithCode = t.map((x) => (x.name === 'deep_kinds' ? { ...x, inputSchema: object({ ...((x.inputSchema['properties'] ?? {}) as JsonObject), code: { type: 'string' } }) } : x));
    failsNaming(toolListFailures(kindsWithCode), ['deep_kinds'], 'deep_kinds taking code');
    failsNaming(toolListFailures([...t, stub('deep_live_editor')]), ['deep_live_editor'], 'a live editor driver');
    failsNaming(toolListFailures([...t, stub('deep_answer', { ask: { type: 'string' }, option: { type: 'string' } })]), ['deep_answer'], 'an answering tool');
  }, 1_800_000);
});

interface Generated { skill: string; descriptions: Record<string, string>; guides: Record<string, { title: string; text: string }> }
function skillScriptOutput(): Generated {
  const script = join(REPO, 'scripts/skill.mjs');
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `import { generate } from ${JSON.stringify(script)}; process.stdout.write(JSON.stringify(generate()));`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  expect(r.status, `scripts/skill.mjs generates: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  return JSON.parse(r.stdout) as Generated;
}
function canvasGuideAsDeepMcpServesIt(): string {
  const cli = join(REPO, 'packages/cli/dist/main.js');
  expect(existsSync(cli), `the CLI is built at ${cli} (npm run build --workspaces)`).toBe(true);
  const home = tempDir('home');
  const lines = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-412', version: '0' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'resources/read', params: { uri: 'deep://guides/canvas' } },
  ];
  const r = spawnSync(process.execPath, [cli, 'mcp'], { cwd: home, env: { ...process.env, HOME: home }, input: `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`, encoding: 'utf8', timeout: 60_000, killSignal: 'SIGKILL' });
  const replies = (r.stdout ?? '').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l) as JsonObject; } catch { return {}; } });
  const read = replies.find((m) => m['id'] === 2);
  const result = isObject(read?.['result']) ? read['result'] : {};
  const contents = arr(result['contents'], `deep mcp's read of deep://guides/canvas (stdout ${(r.stdout ?? '').slice(0, 800)}; stderr ${(r.stderr ?? '').slice(-800)})`);
  return str(obj(contents[0], 'the canvas guide\'s first content')['text'], 'the canvas guide\'s text');
}
const ORDER_FAILURE = /^(the working order|deep_open_item):/;
const workingOrderFailures = (text: string, t: readonly Tool[]): string[] => skillFailures(text, t, new Set()).filter((f) => ORDER_FAILURE.test(f));
const namingFailures = (skill: string, t: readonly Tool[], listed: ReadonlySet<string>): string[] => skillFailures(skill, t, listed).filter((f) => !ORDER_FAILURE.test(f));
const NAMES_CANVAS_GUIDE = /deep:\/\/guides\/canvas\b|guide `canvas`|`canvas` guide/;
function namesDeepKindsListsOnFullBuild(): Set<string> {
  const l = listAll(builds.bin(FULL), evidence());
  return new Set([...allEntries(l).map((e) => e.name), ...l.listed.map((x) => x.name), ...l.interfaces.map((i) => String(i['name']))]);
}

describe('AC6 the generated skill, with the canvas guide it names, states the canvas working order and names deep_open_item for a missing kind or field', () => {
  it('#412.1ae06fb4 AC6 the skill is the one scripts/skill.mjs generates and names the canvas guide, and that guide, as deep mcp serves it, states the working order, names deep_open_item for a missing kind or field and is the one the script generates', () => {
    const t = fullToolListWithDeepKinds();
    const guide = canvasGuideAsDeepMcpServesIt();
    none(workingOrderFailures(guide, t), 'deep://guides/canvas');
    const sentence = guide.split(/(?<=[.!?])\s+/).find((s) => /deep_open_item/.test(s));
    failsNaming(workingOrderFailures(guide.replace(sentence ?? '', ''), t), ['deep_open_item'], 'a canvas guide without its deep_open_item sentence');
    const made = skillScriptOutput();
    expect(guide, 'deep://guides/canvas is the canvas guide scripts/skill.mjs generates').toBe(made.guides['canvas']?.text);
    const skill = readFileSync(SKILL, 'utf8');
    expect(skill, 'skills/deepbuild/SKILL.md is what scripts/skill.mjs generates').toBe(made.skill);
    expect(skill, 'the skill names the canvas guide, which holds the canvas working order').toMatch(NAMES_CANVAS_GUIDE);
    expect(made.descriptions['deep_kinds'], 'scripts/skill.mjs generates deep_kinds\' description').toBe(t.find((x) => x.name === 'deep_kinds')!.description);
  }, 1_800_000);

  it('#412.1ae06fb4 AC6 the skill names no tool parameter or unlisted kind, and the check fails a skill that names a deep_kinds parameter or a kind deep_kinds doesn\'t list, naming each', () => {
    const skill = readFileSync(SKILL, 'utf8');
    const t = fullToolListWithDeepKinds();
    const names = namesDeepKindsListsOnFullBuild();
    none(namingFailures(skill, t, names), 'the generated skill');
    const param = [...propertyNames(t.find((x) => x.name === 'deep_kinds')!.inputSchema)][0];
    expect(param, 'deep_kinds takes a parameter').toBeDefined();
    failsNaming(namingFailures(`${skill}\nPass \`${param}\` to deep_kinds.\n`, t, names), [param!], 'a skill naming a deep_kinds parameter');
    failsNaming(namingFailures(`${skill}\nStart from circel@1 for a ring.\n`, t, names), ['circel@1'], 'a skill naming a kind deep_kinds doesn\'t list');
  }, 1_800_000);
});
