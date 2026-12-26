// What the core reads about a Claude Code session beside its hooks (#18): what it loads at its start, each with a
// digest; the short briefing it gets then; and the commits made in its worktree, read from git's own files.
import { createHash } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { parseYaml } from './yaml.js';
import { run } from './children.js';
import { agentOf, loadedAtStart } from './rule-load.js';
import { isRecord as isObj } from '@deepbuild/contracts';
import type { SessionRoute } from '@deepbuild/adapters';

type Obj = Record<string, unknown>;
interface Load { kind: 'instructions' | 'skill' | 'hooks' | 'mcp'; name: string; source: string; digest: string }

const sha = (parts: (string | Buffer)[]): string => {
  const hash = createHash('sha256');
  for (const part of parts) hash.update(part);
  return `sha256:${hash.digest('hex')}`;
};
const text = (file: string): Promise<string | undefined> => readFile(file, 'utf8').catch(() => undefined);
const json = async (file: string): Promise<Obj | undefined> => {
  const raw = await text(file);
  try { const value: unknown = raw === undefined ? undefined : JSON.parse(raw); return isObj(value) ? value : undefined; } catch { return undefined; }
};
/** Every file under a folder, sorted, with its path from the folder: a skill's digest covers all of them. */
async function files(dir: string, at = ''): Promise<string[]> {
  const entries = await readdir(join(dir, at), { withFileTypes: true }).catch(() => []);
  const out: string[] = [];
  for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (e.isDirectory()) out.push(...await files(dir, join(at, e.name)));
    else if (e.isFile()) out.push(join(at, e.name));
  }
  return out;
}
/** The folders from `cwd` up to the root. */
const upFrom = (cwd: string): string[] => {
  const out: string[] = [];
  for (let dir = resolve(cwd); ; dir = dirname(dir)) {
    out.push(dir);
    if (dirname(dir) === dir) return out;
  }
};

/**
 * What a session in `cwd` loads: instruction files, skills, hook settings and MCP servers, each digested. The instruction
 * files are the ones its agent's facts' rule-load entry says it loads at its start (#1514), AGENTS.md and path-scoped
 * rules included; for an agent with no entry, the CLAUDE.md files from `cwd` up.
 */
export async function loadsOf(cwd: string, agent?: string): Promise<Load[]> {
  const claude = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');
  const out: Load[] = [];
  const instructions = (agent === undefined ? undefined : loadedAtStart(agentOf(agent), cwd))
    ?? [join(claude, 'CLAUDE.md'), ...upFrom(cwd).flatMap((d) => [join(d, 'CLAUDE.md'), join(d, 'CLAUDE.local.md'), join(d, '.claude', 'CLAUDE.md')])];
  for (const file of instructions) {
    const body = await text(file);
    if (body !== undefined) out.push({ kind: 'instructions', name: file.slice(file.lastIndexOf('/') + 1), source: file, digest: sha([body]) });
  }
  for (const root of [join(claude, 'skills'), join(cwd, '.claude', 'skills')]) {
    for (const name of (await readdir(root).catch(() => [])).sort()) {
      const dir = join(root, name);
      const inside = await files(dir);
      if (!inside.includes('SKILL.md')) continue;
      const parts: (string | Buffer)[] = [];
      for (const file of inside) parts.push(file, '\0', await readFile(join(dir, file)).catch(() => Buffer.alloc(0)), '\0');
      out.push({ kind: 'skill', name, source: join(dir, 'SKILL.md'), digest: sha(parts) });
    }
  }
  for (const file of [join(claude, 'settings.json'), join(cwd, '.claude', 'settings.json'), join(cwd, '.claude', 'settings.local.json')]) {
    const settings = await json(file);
    if (settings && isObj(settings.hooks)) out.push({ kind: 'hooks', name: file.slice(file.lastIndexOf('/') + 1), source: file, digest: sha([JSON.stringify(settings.hooks)]) });
  }
  const user = await json(join(homedir(), '.claude.json'));
  const project = user && isObj(user.projects) && isObj(user.projects[cwd]) ? user.projects[cwd] : {};
  const shared = await json(join(cwd, '.mcp.json'));
  const configs: [string, unknown][] = [[`${join(homedir(), '.claude.json')} (user)`, user?.mcpServers], [`${join(homedir(), '.claude.json')} (local)`, project.mcpServers], [join(cwd, '.mcp.json'), shared?.mcpServers]];
  for (const [source, servers] of configs) {
    if (!isObj(servers)) continue;
    for (const [name, config] of Object.entries(servers)) out.push({ kind: 'mcp', name, source, digest: sha([JSON.stringify(config)]) });
  }
  return out;
}

/**
 * The short briefing an agent gets at its session's start: its repo's active checks, as the nearest
 * .deepbuild/done.yaml names them, and how to declare a claim.
 */
export async function briefing(cwd: string): Promise<string> {
  let checks: string[] = [];
  let environment = false;
  for (const dir of upFrom(cwd)) {
    const raw = await text(join(dir, '.deepbuild', 'done.yaml'));
    if (raw === undefined) continue;
    let spec: unknown;
    try { spec = parseYaml(raw); } catch { break; }
    const claims = isObj(spec) && isObj(spec.claims) ? Object.values(spec.claims) : [];
    checks = [...new Set(claims.flatMap((c) => (isObj(c) && Array.isArray(c.checks) ? c.checks.map(String) : [])))];
    if (!checks.length && isObj(spec) && isObj(spec.checks)) checks = Object.keys(spec.checks);
    environment = isObj(spec) && isObj(spec.environment);
    break;
  }
  const active = checks.length ? `Active checks in this repo: ${checks.join(', ')}.` : 'No checks are active in this repo yet.';
  // The repo's stack, as its environment block sets it up (#332): started for you, its keys loaded by reference.
  const stack = environment
    ? ' Start this repo\'s stack with `deep env up` and stop it with `deep env down`; DeepBuild leases its ports, accounts and screens to this session and loads its credentials into the stack itself, so don\'t read, print or copy keys or the files that hold them.'
    : '';
  return `DeepBuild is watching this session. ${active}${stack} When you finish a piece of work, declare it with the deep_claim tool (say what you claim is done); the checks' results decide its verdict, never your own words about it.`;
}

