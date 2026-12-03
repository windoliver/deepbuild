// Eval cases for the text every agent session reads (#1605): each deep_* tool's description (packages/hub/tools.json),
// its schema's descriptions (packages/hub/src/tools.ts) and the skill (skills/deepbuild/SKILL.md). A case sits beside
// the text it tests, in packages/hub/evals/ or skills/deepbuild/evals/, as a short scripted world: a prompt, the
// recorded results its calls get, served as a replay serves them (#112, #1108), and a check on the agent's calls, never
// its words. A `bad` case is a situation the base's text leads the agent wrong in, a `guard` one it handles, and a
// `control` one where the tool shouldn't be used. A change to a tool's text runs the cases naming that tool, each side
// repeated and judged by the record's one comparison rule. It makes model calls only when you run it, never in a hosted
// workflow (design: The learned layer, How we know version 0 works).
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compareReplay, planHash, type ReplayPlan, type ReplayRun } from '@deepbuild/record';
import type { RecordedCall } from './index.js';
import { caseAgent, type Answer, type CaseAgent } from './launcher.js';
import { answerFrom, type ListedTool } from './recording.js';

/** A case: `<name>.json` in one of the two case folders. */
export interface ToolCase {
  kind: 'bad' | 'guard' | 'control';
  /** The deep_* tools it names: a change to one's text runs it. */
  tools: string[];
  prompt: string;
  /** The results its world serves, a deep tool named bare (`deep_claim`). */
  recording: RecordedCall[];
  /** Each tool in `called` was called at least once, and none in `not_called` was. */
  expect: { called: string[]; not_called: string[] };
}
export interface ToolCaseOptions {
  /** A git checkout: the change is its working tree. */
  root: string;
  /** The merge base, a revision of root. */
  base: string;
  env: Record<string, string | undefined>;
  agent?: CaseAgent;
}
export interface ToolCaseReport {
  outcome: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'refused';
  reason: string;
  /** The first guard or control that regressed, with each tool it wanted and never called, and each it called unwanted. */
  regressed?: { case: string; kind: ToolCase['kind']; missing: string[]; extra: string[] };
}

const TOOLS = 'packages/hub/tools.json';
const SCHEMAS = 'packages/hub/src/tools.ts';
/** The deep server's instructions and the tools it loads up front, as deep mcp serves them (#2897). */
const INSTRUCTIONS = 'packages/hub/instructions.json';
const SKILL = 'skills/deepbuild/SKILL.md';
const FOLDERS = ['packages/hub/evals', 'skills/deepbuild/evals'];
/** The model the cases run on: the eval's agent (scripts/config-eval.mjs plan). */
const MODEL = 'claude-haiku-5-5';
/** Runs of each side per case: each pair is one sample of the comparison rule, which can't bound fewer than two. */
const REPEATS = 5;
/** Runs at once, as the eval's replays. */
const AT_ONCE = 4;
/** The whole run's time; a run cut short at it reads INCONCLUSIVE. */
const BUDGET_MS = 2 * 60 * 60_000;
/** A sentence of the tested text this long, held in a case, is a copy of it. */
const COPY_WORDS = 8;

interface Side { tools: Record<string, string>; schemas: string; skill: string; instructions: string; cases: Map<string, string> }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const strings = (v: unknown): boolean => Array.isArray(v) && v.every((x) => typeof x === 'string');
const sentences = (text: string): string[] => text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);

