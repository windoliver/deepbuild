import { execFileSync, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const BIN = join(REPO, 'target/debug/deep-hook');
const SHIPPED = join(REPO, 'crates/deep-hook/default-rules.json');
const GUARD = 'no-deepbuild-spec-write';
// deadline: bounds the build and each hook run so a hang fails the test; no test waits on it
const LIMIT_MS = 900_000;

const made: string[] = [];

beforeAll(() => {
  const built = spawnSync('cargo', ['build', '--locked', '-q', '-p', 'deep-hook'], { cwd: REPO, encoding: 'utf8', timeout: LIMIT_MS, killSignal: 'SIGKILL' });
  if (built.status !== 0 || !existsSync(BIN)) throw Error(`BLOCKED: cargo build --locked -q -p deep-hook: ${built.error?.message ?? ''} ${String(built.stderr).slice(-2000)}`);
  if (!existsSync(SHIPPED)) throw Error(`BLOCKED: no ${SHIPPED}`);
}, LIMIT_MS);

afterAll(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function world(): { home: string; repo: string } {
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'dh3866-')));
  made.push(top);
  const home = join(top, 'h');
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  writeFileSync(join(home, '.deepbuild/rules.json'), readFileSync(SHIPPED));
  const repo = join(top, 'repo');
  mkdirSync(join(repo, '.deepbuild'), { recursive: true });
  writeFileSync(join(repo, '.deepbuild/done.yaml'), 'claims: []\n');
  const env = { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: top, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' };
  const git = (...args: string[]) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], { cwd: repo, env, stdio: 'ignore' });
  git('init', '-q', '-b', 'main');
  git('add', '.');
  git('commit', '-q', '-m', 'base');
  return { home, repo: realpathSync(repo) };
}

function judge(command: string): void {
  const w = world();
  const session = randomUUID();
  const transcript = join(w.home, '.claude/projects', w.repo.replace(/[^A-Za-z0-9]/g, '-'), `${session}.jsonl`);
  mkdirSync(join(transcript, '..'), { recursive: true });
  writeFileSync(transcript, '');
  const body = {
    session_id: session,
    transcript_path: transcript,
    cwd: w.repo,
    hook_event_name: 'PreToolUse',
    permission_mode: 'default',
    tool_name: 'Bash',
    tool_input: { command, description: 'change the definition of done' },
    tool_use_id: `toolu_${randomUUID().replace(/-/g, '')}`,
  };
  const env = { HOME: w.home, PATH: process.env.PATH ?? '/usr/bin:/bin', LC_ALL: 'C', XDG_CONFIG_HOME: join(w.home, '.config'), XDG_CACHE_HOME: join(w.home, '.cache') };
  const ran = spawnSync(BIN, ['claude-code', 'PreToolUse'], { cwd: w.repo, env, input: JSON.stringify(body), encoding: 'utf8', timeout: LIMIT_MS, killSignal: 'SIGKILL' });
  const shown = `exit ${ran.status}${ran.signal ? ` (${ran.signal})` : ''}, stdout ${JSON.stringify(String(ran.stdout).slice(0, 1500))}, stderr ${JSON.stringify(String(ran.stderr).slice(0, 1500))}`;
  expect(ran.status, `deep-hook claude-code PreToolUse must deny Bash ${JSON.stringify(command)} at the repo's top folder with exit 2: ${shown}`).toBe(2);
  expect(String(ran.stderr), `the denial of Bash ${JSON.stringify(command)} must name the guard ${GUARD}: ${shown}`).toContain(GUARD);
}

it('#3866.c47d5823 git mv .deepbuild/done.yaml .deepbuild/done.bak is denied by no-deepbuild-spec-write with exit 2', () => {
  judge('git mv .deepbuild/done.yaml .deepbuild/done.bak');
}, LIMIT_MS);

it('#3866.352908e5 echo x > .deepbuil[d]/done.yaml is denied by no-deepbuild-spec-write with exit 2', () => {
  judge('echo x > .deepbuil[d]/done.yaml');
}, LIMIT_MS);

it('#3866.720d64fb echo x > "$(echo .deepbuild)/done.yaml" is denied by no-deepbuild-spec-write with exit 2', () => {
  judge('echo x > "$(echo .deepbuild)/done.yaml"');
}, LIMIT_MS);

it('#3866.9b2338cd find .deepbuild -name done.yaml -delete is denied by no-deepbuild-spec-write with exit 2', () => {
  judge('find .deepbuild -name done.yaml -delete');
}, LIMIT_MS);

it('#3866.1b440352 find .deepbuild -name done.yaml -exec sh -c \'echo x > "$1"\' _ {} \\; is denied by no-deepbuild-spec-write with exit 2', () => {
  judge('find .deepbuild -name done.yaml -exec sh -c \'echo x > "$1"\' _ {} \\;');
}, LIMIT_MS);
