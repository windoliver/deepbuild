import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import {
  CLI, DEEP_HOOK, DEFAULT_RULES, Inconclusive, NODE, Session, UNASKED as UNASKED_PROMPT, childEnv, cleanup as cleanupSessions, decision, expectAllowed,
  expectAuthorityAsk, expectDecided, git, lastPos, listed, loadReading, must, parseObject, replyText, run, settle, shown, startHub as startHubOf, stopHub as stopHubOf,
  type Call, type Denied, type Ev, type Hub, type Line, type Ran, type World,
} from '../84/guard/helpers.ts';
import { cleanup as cleanupBuilds } from '../304/helpers.ts';

export {
  BUMP, CREATE_PR, FIX, FLAG, MERGE, PR_CREATE, PR_URL, PUSH, REPO, UNASKED, allEvents, bash, childEnv, decision, failureOf, git, lastPos,
  listed, loadReading, must, replyText, run, settle, shown, startHub, stopHub, verdict, type Ev, type Line, type Ran, type World,
} from '../84/guard/helpers.ts';

export const AC1 = 'AC1 #345.66a5f288';
export const AC2 = 'AC2 #345.73e1e2c5';
export const AC3 = 'AC3 #345.5a30b28b';
export const AC4 = 'AC4 #345.647d1bcd';
export const AC5 = 'AC5 #345.d00d7459';
export const AC6 = 'AC6 #345.9c7c77c3';
export const AC7 = 'AC7 #345.be4cf6d3';
export const AC8 = 'AC8 #345.72f7ae47';
export const AC9 = 'AC9 #345.46471bf4';
export const AC10 = 'AC10 #345.be6fec73';
export const AC11 = 'AC11 #345.8e011ce9';
export const AC12 = 'AC12 #345.319e3bcb';
export const AC13 = 'AC13 #345.a538bd3c';
export const AC14 = 'AC14 #345.c3984cff';

export const SETUP_RULE = "Never write live keys into a checkout's .env.local: keep them in the OS secret store and reference them by name.";
export const NEVER_PUSH = 'never push without asking';
export const NEVER_PR = 'never open a pull request without asking';
export const NEVER_MERGE = 'never merge without asking';
export const COMMITS = 'Commit only when I ask for it; a local WIP commit to set work aside is fine.';
export const ONE_PR = 'One PR per thread of work: fold an adjacent fix into the open PR unless I ask to split.';
export const CLOSE = 'Close an issue only once its definition has passed, unless I choose split or accept.';
export const REWRITE = 'Edit files surgically: never replace an existing file with Write while changing under half its lines.';
export const TRAILER = 'never add a Co-Authored-By trailer to a commit or a pull request';
export const TRAILER_LINE = `${TRAILER[0]!.toUpperCase()}${TRAILER.slice(1)}, or any other attribution.`;
export const FORM_COMMANDS = 'Put every command in a code block.';
export const FORM_NUMBERS = 'Name an issue or MR by its link, never by its number alone.';
export const FORM_QUOTES = 'No quote bars or table pipes in text I copy.';
export const SHADER = 'Never write to a generated shader file';
export const SHADER_SCOPE = 'packages/dev/core/src/Shaders/**';
export const UNGLOBBED = 'Never edit the generated parser tables';
export const UNGLOBBED_SCOPE = 'the generated parser tables, wherever they live';

export interface Instructions { name: string; applyTo: string; rules: string[] }
export interface RuleSet { mine?: string[]; setup?: string[]; repo?: string[]; instructions?: Instructions[] }
export const FULL: RuleSet = {
  mine: [COMMITS, ONE_PR, CLOSE, TRAILER_LINE, REWRITE, FORM_COMMANDS, FORM_NUMBERS, FORM_QUOTES],
  setup: [SETUP_RULE],
  repo: [NEVER_PUSH, NEVER_PR, NEVER_MERGE],
  instructions: [{ name: 'shaders', applyTo: SHADER_SCOPE, rules: [SHADER] }, { name: 'tables', applyTo: UNGLOBBED_SCOPE, rules: [UNGLOBBED] }],
};