/** The git folder of the repo `cwd` is in, the common folder its refs live in (a worktree's differs), and its top folder. */
export async function gitDirs(cwd: string): Promise<{ git: string; common: string; top: string } | undefined> {
  for (const dir of upFrom(cwd)) {
    const dotgit = join(dir, '.git');
    const info = await stat(dotgit).catch(() => undefined);
    if (!info) continue;
    if (info.isDirectory()) return { git: dotgit, common: dotgit, top: dir };
    const pointer = /^gitdir: (.+)$/m.exec((await text(dotgit)) ?? '');
    if (!pointer) return undefined;
    const git = resolve(dir, pointer[1]!.trim());
    const common = await text(join(git, 'commondir'));
    return { git, common: common ? resolve(git, common.trim()) : git, top: dir };
  }
  return undefined;
}
/** The commit `cwd`'s worktree has checked out, and its branch (null when detached), read from git's files. */
export async function headOf(cwd: string): Promise<{ sha: string; branch: string | null } | undefined> {
  const dirs = cwd ? await gitDirs(cwd) : undefined;
  if (!dirs) return undefined;
  const head = ((await text(join(dirs.git, 'HEAD'))) ?? '').trim();
  if (/^[0-9a-f]{40}$/.test(head)) return { sha: head, branch: null };
  const ref = /^ref: (refs\/\S+)$/.exec(head)?.[1];
  if (!ref) return undefined;
  const loose = ((await text(join(dirs.git, ref))) ?? (await text(join(dirs.common, ref))) ?? '').trim();
  const packed = loose || (((await text(join(dirs.common, 'packed-refs'))) ?? '').split('\n').find((l) => l.endsWith(` ${ref}`))?.slice(0, 40) ?? '');
  return /^[0-9a-f]{40}$/.test(packed) ? { sha: packed, branch: ref.replace(/^refs\/heads\//, '') } : undefined;
}
export async function uncommittedIn(cwd: string): Promise<number> {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  const r = await run('git', ['-C', cwd, 'status', '--porcelain', '--untracked-files=no', '--ignore-submodules=all'], { env, timeout: 10_000 });
  return r.error ? 0 : r.stdout.split('\n').filter(Boolean).length;
}
/** The commits from `from` (exclusive) to `to`, oldest first; just `to` when `from` isn't one of its ancestors. */
export async function commitsBetween(cwd: string, from: string, to: string): Promise<string[]> {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  const r = await run('git', ['-C', cwd, 'rev-list', '--reverse', '--max-count=100', `${from}..${to}`], { env, timeout: 10_000 });
  const list = r.error ? [] : r.stdout.split('\n').filter((l) => /^[0-9a-f]{40}$/.test(l));
  return list.length ? list : [to];
}
const MADE = /^(?:commit|revert|am)\b|^(?!.*: fast-forward$)(?:cherry-pick: |(?:merge|pull)\b.*: (?:Merge made by|In-index merge)|(?:rebase|pull)\b.* \((?:pick|reword|edit|squash|fixup|merge|continue)\): )/i;
export const madeBy = (headLog: string, shas: readonly string[]): string[] => {
  const made = new Set(headLog.split('\n').filter((l) => MADE.test(l.slice(41))).map((l) => l.slice(0, 40)));
  return shas.filter((s) => made.has(s));
};
export async function madeIn(cwd: string, shas: readonly string[]): Promise<string[]> {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  const r = await run('git', ['-C', cwd, 'log', '-g', '--no-show-signature', '--max-count=1000', '--format=%H %gs', 'HEAD'], { env, timeout: 10_000 });
  return r.error ? [] : madeBy(r.stdout, shas);
}
/**
 * Of `shas`, those no remote-tracking branch of `cwd`'s repo holds (#2019), in one walk from them that stops at every
 * remote ref; a commit the repo no longer has counts as none. Undefined when git can't read the repo.
 */
export async function unpushedOf(cwd: string, shas: readonly string[]): Promise<string[] | undefined> {
  if (!shas.length) return [];
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  const r = await run('git', ['-C', cwd, 'rev-list', '--ignore-missing', '--max-count=1000', ...shas, '--not', '--remotes'], { env, timeout: 10_000 });
  if (r.error) return undefined;
  const out = new Set(r.stdout.split('\n'));
  return shas.filter((s) => out.has(s));
}

export async function routeOf(record: { raw(query: string, params?: readonly (string | number | null)[]): Promise<unknown[]> }, session: string | null): Promise<SessionRoute | null> {
  if (!session) return null;
  const rows = (await record.raw(`SELECT json_extract(data, '$.route') AS route FROM events WHERE session_id = ? AND kind = 'session.start' ORDER BY log_pos`, [session])) as { route: string | null }[];
  if (!rows.length) return null;
  const route: SessionRoute = {};
  for (const row of rows) {
    const read: unknown = row.route ? JSON.parse(row.route) : undefined;
    if (typeof read !== 'object' || read === null) return null;
    for (const [key, set] of Object.entries(read)) if (typeof set === 'boolean') route[key] = route[key] === true || set;
  }
  return route;
}
