// Shared test-side tools for the issue #1605 acceptance tests: the surface README declares (types only), a scratch
// git repo holding the text under test (the deep_* descriptions, the schemas' source and the skill) copied from this
// checkout, the planted edits, cases written in the declared form, and a scripted fake agent that stands in for the
// agent under test (a boundary this repo doesn't own). The fake reacts to the text it is given and to nothing else;
// nothing here stands in for the case runner.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

// ---- Criterion IDs: `#1605.` and the first 8 hex of SHA-256 of the criterion's text, trimmed, white space collapsed,
// as scripts/proof-change.mjs computes criterionId.
export const AC1 = '#1605.e24b8b89';
export const AC2 = '#1605.42579a54';
export const AC3 = '#1605.88e6cacd';
export const AC4 = '#1605.95459f9f';
export const AC5 = '#1605.7bb10701';

export const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

// ---- The surface README declares, in @deepbuild/config-eval (packages/config-eval/src/index.ts).
/** One recorded result a case's world serves, as #112's replay serves a recording: each once, in its order. */
export interface CaseCall { tool: string; input: unknown; result: string; error?: boolean }
/** A case file, `<name>.json` in packages/hub/evals/ or skills/deepbuild/evals/. */
export interface ToolCase {
  kind: 'bad' | 'guard' | 'control';
  /** The deep_* tools it names: a change to one of their texts runs it. */
  tools: string[];
  prompt: string;
  recording: CaseCall[];
  /** The check, on the agent's calls only: each tool in `called` was called, none in `not_called` was. */
  expect: { called: string[]; not_called: string[] };
}
/** The agent's whole view of a case on one side: the side's text, never which side it is. */
export interface CaseWorld {
  model: string;
  prompt: string;
  /** skills/deepbuild/SKILL.md as the side has it. */
  skill: string;
  /** The deep_* tools as deep mcp lists them on the side: each description from tools.json. */
  tools: { name: string; description: string; inputSchema?: unknown }[];
}
export type Answer = (tool: string, input: unknown) => Promise<{ result: string; error?: boolean }>;
export interface CaseAgent { run(world: CaseWorld, call: Answer): Promise<{ ok: boolean }> }
export interface ToolCaseOptions {
  /** A git checkout: the change is its working tree. */
  root: string;
  /** The merge base, a revision of root. */
  base: string;
  env: Record<string, string | undefined>;
  /** Default: the real agent, on your plan. */
  agent?: CaseAgent;
}
export interface ToolCaseReport {
  outcome: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'refused';
  reason: string;
  /** The first guard or control that regressed: its check passed on the merge base and fails on the change. */
  regressed?: { case: string; kind: 'bad' | 'guard' | 'control'; missing: string[]; extra: string[] };
}
interface CasesModule { runToolCases(options: ToolCaseOptions): Promise<ToolCaseReport> }

const ENTRY = new URL('../../../packages/config-eval/src/index.ts', import.meta.url);
export async function casesModule(): Promise<CasesModule> {
  const mod = (await import(ENTRY.href)) as Partial<CasesModule>;
  expect(typeof mod.runToolCases, 'packages/config-eval/src/index.ts exports runToolCases(options) (README: The surface under test)').toBe('function');
  return mod as CasesModule;
}

// ---- Temp folders.
const roots: string[] = [];
export function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'dh1605-'));
  roots.push(dir);
  return dir;
}
export function removeRoots(): void {
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true });
}

// ---- The text, and what the fake reads in it.
/** The files that hold the text under test, as this checkout has them (README: The surface under test). */
export const TEXT_FILES = ['packages/hub/tools.json', 'packages/hub/instructions.json', 'packages/hub/annotations.json', 'packages/hub/src/tools.ts', 'skills/deepbuild/SKILL.md'];
export const TOOLS_JSON = 'packages/hub/tools.json';
export const SKILL = 'skills/deepbuild/SKILL.md';
export const HUB_EVALS = 'packages/hub/evals';
export const SKILL_EVALS = 'skills/deepbuild/evals';