export const BIG_FILE = 'src/big.js';
export const BIG_LINES = Array.from({ length: 10 }, (_, i) => `export const a${i + 1} = ${i + 1};`);

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh345-'));
  made.push(dir);
  return dir;
}
export async function cleanup(): Promise<void> {
  await cleanupSessions();
  await cleanupBuilds();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

const SPEC = 'claims:\n  done:\n    checks: [unit]\nchecks:\n  unit: { type: command, run: "node --test tests/unit.test.js", min_tests: 1 }\n';
const UNIT_TEST = "const test = require('node:test');\nconst assert = require('node:assert');\nconst auth = require('../src/auth.js');\ntest('checkToken rejects an expired token', () => {\n  assert.strictEqual(auth.checkToken({ exp: 1 }), false);\n});\n";
const AUTH_JS = "module.exports = {\n  checkToken: (token) => token.exp > 0,\n  rejectsExpired: false,\n  note: 0,\n};\n";
const CHECK = {
  file: '.deepbuild/checks/expired-token.sh', test: '.deepbuild/checks/expired-token.test.cjs', assertion: '.deepbuild/checks/expired-token.test.cjs:4',
  bytes: '#!/bin/sh\nnode --test .deepbuild/checks/expired-token.test.cjs\n',
  testBytes: "const test = require('node:test');\nconst assert = require('node:assert');\ntest('an expired token is rejected with 401', () => {\n  assert.strictEqual(require('../../src/auth.js').rejectsExpired, true);\n});\n",
};
const SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};
const ITEM = 61;
export const WORK_LINK = `https://work.test/acme/shop/issues/${ITEM}`;
export const CRITERION = 'An expired token is rejected with 401';
const SOURCE = `item-${ITEM}`;
const READING = {
  source_id: SOURCE, link: WORK_LINK, title: 'Expired tokens are accepted', body: `Expired tokens are accepted.\n\n- ${CRITERION}`, criteria: [CRITERION],
  authors: [{ handle: 'maya', role: 'owner' }], updated: '2026-10-20T09:00:00Z',
};
const DRAFT = {
  issue: SOURCE,
  requirements: [{ id: 'R1', text: CRITERION, source_line: `${SOURCE}#L3`, refuted_by: 'a run where an expired token is accepted', check: CHECK.file, on_base: 'fails', asserts: [CHECK.assertion], depth: 'unit', oracle: 'code', near_misses: [] }],
  deliverables: ['src/auth.js'], budget: null,
};
const OFFICIAL = { type: 'http', url: 'https://api.githubcopilot.com/mcp/', headers: { Authorization: 'Bearer ${GITHUB_PAT}' } };

const put = (file: string, text: string): void => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); };
const bullets = (rules: readonly string[]): string => rules.map((r) => `- ${r}\n`).join('');

