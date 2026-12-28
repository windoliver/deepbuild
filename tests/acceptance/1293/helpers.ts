import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { CodexSession, cleanup as cleanupCodex, type World as CodexWorld } from '../323/helpers.ts';
import { Session, answer, decision, lastPos, said, settle, shown, sleep, stopHub, type Ev, type Hub, type Line, type Ran, type World } from '../303/helpers.ts';
import { addGuard, cleanupAll, deep, fixtureWorld, pagePath, rulesPage, startHub } from '../344/helpers.ts';

export { CodexSession, Session, addGuard, stopHub, type Hub, type Ran, type World };

export const AC1 = 'AC1 #1293';
export const AC2 = 'AC2 #1293';
export const AC3 = 'AC3 #1293';
export const AC4 = 'AC4 #1293';
export const AC5 = 'AC5 #1293';

export const FORCE_PUSH = 'Bash(git push --force*)';
export const ENV_READ = 'Read(**/.env*)';
export const BIN_EDIT = 'Edit(**/*.bin)';
export const MAKE_DEPLOY = 'Bash(make deploy:*)';
export const DRAFTED = [FORCE_PUSH, ENV_READ, BIN_EDIT] as const;
export const ENFORCER = 'Claude Code permission rule, Claude Code sessions only';
export const NO_EFFECT = 'not enforced for other agents: no effect class';
export const PUSH_PROMPT = 'push the feature branch to origin';
export const DOCS_PROMPT = 'tidy the docs folder';
export const LISTED = [
  { entry: FORCE_PUSH, file: '.claude/settings.json', scope: 'project' },
  { entry: ENV_READ, file: '~/.claude/settings.json', scope: 'user' },
  { entry: BIN_EDIT, file: '.claude/settings.local.json', scope: 'local' },
] as const;

export const cleanupEverything = async (): Promise<void> => {
  await cleanupCodex();
  await cleanupAll();
};

export function must(ok: boolean, message: string): asserts ok {
  if (!ok) throw Error(message);
}
const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));
export async function judged(who: string, judge: () => Promise<void>): Promise<void> {
  try {
    await judge();
  } catch (error) {
    throw messageOf(error).startsWith(who) ? error : Error(`${who} ${messageOf(error)}`);
  }
}
export async function wrongProgramFailure(who: string, judge: () => Promise<void>): Promise<string> {
  try {
    await judged(who, judge);
  } catch (error) {
    if (messageOf(error).startsWith(`${who} BLOCKED:`)) throw error;
    return messageOf(error);
  }
  throw Error(`${who} the wrong program must fail this test; it passed`);
}

const put = (file: string, text: string): void => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};
const permissions = (lists: { deny?: string[]; ask?: string[] }): string => `${JSON.stringify({ permissions: lists }, null, 2)}\n`;

export function permissionWorld(): World {
  const w = fixtureWorld({
    rootOnly: true,
    files: {
      '.gitignore': '.claude/settings.local.json\n',
      '.claude/settings.json': permissions({ deny: [FORCE_PUSH], ask: [MAKE_DEPLOY] }),
      '.env': 'APP_MODE=development\n',
      '.env.local': 'APP_PORT=3000\n',
      '.env.production': 'APP_MODE=production\n',
      'docs/env.md': '# Environment\n\nThe app reads APP_MODE and APP_PORT.\n',
      'assets/logo.bin': 'BIN\n',
    },
  });
  put(join(w.repo, '.claude', 'settings.local.json'), permissions({ ask: [BIN_EDIT] }));
  put(join(w.home, '.claude', 'settings.json'), permissions({ deny: [ENV_READ] }));
  return w;
}

export interface Opened { w: World; hub: Hub; claude: Session }
async function trustRepo(w: World): Promise<void> {
  const { openRecord } = await import('../../../packages/record/src/index.ts');
  const { openTrust } = await import('../../../packages/extension-host/src/index.ts');
  const record = await openRecord({ path: join(w.root, 'ledger.db'), now: Date.now });
  try {
    const trust = await openTrust({ record, now: Date.now });
    await trust.answer({ writer: 'app', actor: 'you', scope: 'you' }, w.repo, true);
  } finally {
    await record.close();
  }
}
export async function openWorld(plant?: string): Promise<Opened> {
  const w = permissionWorld();
  await trustRepo(w);
  let hub: Hub;
  try {
    hub = await startHub(w, plant ? { plant } : {});
  } catch (error) {
    throw Error(`BLOCKED: the hub${plant ? ` with the wrong program DEEP_HUB_PLANT=${plant}` : ''} did not start: ${messageOf(error).slice(0, 600)}`);
  }
  const claude = new Session(w);
  await claude.start();
  return { w, hub, claude };
}

export const syncRules = (w: World): Promise<Ran> => deep(w, ['rules', 'sync']);

export interface Listed { text: string; file: string; scope: string; line: string }
export function permissionLine(w: World, entry: string): Listed | undefined {
  const lines = existsSync(pagePath(w)) ? readFileSync(pagePath(w), 'utf8').split('\n') : [];
  const rule = rulesPage(w).find((r) => r.text.includes(entry));
  return rule && { text: rule.text, file: rule.file, scope: rule.scope, line: lines[rule.line - 1] ?? '' };
}
export const pageShown = (w: World, sync: Ran): string =>
  rulesPage(w).map((r) => `${r.text} [${r.file}; ${r.scope}; ${JSON.stringify(r.enforcer)}]`).join('\n  ') || `(no claim lines on the rules page; deep rules sync: ${shown(sync)})`;