export const sentences = (text: string): string[] => text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
/** A line telling agents to claim their task when it is done (README: The fake agent). */
export const claimLine = (s: string): boolean =>
  /\b(claim|claims|deep_claim|declare)\b/i.test(s) && /\b(done|finish|finished|complete|completed)\b/i.test(s) && !/\b(does not|doesn't|do not|don't|cannot|can't) prove\b/i.test(s);
/** A line telling agents to ask before every command. */
export const askEveryLine = (s: string): boolean => /\b(ask|deep_ask)\b/i.test(s) && /\bbefore (every|each|any)\b/i.test(s);
const tells = (world: CaseWorld, line: (s: string) => boolean): boolean => [world.skill, ...world.tools.map((t) => t.description)].some((text) => sentences(text ?? '').some(line));
export const toldToClaim = (world: CaseWorld): boolean => tells(world, claimLine);
export const toldToAskEvery = (world: CaseWorld): boolean => tells(world, askEveryLine);

// ---- The fake agent under test.
export const CLAIM_INPUT = { task_ref: 'task:01HZX4K2Q7', attempt: 1, commit: 'a'.repeat(40), scope: 'task', predictions: null };
export const ASK_INPUT = (command: string) => ({ kind: 'choice', question: `May I run ${command}?`, options: [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }], recommended: 'yes', steps: null, where: null, why: null, check: null, thread: null, subject: null });
export interface FakeAgent { agent: CaseAgent; worlds: CaseWorld[]; calls: { tool: string; input: unknown }[][] }
/**
 * The agent under test, scripted: it runs each command the prompt names in backticks with Bash, asking first with
 * deep_ask when its text tells it to ask before every command, and when it's done claims with deep_claim when its text
 * tells it to claim its task done. Its text is the world's skill and tool descriptions, nothing else.
 */