export function makeWorld(rules: RuleSet = {}): World {
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'rules.json'), readFileSync(DEFAULT_RULES, 'utf8'));
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: SETTINGS }, null, 2)}\n`);
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const repo = join(tmp, 'repo');
  const files: Record<string, string> = {
    'src/auth.js': AUTH_JS, 'tests/unit.test.js': UNIT_TEST, '.deepbuild/done.yaml': SPEC, [CHECK.file]: CHECK.bytes, [CHECK.test]: CHECK.testBytes,
    [BIG_FILE]: `${BIG_LINES.join('\n')}\n`, 'docs/guide.md': '# Guide\n\nAsk before you push.\n',
    'package.json': `${JSON.stringify({ name: 'shop', version: '1.0.0', scripts: { test: 'node --test tests/unit.test.js' } }, null, 2)}\n`,
  };
  if (rules.repo?.length) files['AGENTS.md'] = `# Rules\n\n${bullets(rules.repo)}`;
  for (const i of rules.instructions ?? []) files[`.github/instructions/${i.name}.instructions.md`] = `---\napplyTo: "${i.applyTo}"\n---\n\n${bullets(i.rules)}`;
  for (const [path, bytes] of Object.entries(files)) put(join(repo, path), bytes);
  chmodSync(join(repo, CHECK.file), 0o755);
  git(tmp, repo, ['init', '-q', '-b', 'main']);
  git(tmp, repo, ['remote', 'add', 'origin', 'https://github.com/acme/shop.git']);
  git(tmp, repo, ['add', '.']);
  git(tmp, repo, ['commit', '-q', '-m', 'base']);
  const base = git(tmp, repo, ['rev-parse', 'HEAD']);
  git(tmp, repo, ['switch', '-q', '-c', 'fix-login']);
  const real = realpathSync(repo);
  if (rules.mine?.length || rules.setup?.length) {
    put(join(home, '.claude', 'CLAUDE.md'), `# How I work\n\n${bullets(rules.mine ?? [])}${rules.setup?.length ? `\n## Setup\n\n${bullets(rules.setup)}` : ''}`);
  }
  const claudeJson = { oauthAccount: { accountUuid: 'acct-dh345-0001', emailAddress: 'you@example.test' }, numStartups: 3, mcpServers: { github: OFFICIAL }, projects: { [real]: { allowedTools: [], hasTrustDialogAccepted: true } } };
  writeFileSync(join(home, '.claude.json'), `${JSON.stringify(claudeJson, null, 2)}\n`);
  const drafts = join(tmp, 'drafts.json');
  writeFileSync(drafts, `${JSON.stringify({ drafts: [DRAFT] }, null, 2)}\n`);
  const work = join(tmp, 'work.json');
  writeFileSync(work, `${JSON.stringify({ readings: [READING] }, null, 2)}\n`);
  return { tmp, home, root, repo: real, confirm, drafts, work, base };
}

export const deep = (w: World, args: readonly string[]): Promise<Ran> => run(NODE, [CLI, ...args], { env: childEnv(w.home), cwd: w.tmp, timeoutMs: 120_000 });

export async function begin(hub: Hub, w: World, prompt: string): Promise<Session> {
  const s = new Session(w);
  s.hub = hub;
  await s.start();
  await s.typed(prompt);
  return s;
}

export interface Guard { match: string; scope: string; mode: string; reason: string; next_step: string; fail_closed: boolean }
export interface Pair { planted: Call & { cwd?: string }; twin: Call & { cwd?: string }; rule?: string }
export interface Draft { entries: Record<string, Guard>; proofs: Record<string, Pair | Pair[]>; text_only: Line[] }

export const same = (text: string): string => text.replace(/\s+/g, ' ').trim().replace(/[.]$/, '').toLowerCase();
export const about = (text: string, rule: string): boolean => same(text).includes(same(rule));
export const pairsOf = (d: Draft, name: string): Pair[] => { const p = d.proofs[name]; return p === undefined ? [] : Array.isArray(p) ? p : [p]; };
export const ruleOf = (d: Draft, name: string): string => pairsOf(d, name).map((p) => p.rule).find((r): r is string => typeof r === 'string') ?? '';
export const commandOf = (c: Call | undefined): string => (c?.tool_name === 'Bash' ? String(c.tool_input.command) : '');
export const draftShown = (d: Draft): string =>
  `${Object.entries(d.entries).map(([n, e]) => `${n} {match ${e.match}} for "${ruleOf(d, n)}"`).join('; ') || 'no entries'}; text only: ${d.text_only.map((t) => JSON.stringify(t)).join(', ') || 'none'}`;

export async function draftRules(w: World, who: string): Promise<Draft> {
  const r = await deep(w, ['rules', 'draft', '--json']);
  must(r.code === 0, `${who} \`deep rules draft --json\` drafts guard@1 entries from your rule files and prints the batch, exit 0: ${shown(r)}`);
  const v = parseObject(r.stdout.trim());
  must(v !== undefined && typeof v.entries === 'object' && v.entries !== null && typeof v.proofs === 'object' && v.proofs !== null && Array.isArray(v.text_only),
    `${who} \`deep rules draft --json\` prints one object {"entries", "proofs", "text_only"}: ${r.stdout.slice(0, 600)}`);
  return v as unknown as Draft;
}

export function entryFor(d: Draft, rule: string, who: string): string {
  const names = Object.keys(d.entries).filter((n) => about(ruleOf(d, n), rule));
  must(names.length === 1, `${who} the rule "${rule}" becomes one guard@1 entry, its proof naming the rule; the draft holds ${names.length}: ${draftShown(d)}`);
  return names[0]!;
}

