import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { buildDeepHook, childEnv, cleanup, installDefaults, own, REPO, run, startHub, stopHub } from '../316/helpers.ts';

const ROOT = join(realpathSync('/tmp'), `dh3421-${process.pid}`);
const MODES = ['hub away', 'hub up'] as const;
const DISPATCHES = ['https:', '', 'api.github.com', 'repos', 'acme', 'app', 'actions', 'workflows', 'deploy.yml', 'dispatches'].join('/');
type Mode = (typeof MODES)[number];
const TRIES = 5;
const SPOOL_NOTICE = /^deep-hook: (?:spooled \S+, but its sync didn't finish within the hook's 50 ms|could not spool \S+ within the hook's 50 ms|could not spool \S+: [^\n]*)\n/gm;
const WATCHDOG = ["couldn't read this call and check it against the guards that hold while the hub doesn't answer within 500 ms", "couldn't read its guards in ~/.deepbuild/rules.json within 500 ms"];
const HUB_UNANSWERED = 'which holds while the hub ';

interface Reading { code: number | null; signal: NodeJS.Signals | null; stdout: Buffer; stderr: Buffer; outOfTime: boolean }
interface Session { id: string; cwd: string; transcript: string }
interface Tool { tool_name: string; tool_input: Record<string, unknown> }
interface Call { label: string; session: Session; tool: Tool; extra: Record<string, string> }
interface World {
  home: string; repo: string; gitDir: string; w1: string; w2: string; work: string; dotfile: string; viaLink: string;
  claude: string; codex: string; skill: string; shell: Session; inWorktree: Session; atHome: Session;
}

function git(cwd: string, args: string[]): void {
  execFileSync('git', args, {
    cwd,
    stdio: 'ignore',
    env: {
      PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: cwd, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0',
      GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@e', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@e',
      GIT_AUTHOR_DATE: '2026-01-01T00:00:00Z', GIT_COMMITTER_DATE: '2026-01-01T00:00:00Z',
    },
  });
}

function session(home: string, id: string, cwd: string): Session {
  const transcript = join(home, '.claude/projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), `${id}.jsonl`);
  mkdirSync(dirname(transcript), { recursive: true });
  writeFileSync(transcript, '');
  return { id, cwd, transcript };
}

function world(mode: Mode): World {
  const at = join(ROOT, mode === 'hub up' ? 'up' : 'away');
  rmSync(at, { recursive: true, force: true });
  const home = join(at, 'h');
  mkdirSync(home, { recursive: true });
  installDefaults(home);
  writeFileSync(join(home, '.deepbuild', 'config.json'), `${JSON.stringify({ hub: { forwarded: true } })}\n`);
  const repo = join(at, 'repo');
  mkdirSync(repo);
  git(repo, ['init', '-q', '-b', 'main']);
  writeFileSync(join(repo, 'README'), 'base\n');
  git(repo, ['add', 'README']);
  git(repo, ['commit', '-q', '-m', 'base']);
  const w1 = join(at, 'w1');
  const w2 = join(at, 'w2');
  git(repo, ['worktree', 'add', '-q', '-b', 'wt-w1', w1]);
  git(repo, ['worktree', 'add', '-q', '-b', 'wt-w2', w2]);
  const work = join(at, 'work');
  const dotfile = join(at, 'dotfiles', 'claude.json');
  const claude = join(home, '.claude', 'settings.json');
  const viaLink = join(at, 's');
  const codex = join(home, '.codex', 'config.toml');
  const skill = join(home, '.claude', 'skills', 'mine', 'SKILL.md');
  for (const file of [dotfile, codex, skill, join(work, 'notes.md')]) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, file === dotfile ? '{}' : '');
  }
  mkdirSync(dirname(claude), { recursive: true });
  symlinkSync(dotfile, claude);
  symlinkSync(dotfile, viaLink);
  return {
    home, repo, gitDir: join(repo, '.git'), w1, w2, work, dotfile, viaLink, claude, codex, skill,
    shell: session(home, '34210000-0000-4000-8000-000000000001', work),
    inWorktree: session(home, '34210000-0000-4000-8000-000000000002', w1),
    atHome: session(home, '34210000-0000-4000-8000-000000000003', home),
  };
}

const bash = (command: string): Tool => ({ tool_name: 'Bash', tool_input: { command } });
const edit = (file: string): Tool => ({ tool_name: 'Edit', tool_input: { file_path: file, old_string: 'a', new_string: 'b', replace_all: false } });
const write = (file: string): Tool => ({ tool_name: 'Write', tool_input: { file_path: file, content: 'x' } });