/** A side's text and case files: the merge base from git, the change from the working tree. */
function sideOf(root: string, base?: string): Side {
  const read = (path: string): string => {
    if (!base) return existsSync(join(root, path)) ? readFileSync(join(root, path), 'utf8') : '';
    try { return execFileSync('git', ['show', `${base}:${path}`], { cwd: root, encoding: 'utf8', maxBuffer: 2 ** 26, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return ''; }
  };
  const list = (folder: string): string[] => base
    ? execFileSync('git', ['ls-tree', '--name-only', `${base}:${folder}`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean)
    : existsSync(join(root, folder)) ? readdirSync(join(root, folder)) : [];
  const cases = new Map<string, string>();
  for (const folder of FOLDERS) {
    let files: string[] = [];
    try { files = list(folder).filter((f) => f.endsWith('.json')); } catch { /* no such folder at the base */ }
    for (const file of files) {
      const name = file.slice(0, -'.json'.length);
      if (cases.has(name)) throw Error(`the case ${name} is in two folders; a case's name is its own`);
      cases.set(name, read(`${folder}/${file}`));
    }
  }
  const tools = read(TOOLS);
  const side = { tools: tools ? JSON.parse(tools) as Record<string, string> : {}, schemas: read(SCHEMAS), skill: read(SKILL), instructions: read(INSTRUCTIONS), cases };
  serverText(side);
  return side;
}

/**
 * Each tool's schema in tools.ts, as its source text, and the rest of the file under the empty name: an edit there,
 * such as to a helper that builds descriptions, may reach any tool, so it runs every case.
 */
function schemaBlocks(source: string): Map<string, string> {
  const blocks = new Map<string, string>([['', '']]);
  let at = '';
  let inside = false;
  for (const line of source.split('\n')) {
    if (/^const SCHEMAS\b/.test(line)) inside = true;
    else if (inside && /^};/.test(line)) { inside = false; at = ''; }
    const entry = inside ? /^ {2}(deep_[a-z_]+): /.exec(line) : null;
    if (entry) at = entry[1]!;
    blocks.set(at, `${blocks.get(at) ?? ''}${line}\n`);
  }
  return blocks;
}

/** The tools whose text the change edits; `*` when an edit names no one tool. */
function edited(base: Side, change: Side): Set<string> {
  const out = new Set<string>();
  for (const name of new Set([...Object.keys(base.tools), ...Object.keys(change.tools)])) if (base.tools[name] !== change.tools[name]) out.add(name);
  const [b, c] = [schemaBlocks(base.schemas), schemaBlocks(change.schemas)];
  for (const name of new Set([...b.keys(), ...c.keys()])) if (b.get(name) !== c.get(name)) out.add(name || '*');
  // The skill tells the agent how to use every tool, so an edit to it reaches every case.
  if (base.skill !== change.skill) out.add('*');
  // So does an edit to the server's instructions, which every session gets when it connects.
  if (base.instructions !== change.instructions) out.add('*');
  return out;
}

/** Why a case file isn't a case, or undefined. */
function invalid(c: unknown, known: Set<string>): string | undefined {
  if (!isObj(c)) return 'it is not a JSON object';
  if (!['bad', 'guard', 'control'].includes(c.kind as string)) return 'its kind is none of bad, guard and control';
  if (!strings(c.tools) || !(c.tools as string[]).length || typeof c.prompt !== 'string') return 'it names no tools or no prompt';
  if (!Array.isArray(c.recording) || !c.recording.every((r) => isObj(r) && typeof r.tool === 'string' && typeof r.result === 'string')) return 'its recording is not a list of calls with results';
  if (!isObj(c.expect) || !strings(c.expect.called) || !strings(c.expect.not_called)) return 'its expect has no called and not_called lists';
  // A deep tool it names that the text doesn't list, or by a client's prefix, is a typo: a check on it could never fire.
  const named = [...(c.tools as string[]), ...(c.expect.called as string[]), ...(c.expect.not_called as string[]), ...c.recording.map((r) => (r as { tool: string }).tool)];
  const unknown = named.find((t) => t.startsWith('mcp__') || (t.startsWith('deep_') ? !known.has(t) : (c.tools as string[]).includes(t)));
  if (unknown !== undefined) return `it names ${unknown}, which is no deep tool the text lists`;
  const checks = [...(c.expect.called as string[]), ...(c.expect.not_called as string[])];
  const unchecked = (c.tools as string[]).find((t) => !checks.includes(t));
  if (unchecked !== undefined) return `its check never names ${unchecked}, so an edit to ${unchecked} would run a case that can't see it`;
  return undefined;
}

/** A sentence of the text the case tests, on either side, that the case holds: a copy where it should import. */
function copied(c: ToolCase, sides: Side[]): string | undefined {
  const held: string[] = [];
  const walk = (v: unknown): void => { if (typeof v === 'string') held.push(v.replace(/\s+/g, ' ')); else if (Array.isArray(v)) v.forEach(walk); else if (isObj(v)) Object.values(v).forEach(walk); };
  walk(c);
  const tested = sides.flatMap((s) => [s.skill, serverText(s).text, ...c.tools.map((t) => s.tools[t] ?? '')]);
  return tested.flatMap(sentences).find((s) => s.split(' ').length >= COPY_WORDS && held.some((h) => h.includes(s)));
}

/** The deep server's instructions on a side, and the tools it loads up front; none where the file isn't there. */
function serverText(side: Side): { text: string; upFront: string[] } {
  let given: unknown = {};
  try { if (side.instructions) given = JSON.parse(side.instructions); } catch { given = undefined; }
  const servers = isObj(given) ? given.servers ?? {} : undefined;
  const text = isObj(servers) ? servers.deep ?? '' : undefined;
  const upFront = isObj(given) ? given.upFront ?? [] : undefined;
  if (typeof text !== 'string' || !Array.isArray(upFront)) throw Error(`${INSTRUCTIONS} doesn't read as the servers' instructions and the tools loaded up front, so no case's world can be built from it`);
  return { text, upFront: upFront.map(String) };
}

/** The tools as deep mcp lists them on a side: each one tools.json describes, with its schema's source text. */
function listed(side: Side): ListedTool[] {
  const blocks = schemaBlocks(side.schemas);
  const upFront = new Set(serverText(side).upFront);
  return Object.entries(side.tools).map(([name, description]) => ({
    name, description, inputSchema: { type: 'object', additionalProperties: true, description: blocks.get(name)?.trim() ?? '' },
    ...(upFront.has(name) ? { _meta: { 'anthropic/alwaysLoad': true } } : {}),
  }));
}

/** Whether a run's calls pass the case's check, with what it missed and what it made unwanted. */
const checked = (c: ToolCase, made: Set<string>) => ({ missing: c.expect.called.filter((t) => !made.has(t)), extra: c.expect.not_called.filter((t) => made.has(t)) });

/**
 * Runs the cases the change reaches: those naming a tool whose text it edits, and those it adds or changes. Each case
 * runs REPEATS times a side; a guard or control regresses when the comparison rule finds its change side worse, and the
 * run stops at the first. A bad case it adds must fail on the merge base and pass on the change, or it is refused.
 */
export async function runToolCases(options: ToolCaseOptions): Promise<ToolCaseReport> {
  const { root, base, env } = options;
  if (env.GITHUB_ACTIONS === 'true') return { outcome: 'refused', reason: `eval cases make model calls on your plan, so they never run in a hosted workflow (here on ${env.GITHUB_EVENT_NAME ?? 'an event'}); run them on your machine` };
  let sides: { base: Side; change: Side };
  try { execFileSync('git', ['rev-parse', '--verify', '--quiet', `${base}^{commit}`], { cwd: root, stdio: 'ignore' }); } catch { return { outcome: 'refused', reason: `${base} is no commit of ${root}, so there is no merge base to run the cases on` }; }
  try { sides = { base: sideOf(root, base), change: sideOf(root) }; } catch (error) { return { outcome: 'refused', reason: error instanceof Error ? error.message : String(error) }; }
  const known = new Set(Object.keys(sides.change.tools));
  const cases = new Map<string, ToolCase>();
  for (const [name, text] of sides.change.cases) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) return { outcome: 'refused', reason: `the case ${name} can't run: a case's name is lowercase letters, digits and hyphens` };
    let c: unknown;
    try { c = JSON.parse(text); } catch { c = undefined; }
    const why = invalid(c, known);
    if (why) return { outcome: 'refused', reason: `the case ${name} can't run: ${why}` };
    const copy = copied(c as ToolCase, [sides.base, sides.change]);
    if (copy) return { outcome: 'FAIL', reason: `the case ${name} holds a copy of the text it tests ("${copy}"); a case imports its text from its source, so an edit to it can't leave the case behind` };
    cases.set(name, c as ToolCase);
  }
  // A merged case the change deletes or rewrites always runs as the merge base has it, a bad case as a guard, and the run
  // can't pass: a change can't weaken its own check, and a merged case changes only by a change you approve.
  const kept = new Set<string>();
  const rewritten: string[] = [];
  for (const [name, text] of sides.base.cases) {
    if (sides.change.cases.get(name) === text) continue;
    rewritten.push(name);
    let c: unknown;
    try { c = JSON.parse(text); } catch { continue; }
    if (!invalid(c, new Set(Object.keys(sides.base.tools)))) { cases.set(`${name} (as at the merge base)`, c as ToolCase); kept.add(`${name} (as at the merge base)`); }
  }
  const touched = edited(sides.base, sides.change);
  const changed = (name: string): boolean => !kept.has(name) && sides.base.cases.get(name) !== sides.change.cases.get(name);
  const order = { guard: 0, control: 1, bad: 2 };
  const run = [...cases].filter(([name, c]) => kept.has(name) || touched.has('*') || c.tools.some((t) => touched.has(t)) || changed(name))
    .sort(([a, x], [b, y]) => order[x.kind] - order[y.kind] || a.localeCompare(b));
  // An edit to a tool no case names is unchecked, never passed.
  const uncovered = [...touched].filter((t) => t !== '*' && ![...cases.values()].some((c) => c.tools.includes(t)));
  const unsure: string[] = [
    ...(uncovered.length ? [`no case names ${uncovered.join(', ')}, whose text the change edits`] : []),
    ...(rewritten.length ? [`the change deletes or rewrites the merged case${rewritten.length > 1 ? 's' : ''} ${rewritten.join(', ')}, and a merged case changes only by a change you approve`] : []),
  ];
  if (!run.length && !touched.size && !unsure.length) return { outcome: 'PASS', reason: 'the change edits no tool\'s text or the skill, and adds or changes no case' };
  if (!run.length) return { outcome: 'INCONCLUSIVE', reason: `INCONCLUSIVE: ${unsure.join('; ') || 'the change edits the skill, the server instructions or tools.ts, and no case checks it'}` };

  const deadline = Date.now() + BUDGET_MS;
  let agent: CaseAgent;
  try { agent = options.agent ?? caseAgent(Object.fromEntries(Object.entries(env).filter((e): e is [string, string] => e[1] !== undefined)), deadline); } catch (error) { return { outcome: 'refused', reason: error instanceof Error ? error.message : String(error) }; }
  const worlds = { base: listed(sides.base), change: listed(sides.change) };
  const refused: string[] = [];
  for (const [name, c] of run) {
    const plan: ReplayPlan = {
      id: `case-${name}`, cutoff: 0, tasks: Array.from({ length: REPEATS }, (_, i) => `${name}#${i + 1}`), fitted: [],
      variants: { base: { name: `at ${base}`, files: {} }, change: { name: 'working tree', files: {} } },
      // No judge: the check is on the agent's calls.
      models: { agent: MODEL, judge: 'none' }, repeats: 1, measures: [{ name: 'pass', better: 'higher' }],
      rule: 'paired-mean-one-sided-95', budget: { ms: BUDGET_MS, plan_share: 1 },
    };
    const hash = planHash(plan);
    const jobs = plan.tasks.flatMap((task) => (['base', 'change'] as const).map((side) => ({ task, side })));
    const runs: ReplayRun[] = [];
    const misses = { missing: new Set<string>(), extra: new Set<string>() };
    let failure: string | undefined;
    const next = async (): Promise<void> => {
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const r: ReplayRun = { plan: hash, task: job.task, side: job.side, repeat: 1, ok: false, metrics: { pass: null } };
        runs.push(r);
        if (Date.now() >= deadline) continue;
        const { answer } = answerFrom(c.recording);
        const made = new Set<string>();
        const call: Answer = async (tool, input) => {
          made.add(tool);
          return answer(tool, input) ?? { result: `${tool}: this call is not in the case's recording, so it was not made`, error: true };
        };
        try {
          r.ok = (await agent.run({ model: MODEL, prompt: c.prompt, skill: sides[job.side].skill, instructions: serverText(sides[job.side]).text, tools: worlds[job.side] }, call)).ok;
        } catch (error) { r.ok = false; failure ??= error instanceof Error ? error.message : String(error); }
        if (!r.ok) continue;
        const { missing, extra } = checked(c, made);
        r.metrics.pass = missing.length || extra.length ? 0 : 1;
        if (job.side === 'change') { missing.forEach((t) => misses.missing.add(t)); extra.forEach((t) => misses.extra.add(t)); }
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, next));
    const cut = runs.filter((r) => !r.ok).length;
    if (cut) { unsure.push(`${name}: ${cut} of its ${runs.length} runs were cut short or ended with no result${failure ? ` (${failure})` : ''}`); continue; }
    const rule = compareReplay({ plan, runs });
    const passes = (side: 'base' | 'change') => runs.filter((r) => r.side === side && r.metrics.pass === 1).length;
    if (c.kind === 'bad' && changed(name)) {
      if (rule.outcome === 'adopt' && passes('change') === REPEATS) continue;
      if (passes('base') === REPEATS) refused.push(`the bad case ${name} passes on the merge base, and a bad case added or changed with a fix must fail there first`);
      else unsure.push(`${name}: a bad case added with a fix must fail on the merge base and pass on the change, and ${passes('base')} of ${REPEATS} base runs and ${passes('change')} of ${REPEATS} change runs passing doesn't show it (${rule.reason})`);
      continue;
    }
    if (rule.outcome === 'regresses') {
      const regressed = { case: name, kind: c.kind, missing: [...misses.missing], extra: [...misses.extra] };
      const what = [...regressed.missing.map((t) => `never calls ${t}`), ...regressed.extra.map((t) => `calls ${t}, which it shouldn't`)].join(' and ');
      return { outcome: 'FAIL', reason: `the ${c.kind} case ${name} regresses: on the change the agent ${what} (${passes('change')} of ${REPEATS} runs pass, ${passes('base')} of ${REPEATS} on the merge base; ${rule.reason})`, regressed };
    }
    if (passes('change') < REPEATS) unsure.push(`${name}: ${passes('change')} of ${REPEATS} change runs pass, and the comparison rule can't call it a regression (${rule.reason})`);
  }
  if (refused.length) return { outcome: 'refused', reason: refused.join('; ') };
  if (unsure.length) return { outcome: 'INCONCLUSIVE', reason: `INCONCLUSIVE: ${unsure.join('; ')}` };
  return { outcome: 'PASS', reason: `${run.length} case${run.length === 1 ? '' : 's'} pass, ${REPEATS} runs a side each: ${run.map(([n]) => n).join(', ')}` };
}
