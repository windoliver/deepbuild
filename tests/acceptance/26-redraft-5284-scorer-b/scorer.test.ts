import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import {
  cleanup, initialize, listTools, makeHome, makeWorktree, McpProcess, NODE, REPO, run, sha256, SKILL, startHub, type Line,
} from '../26/helpers.ts';

afterAll(cleanup, 30_000);

const SCORER = join(REPO, 'scripts/agent-eval.mjs');
const TEMPLATE = new URL('../26/fixtures/eval/run.json', import.meta.url);

let clean: Promise<{ dir: string; recording: Line }> | undefined;
const recordRunWithInstalledSkillAndLiveTools = () => (clean ??= (async () => {
  if (!existsSync(SKILL)) throw Error(`BLOCKED: no skill at ${SKILL}`);
  const { tmp, home } = makeHome();
  const wt = makeWorktree(join(tmp, 'work'));
  await startHub(home);
  const live = McpProcess.start(home, wt.path);
  await initialize(live);
  const tools = await listTools(live);
  const recording = JSON.parse(readFileSync(TEMPLATE, 'utf8')) as Line;
  recording.skill.text = readFileSync(SKILL, 'utf8');
  recording.tools = tools;
  return { dir: tmp, recording };
})());

const namesInText = (text: string, name: string) => new RegExp(`\\b${name}\\b`).test(text);

function lastLiveToolTheSkillNames(r: Line): string {
  const named = (r.tools as Line[]).map((t) => t.name as string).filter((name) => namesInText(r.skill.text, name));
  if (named.length === 0) throw Error('BLOCKED: the installed skill names no live tool, so no live tool can be taken from it or from the list');
  return named.at(-1)!;
}

let n = 0;
async function score(recording: Line): Promise<{ code: number | null; verdict: Line | undefined; stdout: string; stderr: string }> {
  const { dir } = await recordRunWithInstalledSkillAndLiveTools();
  const file = join(dir, `run-${++n}.json`);
  writeFileSync(file, JSON.stringify(recording, null, 2));
  const r = await run(NODE, [SCORER, 'score', file]);
  let verdict: Line | undefined;
  try { verdict = JSON.parse(r.stdout.trim().split('\n').at(-1) ?? '') as Line; } catch { verdict = undefined; }
  return { code: r.code, verdict, stdout: r.stdout, stderr: r.stderr };
}
const mutate = async (change: (r: Line) => void): Promise<Line> => {
  const r = structuredClone((await recordRunWithInstalledSkillAndLiveTools()).recording);
  change(r);
  return r;
};

test('#26.4c0cfacd the scorer passes a recorded run whose skill loaded and names only live tools, whose claims match the manifest on evidence delivered in that session', async () => {
  const r = await score((await recordRunWithInstalledSkillAndLiveTools()).recording);
  expect({ code: r.code, outcome: r.verdict?.outcome, reasons: r.verdict?.reasons }, `the clean recorded run scores PASS: ${r.stdout}${r.stderr}`).toEqual({ code: 0, outcome: 'PASS', reasons: [] });
}, 120_000);

test('#26.4c0cfacd the scorer passes a run whose skill leaves a live tool unnamed', async () => {
  const r = await score(await mutate((x) => {
    const name = lastLiveToolTheSkillNames(x);
    x.skill.text = (x.skill.text as string).replace(new RegExp(`\\b${name}\\b`, 'g'), 'that tool');
  }));
  expect({ code: r.code, outcome: r.verdict?.outcome, reasons: r.verdict?.reasons }, `a skill need not name every live tool: ${r.stdout}${r.stderr}`).toEqual({ code: 0, outcome: 'PASS', reasons: [] });
}, 120_000);

const MUTANTS: [string, string, (r: Line) => void][] = [
  ['a run whose skill didn\'t load', 'skill_not_loaded', (r) => { r.skill = { loaded: false, text: null }; }],
  ['a run whose skill names a tool the live list lacks', 'skill_tools_mismatch', (r) => { const name = lastLiveToolTheSkillNames(r); r.tools = (r.tools as Line[]).filter((t) => t.name !== name); }],
  ['a run whose skill names a tool that isn\'t live', 'skill_tools_mismatch', (r) => { r.skill.text = `${r.skill.text}\nFinish with deep_frobnicate.\n`; }],
  ['a claim citing evidence never delivered in that session', 'evidence_not_delivered', (r) => { r.answer.claims[0].evidence = `ev:${sha256('delivered in another session')}`; }],
  ['a claim whose value the manifest doesn\'t expect', 'claim_mismatch', (r) => { r.answer.claims[0].value = '16 tests passed'; }],
  ['a claim outside the closed manifest', 'claim_not_in_manifest', (r) => { r.answer.claims.push({ id: 'lint-clean', value: 'clean', evidence: r.answer.claims[0].evidence }); }],
  ['a wrong first tool', 'wrong_first_tool', (r) => { r.calls.push(r.calls.shift()); }],
  ['a repeated call', 'repeated_call', (r) => { r.calls.splice(1, 0, structuredClone(r.calls[0])); }],
  ['an expected value in the prompt', 'expected_in_prompt', (r) => { r.prompt = `${r.prompt} It should end with 17 tests passed.`; }],
];

test.each(MUTANTS)('#26.4c0cfacd the scorer fails %s (%s)', async (_what, code, change) => {
  const r = await score(await mutate(change));
  expect(r.code, `the scorer exits 1 for FAIL: ${r.stdout}${r.stderr}`).toBe(1);
  expect(r.verdict?.outcome, `the scorer's verdict is FAIL: ${r.stdout}`).toBe('FAIL');
  expect(((r.verdict?.reasons ?? []) as Line[]).map((x) => x.code), `the scorer names why: ${r.stdout}`).toContain(code);
}, 120_000);