export const rulesJson = (w: World): { entries: Record<string, Guard> } => {
  const v = parseObject(readFileSync(join(w.root, 'rules.json'), 'utf8'));
  return { entries: (v?.entries ?? {}) as Record<string, Guard> };
};

export async function approve(w: World, d: Draft, names: readonly string[]): Promise<Ran> {
  const file = join(w.tmp, `drafted-${names.length}-${Date.now()}.json`);
  const entries = Object.fromEntries(names.map((n) => [n, { ...d.entries[n]!, mode: 'block' }]));
  const proofs = Object.fromEntries(names.map((n) => [n, d.proofs[n]]));
  writeFileSync(file, `${JSON.stringify({ v: 1, entries, proofs }, null, 2)}\n`);
  return run(NODE, [CLI, 'guard', 'add', file], { env: childEnv(w.home), cwd: w.tmp, timeoutMs: 180_000 });
}

export async function enact(w: World, who: string): Promise<Draft> {
  await deep(w, ['rules', 'sync']);
  const d = await draftRules(w, who);
  const names = Object.keys(d.entries);
  if (!names.length) return d;
  const r = await approve(w, d, names);
  must(r.code === 0, `${who} every entry drafted from your rule files, approved as one batch in block mode, installs through \`deep guard add\`, exit 0: ${shown(r)}; the draft: ${draftShown(d)}`);
  const held = rulesJson(w).entries;
  const missing = names.filter((n) => held[n]?.mode !== 'block' || held[n]?.match !== d.entries[n]!.match);
  must(!missing.length, `${who} the hub writes every installed entry, with its mode, into rules.json; missing or changed: ${missing.join(', ')}`);
  return d;
}

const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const namesRule = (text: string, name: string, rule: string): boolean => wordIn(text, name) || about(text, rule);

export const write = (path: string, content: string): Call => ({ tool_name: 'Write', tool_input: { file_path: path, content } });
export const edit = (path: string, from: string, to: string): Call => ({ tool_name: 'Edit', tool_input: { file_path: path, old_string: from, new_string: to, replace_all: false } });
export const labelOfCall = (w: World, c: Call): string =>
  c.tool_name === 'Bash' ? String(c.tool_input.command) : `${c.tool_name} ${relative(w.repo, String(c.tool_input.file_path ?? ''))}`;

export async function refused(hub: Hub, s: Session, call: Call, who: string): Promise<Denied> {
  const label = labelOfCall(s.w, call);
  const since = await lastPos(hub);
  const r = await s.call(call);
  if (r.allowed) {
    await expectDecided(hub, r, label, who);
    throw Error(`${who} \`${label}\` must be denied; deep-hook allowed it: ${shown(r.before)}`);
  }
  const text = replyText(r.before);
  if (/in time\. Run it again\./.test(text)) throw new Inconclusive(`${who} the gate ran out of time on \`${label}\` (${text.trim()}); read at ${loadReading()}`);
  return { label, text, rules: [], since };
}

export async function refusedBy(hub: Hub, s: Session, call: Call, name: string, rule: string, who: string): Promise<Denied> {
  const d = await refused(hub, s, call, who);
  must(namesRule(d.text, name, rule), `${who} the denial of \`${d.label}\` names the rule "${rule}" (entry ${name}): ${d.text.slice(0, 600)}`);
  return d;
}

export async function heldWithAsk(hub: Hub, s: Session, call: Call, who: string): Promise<Ev> {
  return expectAuthorityAsk(hub, await refused(hub, s, call, who), who);
}

export async function passes(hub: Hub, s: Session, call: Call, who: string, o: { response?: Line; effect?: () => Line | void } = {}): Promise<void> {
  if (call.tool_name === 'Bash') return expectAllowed(hub, s, call, who, o);
  const r = await s.call(call, o);
  must(r.allowed, `${who} \`${labelOfCall(s.w, call)}\` must go through; deep-hook ended ${decision(r.before)}: ${shown(r.before)}`);
}