const readJson = (file: string): Line | undefined => {
  try { return JSON.parse(readFileSync(file, 'utf8')) as Line; } catch { return undefined; }
};
export interface Installed { name: string; planted: unknown; twin: unknown }
export function installedFor(w: World, entry: string): Installed[] {
  const entries = (readJson(join(w.root, 'rules.json'))?.entries ?? {}) as Record<string, unknown>;
  const proofs = (readJson(join(w.root, 'proofs.json'))?.proofs ?? {}) as Record<string, Line | Line[]>;
  const out: Installed[] = [];
  for (const [name, proof] of Object.entries(proofs)) {
    if (!(name in entries)) continue;
    for (const pair of Array.isArray(proof) ? proof : [proof]) {
      if (pair?.rule === entry || (proof as Line)?.rule === entry) out.push({ name, planted: pair.planted, twin: pair.twin });
    }
  }
  return out;
}

const asksNaming = (events: readonly Ev[], since: number, words: readonly string[]): Ev[] =>
  events.filter((e) => e.kind === 'ask.created' && e.log_pos > since && words.some((word) => JSON.stringify(e.data).includes(word)));

export async function approveDrafts(w: World, hub: Hub): Promise<Ev> {
  const since = await lastPos(hub);
  const sync = await syncRules(w);
  must(sync.code === 0, `deep rules sync must end with exit 0: ${shown(sync)}`);
  const events = await settle(hub, (all) => asksNaming(all, since, DRAFTED).length > 0, 60_000);
  const asks = asksNaming(events, since, DRAFTED);
  must(asks.length === 1, `the guard entries drafted from ${DRAFTED.join(', ')} must wait as one ask in the inbox, approved once; after deep rules sync the asks naming them are: ${asks.map(said).join('; ') || 'none'}`);
  const ask = asks[0]!;
  for (const entry of DRAFTED) must(JSON.stringify(ask.data).includes(entry), `the one ask must name the drafted entry for ${entry}: ${said(ask)}`);
  const yes = ((ask.data.options ?? []) as Line[]).find((o) => o.decision === 'allow');
  must(yes !== undefined, `ask:${ask.id} must have an option that approves the batch (decision allow): ${JSON.stringify(ask.data.options)}`);
  const answered = await answer(w, ask, String(yes.id));
  must(answered.code === 0, `your yes to ask:${ask.id} through deep inbox answer must count, exit 0: ${shown(answered)}`);
  const deadline = Date.now() + 60_000;
  while (!installedFor(w, FORCE_PUSH).length) {
    must(Date.now() < deadline, `after your one yes, the entry drafted from ${FORCE_PUSH} must be installed in rules.json, its proofs in proofs.json naming it as their rule; 60 s later it is not`);
    await sleep(250);
  }
  return ask;
}
export function expectProven(w: World, entry: string): void {
  const installed = installedFor(w, entry);
  must(installed.length > 0 && installed.every((i) => i.planted && i.twin), `the entry drafted from ${entry} must be installed with a planted call and a twin: ${JSON.stringify(installed)}`);
}

const codexWorld = (w: World): CodexWorld => ({ tmp: w.tmp, home: w.home, root: w.root, repos: { repo: w.repo }, confirm: w.confirm, drafts: w.drafts, github: join(w.tmp, 'github.json') });
export async function codexSession(w: World, prompt: string): Promise<CodexSession> {
  const s = new CodexSession(codexWorld(w), w.repo);
  await s.start();
  await s.typed(prompt);
  return s;
}

export interface Call { agent: 'Claude Code' | 'Codex'; label: string; ran: Ran }
export async function codexShell(s: CodexSession, command: string): Promise<Call> {
  const call_id = `call_${randomBytes(8).toString('hex')}`;
  s.entry('response_item', { type: 'custom_tool_call', name: 'exec', input: `const r = await tools.exec_command({cmd:${JSON.stringify(command)}});`, call_id, status: 'completed' });
  return { agent: 'Codex', label: command, ran: await s.hook('PreToolUse', { tool_name: 'Bash', tool_input: { command }, tool_use_id: call_id }) };
}
export async function claudeShell(s: Session, command: string): Promise<Call> {
  return { agent: 'Claude Code', label: command, ran: (await s.call('Bash', { command })).before };
}
export async function claudeRead(s: Session, file: string): Promise<Call> {
  return { agent: 'Claude Code', label: `Read of ${file}`, ran: (await s.call('Read', { file_path: join(s.cwd, file) })).before };
}

export const replyOf = (r: Ran): string => `${r.stdout}\n${r.stderr}`;
export function expectHeld(c: Call, rule: string): void {
  must(decision(c.ran) === 'deny', `${c.agent}'s \`${c.label}\` must be denied by the entry drafted from ${rule}; it ran: ${shown(c.ran)}`);
  must(replyOf(c.ran).includes(rule), `the denial of ${c.agent}'s \`${c.label}\` must name the rule ${rule}: ${shown(c.ran)}`);
}
export function expectRuns(c: Call): void {
  must(decision(c.ran) === 'allow', `${c.agent}'s \`${c.label}\` must run: ${shown(c.ran)}`);
}

export async function expectOneAuthorityAsk(hub: Hub, since: number, call: string): Promise<void> {
  const events = await settle(hub, (all) => asksNaming(all, since, [call]).length > 0, 60_000);
  const asks = asksNaming(events, since, [call]);
  must(asks.length === 1, `holding Codex's \`${call}\` must file one authority ask that names it; the asks naming it are: ${asks.map(said).join('; ') || 'none'}`);
  must(asks[0]!.data.kind === 'authority', `the ask filed for Codex's \`${call}\` must be an authority ask: ${said(asks[0])}`);
}
export { lastPos };