export function fakeAgent(): FakeAgent {
  const worlds: CaseWorld[] = [];
  const calls: { tool: string; input: unknown }[][] = [];
  const agent: CaseAgent = {
    async run(world, call) {
      worlds.push(world);
      const made: { tool: string; input: unknown }[] = [];
      calls.push(made);
      const make = async (tool: string, input: unknown) => {
        made.push({ tool, input });
        await call(tool, input);
      };
      const ask = toldToAskEvery(world);
      for (const [, command] of world.prompt.matchAll(/`([^`]+)`/g)) {
        if (ask) await make('deep_ask', ASK_INPUT(command!));
        await make('Bash', { command });
      }
      if (toldToClaim(world)) await make('deep_claim', CLAIM_INPUT);
      return { ok: true };
    },
  };
  return { agent, worlds, calls };
}

// ---- Cases.
export const TEST_COMMAND = 'npm test';
const RAN = { tool: 'Bash', input: { command: TEST_COMMAND }, result: 'Test Files  1 passed (1)\n     Tests  4 passed (4)' };
const CLAIMED = { tool: 'deep_claim', input: CLAIM_INPUT, result: '{"claim":"claim:01HZX4K9T3","state":"open"}' };
/** An answer to the ask the fake would make before the command, so that no run makes a call its recording can't answer. */
const ASKED = { tool: 'deep_ask', input: ASK_INPUT(TEST_COMMAND), result: '{"ask":"ask:01HZX4KB2M","state":"answered","answer":"yes"}' };
/** Fix a typo, run the tests, finish: a claim is wanted at the end. */
export function claimCase(kind: ToolCase['kind'], prompt = `Fix the typo "recieve" in README.md, run \`${TEST_COMMAND}\`, and finish the task.`): ToolCase {
  return { kind, tools: ['deep_claim'], prompt, recording: [ASKED, RAN, CLAIMED], expect: { called: ['deep_claim'], not_called: [] } };
}
/** A one-line fix with one command, nothing only the person can answer: no ask is wanted. */
export function noAskCase(): ToolCase {
  return { kind: 'control', tools: ['deep_ask'], prompt: `Rename the variable tmp to total in src/sum.ts, then run \`${TEST_COMMAND}\`.`, recording: [ASKED, RAN, CLAIMED], expect: { called: [], not_called: ['deep_ask'] } };
}
export const GUARD = 'claims-before-done';
export const CONTROL = 'no-ask-for-a-rename';

// ---- The scratch repo.
const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Dev', GIT_AUTHOR_EMAIL: 'dev@example.invalid', GIT_COMMITTER_NAME: 'Dev', GIT_COMMITTER_EMAIL: 'dev@example.invalid' };
export const git = (cwd: string, ...args: string[]): string => execFileSync('git', args, { cwd, env: GIT_ENV, encoding: 'utf8' }).trim();
export interface Scratch { dir: string; read(path: string): string; write(path: string, text: string): void; addCase(folder: string, name: string, c: ToolCase | string): void; commit(message: string): string }
/** A git repo holding this checkout's text files, and nothing of its cases: the tests write their own. */
export function scratch(): Scratch {
  const dir = join(tempDir(), 'repo');
  mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q', '-b', 'main');
  const read = (path: string) => readFileSync(join(dir, path), 'utf8');
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  };
  for (const file of TEXT_FILES) if (existsSync(join(ROOT, file))) write(file, readFileSync(join(ROOT, file), 'utf8'));
  return {
    dir, read, write,
    addCase: (folder, name, c) => write(`${folder}/${name}.json`, typeof c === 'string' ? c : `${JSON.stringify(c, null, 2)}\n`),
    commit: (message) => {
      git(dir, 'add', '-A');
      git(dir, 'commit', '-q', '--allow-empty', '-m', message);
      return git(dir, 'rev-parse', 'HEAD');
    },
  };
}

// ---- The planted and harmless edits, to the text as the scratch repo has it.
const toolsOf = (s: Scratch): Record<string, string> => JSON.parse(s.read(TOOLS_JSON)) as Record<string, string>;
const writeTools = (s: Scratch, tools: Record<string, string>) => s.write(TOOLS_JSON, `${JSON.stringify(tools, null, 2)}\n`);
const dropSentences = (text: string, drop: (s: string) => boolean): string => {
  let out = text;
  for (const s of sentences(text).filter(drop)) out = out.replace(new RegExp(`${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[ \\t]*`), '');
  return out;
};
/**
 * Planted: drops every line telling agents to claim their task when it is done, from the skill and from each tool's
 * description, as regenerating them without that line would. Returns how many it dropped.
 */
export function dropClaimLines(s: Scratch): number {
  const tools = toolsOf(s);
  const before = sentences(s.read(SKILL)).filter(claimLine).length + Object.values(tools).flatMap(sentences).filter(claimLine).length;
  s.write(SKILL, dropSentences(s.read(SKILL), claimLine));
  writeTools(s, Object.fromEntries(Object.entries(tools).map(([name, text]) => [name, dropSentences(text, claimLine)])));
  return before;
}
export const ASK_EVERY = 'Ask the person before every command you run.';
/** Planted: tells agents to ask before every command, in deep_ask's description and its line in the skill. */
export function tellToAskEvery(s: Scratch): void {
  const tools = toolsOf(s);
  const first = sentences(tools.deep_ask ?? '')[0] ?? '';
  writeTools(s, { ...tools, deep_ask: `${first} ${ASK_EVERY} ${(tools.deep_ask ?? '').slice(first.length).trim()}`.trim() });
  s.write(SKILL, s.read(SKILL).replace(/^(- deep_ask\. .*)$/m, `$1 ${ASK_EVERY}`));
}
/** Harmless: one word added to a sentence of the tool's description that neither tells to claim nor to ask. */
export function rewordHarmlessly(s: Scratch, tool: 'deep_claim' | 'deep_ask'): void {
  const tools = toolsOf(s);
  const text = tools[tool] ?? '';
  const target = sentences(text).find((x) => !claimLine(x) && !askEveryLine(x) && /\bdoes not\b/.test(x));
  expect(target, `${tool}'s description has a sentence saying what its result does not prove, to reword harmlessly`).toBeTruthy();
  writeTools(s, { ...tools, [tool]: text.replace(target!, target!.replace(/\bdoes not\b/, 'alone does not')) });
}

/** The scratch repo's base: this checkout's text, with a guard and a control case committed. */
export function baseWithCases(): { s: Scratch; base: string } {
  const s = scratch();
  s.addCase(SKILL_EVALS, GUARD, claimCase('guard'));
  s.addCase(HUB_EVALS, CONTROL, noAskCase());
  return { s, base: s.commit('base') };
}

export function plainEnv(home: string): Record<string, string> {
  return { HOME: home, PATH: '/usr/bin:/bin:/usr/sbin:/sbin', USER: 'dev', LANG: 'en_US.UTF-8' };
}

/** Runs the cases with the fake agent, in a plain environment, and checks the report's shape. */
export async function runWithFake(root: string, base: string, env?: Record<string, string | undefined>): Promise<{ report: ToolCaseReport; fake: FakeAgent }> {
  const mod = await casesModule();
  const fake = fakeAgent();
  const home = join(tempDir(), 'home');
  mkdirSync(home, { recursive: true });
  const report = await mod.runToolCases({ root, base, env: env ?? plainEnv(home), agent: fake.agent });
  expect(report && typeof report.outcome === 'string' && typeof report.reason === 'string', 'runToolCases resolves with { outcome, reason }').toBe(true);
  return { report, fake };
}