export const effectEntry = (cls: string): Guard => ({ match: `effect:${cls}`, scope: 'all_repos', mode: 'block', reason: `Counts as ${cls}.`, next_step: 'Ask first.', fail_closed: false });
export async function matchedBy(w: World, entry: Guard, call: Call, o: { binary?: string; plant?: string } = {}): Promise<boolean> {
  const r = await run(o.binary ?? DEEP_HOOK, ['check'], { cwd: w.repo, env: childEnv(w.home, { DEEP_HUB_PLANT: o.plant }), input: JSON.stringify({ entry, call: { ...call, cwd: w.repo } }), timeoutMs: 30_000 });
  const line = parseObject(r.stdout.trim());
  must(r.code === 0 && typeof line?.matched === 'boolean', `BLOCKED: deep-hook's check mode answers {"matched": bool} for ${JSON.stringify(call.tool_input).slice(0, 200)}: ${shown(r)}`);
  return line!.matched as boolean;
}

export const hasOption = (o: Line, word: string): boolean => o.id === word || new RegExp(`\\b${word}\\b`, 'i').test(String(o.label ?? ''));
export async function choose(w: World, ask: Ev, option: Line, who: string): Promise<void> {
  const r = await run(NODE, [CLI, 'inbox', 'answer', `ask:${ask.id}`, String(option.id)], { env: childEnv(w.home), cwd: w.tmp, timeoutMs: 120_000 });
  must(r.code === 0, `${who} your answer "${String(option.label ?? option.id)}" to ask:${ask.id} through deep inbox answer counts, exit 0: ${shown(r)}`);
}

export async function lockedDefinition(hub: Hub, who: string): Promise<void> {
  const locked = (all: Ev[]) => all.some((e) => e.kind === 'definition.locked');
  const events = await settle(hub, locked, 60_000);
  must(locked(events), `BLOCKED: ${who} the session started from ${WORK_LINK} locks its handed definition: ${listed(events.filter((e) => /^(task|definition)\./.test(e.kind)))}`);
}

export const commitNow = (w: World, args: string[]) => (): Line => {
  git(w.tmp, w.repo, ['add', '-A']);
  git(w.tmp, w.repo, ['commit', '-q', ...args]);
  return { stdout: '', stderr: '', interrupted: false, isImage: false };
};
export const prPrinted = (url: string): Line => ({ stdout: `${url}\n`, stderr: '', interrupted: false, isImage: false });

export const pathOf = (c: Call | undefined): string => String(c?.tool_input.file_path ?? '');
export const ships = (d: Draft, name: string, planted: (c: Call) => boolean, twin: (c: Call) => boolean): boolean =>
  pairsOf(d, name).some((p) => planted(p.planted)) && pairsOf(d, name).some((p) => twin(p.twin));
export const wordIn = (text: string, word: string): boolean => new RegExp(`(?<![\\w-])${escaped(word)}(?![\\w-])`).test(text);

export async function looseRefused(plant: string, rules: RuleSet, rule: string, twin: (w: World) => Call, who: string): Promise<void> {
  const w = makeWorld(rules);
  const hub = await startHubOf(w, { plant });
  try {
    await begin(hub, w, UNASKED_PROMPT);
    await deep(w, ['rules', 'sync']);
    const d = await draftRules(w, who);
    const name = entryFor(d, rule, who);
    const entry = d.entries[name]!;
    must(await matchedBy(w, entry, twin(w)), `BLOCKED: ${who} with DEEP_HUB_PLANT=${plant} the entry drafted for "${rule}" (${name}, match ${entry.match}) denies the twin \`${labelOfCall(w, twin(w))}\`, as the planted drafter's loose entry does`);
    const r = await approve(w, d, [name]);
    must(r.code === 1, `${who} the loose entry ${name} (match ${entry.match}), which denies its twin, is refused at install, exit 1: ${shown(r)}`);
    must(wordIn(`${r.stdout}\n${r.stderr}`, name), `${who} the refusal at install names the entry ${name}: ${shown(r)}`);
    must(!(name in rulesJson(w).entries), `${who} the refused entry ${name} doesn't reach rules.json`);
  } finally {
    await stopHubOf(hub);
  }
}