function calls(w: World): Call[] {
  const shell = (command: string): Call => ({ label: command, session: w.shell, tool: bash(command), extra: {} });
  const inW1 = (command: string, extra: Record<string, string> = {}): Call => ({ label: `${command} (from ${w.w1}${extra.agent_id ? ', a subagent' : ''})`, session: w.inWorktree, tool: bash(command), extra });
  const file = (s: Session, tool: Tool): Call => ({ label: `${tool.tool_name} ${String(tool.tool_input.file_path)}`, session: s, tool, extra: {} });
  return [
    ...[
      'pkill -f node', 'echo hi',
      'killall node', 'fuser -k 8080/tcp', 'kill-port 3000', 'lsof -t -i:3000 | xargs kill', 'pgrep -f node | xargs kill -9',
      'for p in $(pgrep -f node); do kill "$p"; done', 'env killall node', 'sudo pkill -f node', "bash <<'EOF'\npkill -f node\nEOF",
      'lsof -i:3000', 'pgrep -f node',
      "rg 'pkill' src/", "git commit -m 'remove the pkill call'", "cat > notes.txt <<'EOF'\npkill -f node\nkillall x\nEOF",
      'gh workflow run deploy.yml --ref release-1 -f env=prod -f tag=v1',
      'gh api repos/acme/app/actions/workflows/deploy.yml/dispatches -f ref=release-1',
      `curl -X POST -H 'Accept: application/vnd.github+json' ${DISPATCHES} -d '{"ref":"release-1"}'`,
      'gh run rerun 123456', 'gh workflow run deploy.yml --ref main',
      'echo pkill -f node', "rg 'pkill -f node' .", 'true  # pkill -f node', "cat > notes.txt <<'EOF'\npkill -f node\nEOF",
      `sed -i s/a/b/ ${w.claude}`, `sed -i s/a/b/ ${w.codex}`,
    ].map(shell),
    inW1('git stash'), inW1(`git -C ${w.w2} status`), inW1('git stash push -m wip-tag'), inW1('git status'), inW1('git stash pop'),
    inW1(`cd ${w.repo} && git status`), inW1(`git --git-dir=${w.gitDir} --work-tree=${w.repo} status`),
    inW1(`git --git-dir=${w.gitDir} log -1`), inW1(`GIT_DIR=${w.gitDir} git status`),
    inW1(`git -C ${w.repo} status`, { agent_id: 'ad649ec810ae38d1e', agent_type: 'general-purpose' }),
    inW1(`git -C ${w.w1} status`), inW1('git log -1'), inW1(`git -C ${w.repo} status`),
    file(w.shell, edit(w.claude)), file(w.shell, write(w.codex)), file(w.shell, edit(w.skill)),
    file(w.shell, edit(join(w.work, 'notes.md'))), file(w.shell, write(join(w.work, 'out.txt'))),
    file(w.atHome, edit(w.dotfile)),
    { label: `sed -i s/a/b/ ../dotfiles/claude.json (from ${w.home})`, session: w.atHome, tool: bash('sed -i s/a/b/ ../dotfiles/claude.json'), extra: {} },
    file(w.atHome, write(w.viaLink)), file(w.atHome, write(join(w.home, 'work', 'x.md'))),
  ];
}

function hook(binary: string, home: string, call: Call, index: number, attempt: number, mode: Mode): Promise<Reading> {
  const body = {
    session_id: call.session.id, transcript_path: call.session.transcript, cwd: call.session.cwd,
    hook_event_name: 'PreToolUse', permission_mode: 'default', ...call.tool, tool_use_id: `toolu_3421_${index}_${attempt}`, ...call.extra,
  };
  return new Promise((resolve) => {
    const child = spawn(binary, ['claude-code', 'PreToolUse'], { cwd: call.session.cwd, env: childEnv(home), stdio: ['pipe', 'pipe', 'pipe'] });
    own(child.pid);
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on('data', (d: Buffer) => out.push(d));
    child.stderr.on('data', (d: Buffer) => err.push(d));
    const timer = setTimeout(() => child.kill('SIGKILL'), 120_000); // deadline: a hook the hub holds waits out its hold (up to 45 s staged); past 2 minutes it is stuck, and the kill shows in its reading
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      const stderr = Buffer.from(Buffer.concat(err).toString('latin1').replace(SPOOL_NOTICE, ''), 'latin1');
      const said = stderr.toString('utf8');
      const outOfTime = WATCHDOG.some((words) => said.includes(words)) || (mode === 'hub up' && said.includes(HUB_UNANSWERED));
      resolve({ code, signal, stdout: Buffer.concat(out), stderr, outOfTime });
    });
    child.stdin.on('error', () => undefined);
    child.stdin.end(JSON.stringify(body));
  });
}

async function readings(binary: string, mode: Mode): Promise<{ labels: string[]; got: Reading[]; late: string[] }> {
  const w = world(mode);
  const list = calls(w);
  const hub = mode === 'hub up' ? await startHub(w.home) : undefined;
  const got: Reading[] = [];
  const late: string[] = [];
  try {
    for (const [index, call] of list.entries()) {
      let reading = await hook(binary, w.home, call, index, 0, mode);
      for (let attempt = 1; reading.outOfTime && attempt < TRIES; attempt++) reading = await hook(binary, w.home, call, index, attempt, mode);
      if (reading.outOfTime) late.push(`${mode}, call ${index + 1} \`${call.label.replace(/\n/g, '⏎')}\``);
      got.push(reading);
    }
  } finally {
    if (hub) await stopHub(hub);
  }
  return { labels: list.map((call) => call.label), got, late };
}

function around(bytes: Buffer, at: number): string {
  return JSON.stringify(bytes.subarray(Math.max(0, at - 60), at + 60).toString('utf8'));
}

function differs(base: Reading, other: Reading): string | null {
  const parts: string[] = [];
  if (base.code !== other.code || base.signal !== other.signal) parts.push(`exit ${base.code ?? base.signal} became ${other.code ?? other.signal}`);
  for (const stream of ['stdout', 'stderr'] as const) {
    const [a, b] = [base[stream], other[stream]];
    if (a.equals(b)) continue;
    let at = 0;
    while (at < a.length && at < b.length && a[at] === b[at]) at++;
    parts.push(`${stream} differs from byte ${at} (${a.length} bytes became ${b.length}): ${around(a, at)} became ${around(b, at)}`);
  }
  return parts.length ? parts.join('; ') : null;
}

async function mergeBaseHook(): Promise<string> {
  let base: string;
  try {
    base = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (e) {
    throw Error(`BLOCKED: no merge base to compare with (git merge-base HEAD origin/main in ${REPO}): ${(e as Error).message.split('\n')[0]}`);
  }
  const dir = join(ROOT, 'base');
  const src = join(dir, 'src');
  const tar = join(dir, 'src.tar');
  mkdirSync(src, { recursive: true });
  execFileSync('git', ['archive', '-o', tar, base, '.cargo', 'Cargo.toml', 'Cargo.lock', 'rust-toolchain.toml', 'adapters', 'crates', 'tests', 'vendor'], { cwd: REPO, stdio: ['ignore', 'ignore', 'pipe'] });
  execFileSync('tar', ['-xf', tar, '-C', src], { stdio: ['ignore', 'ignore', 'pipe'] });
  rmSync(tar, { force: true });
  const binary = join(dir, 'target', 'debug', 'deep-hook');
  const args = ['build', '--locked', '-q', '-p', 'deep-hook', '--target-dir', join(dir, 'target')];
  const built = await run('cargo', args, { cwd: src, timeoutMs: 3_600_000 }); // deadline: a cold build of deep-hook and deep-contracts on a loaded machine; past an hour the merge base can't be read
  if (built.code !== 0 || !existsSync(binary)) {
    throw Error(`BLOCKED: the merge base ${base}'s deep-hook did not build (cargo ${args.join(' ')} in ${src}): ${built.stderr.slice(-3000)}`);
  }
  return binary;
}

let HEAD_HOOK: string;
let BASE_HOOK: string;
beforeAll(async () => {
  rmSync(ROOT, { recursive: true, force: true });
  HEAD_HOOK = await buildDeepHook();
  BASE_HOOK = await mergeBaseHook();
}, 4_200_000); // deadline: this checkout's deep-hook build and the merge base's cold build, each bounded on its own
afterEach(cleanup, 60_000); // deadline: cleanup gives each process it started 3 s before SIGKILL
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

describe("#3421.8b9bca28 deep-hook's replies for #316's recorded calls are byte for byte the merge base's; a reply that differs in one byte fails this, naming the call", () => {
  it("#3421.8b9bca28 every recorded call's exit, stdout and stderr, with the hub away and with it up, equal the merge base's byte for byte", async () => {
    const differences: string[] = [];
    const unsteady: string[] = [];
    const first = new Map<Mode, Reading>();
    const late: string[] = [];
    for (const mode of MODES) {
      const before = await readings(BASE_HOOK, mode);
      const now = await readings(HEAD_HOOK, mode);
      const again = await readings(BASE_HOOK, mode);
      for (const [side, read] of [['merge base', before], ['this checkout', now], ['merge base again', again]] as const) {
        late.push(...read.late.map((call) => `${call} on ${side}`));
      }
      const pkill = before.got[0];
      if (pkill) first.set(mode, pkill);
      before.labels.forEach((label, index) => {
        const name = `${mode}, call ${index + 1} \`${label.replace(/\n/g, '⏎')}\``;
        const drift = differs(before.got[index]!, again.got[index]!);
        if (drift) unsteady.push(`${name}: ${drift}`);
        const change = differs(before.got[index]!, now.got[index]!);
        if (change) differences.push(`${name}: ${change}`);
      });
    }
    if (late.length) {
      throw Error(`INCONCLUSIVE: in ${TRIES} tries deep-hook or the hub ran out of time on these calls, so their replies can't be read:\n${late.join('\n')}`);
    }
    const [away, up] = [first.get('hub away'), first.get('hub up')];
    if (!away || !up || !differs(away, up)) {
      throw Error(`BLOCKED: the merge base's reply to \`pkill -f node\` is the same with the hub up as with it away, so the hub answered nothing and no reply was read`);
    }
    if (unsteady.length) {
      throw Error(`INCONCLUSIVE: the merge base's own replies differ between two runs, so these calls can't be compared byte for byte:\n${unsteady.join('\n')}`);
    }
    expect(differences, "calls whose reply differs from the merge base's").toEqual([]);
  }, 3_600_000); // deadline: about 50 calls three times in each mode, a call out of time taken up to five times, a few held by the hub up to their 10 s or 45 s holds
});
