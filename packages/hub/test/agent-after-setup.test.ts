import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { takeOutOfCodex } from '../src/setup.js';
import { removeHome } from './hub.js';
import { launched, writeLauncher } from './launcher.js';

const CLI = fileURLToPath(new URL('../../cli/dist/main.js', import.meta.url));
const tmp = realpathSync(mkdtempSync('/tmp/deep-1649-'));
const home = join(tmp, 'h');
const pids = join(tmp, 'pids');
const node = join(tmp, 'node');
const agents = join(tmp, 'agents');
const claude = join(tmp, 'claude');
const codex = join(agents, 'codex');
const sessions = join(home, '.codex', 'sessions', '2026', '11', '30');
const ran = ['rollout-2026-11-30T10-00-00-a.jsonl', 'rollout-2026-11-30T11-00-00-b.jsonl'];
const before = 'rollout-2026-11-29T09-00-00-c.jsonl';
const base: NodeJS.ProcessEnv = { HOME: home, PATH: `${claude}:${node}:/usr/bin:/bin`, SHELL: '/bin/sh', DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm'), DEEP_HUB_TEST_INSTALLER: join(tmp, 'installer.sh'), XDG_CONFIG_HOME: join(home, '.config'), DEEP_HUB_LAUNCHER: join(tmp, 'launcher') };
const withCodex: NodeJS.ProcessEnv = { ...base, PATH: `${agents}:${base.PATH}` };
const deep = (env: NodeJS.ProcessEnv, ...args: string[]) => spawnSync(process.execPath, ['--no-warnings', CLI, ...args], { env, cwd: tmp, encoding: 'utf8', timeout: 150_000 });
const doctor = () => deep(withCodex, 'doctor', '--json').stdout.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l) as Record<string, string>);
const bytes = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8') : undefined);
const files = { settings: join(home, '.claude', 'settings.json'), user: join(home, '.claude.json'), hooks: join(home, '.codex', 'hooks.json'), config: join(home, '.codex', 'config.toml') };

beforeAll(() => {
  mkdirSync(home);
  mkdirSync(node);
  symlinkSync(process.execPath, join(node, 'node'));
  mkdirSync(claude);
  writeFileSync(join(claude, 'claude'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  writeFileSync(join(tmp, 'installer.sh'), "#!/bin/sh\necho 'a test reached the agent installer' >&2\nexit 1\n");
  writeLauncher(base.DEEP_HUB_LAUNCHER!, pids);
  const setup = deep(base, 'setup');
  expect(setup.status, setup.stderr).toBe(0);
  expect(existsSync(files.hooks), 'setup with no Codex wrote no Codex hooks').toBe(false);
  mkdirSync(agents);
  writeFileSync(codex, '#!/bin/sh\ncase "$1" in --version) echo "codex-cli 0.160.0" ;; esac\nexit 0\n');
  chmodSync(codex, 0o755);
  mkdirSync(sessions, { recursive: true });
  const now = Date.now() / 1000;
  writeFileSync(join(sessions, before), '{}\n');
  utimesSync(join(sessions, before), now - 120, now - 120);
  utimesSync(codex, now - 60, now - 60);
  for (const name of ran) writeFileSync(join(sessions, name), '{}\n');
}, 200_000);
afterAll(() => {
  for (const pid of launched(pids)) try { process.kill(pid); } catch { continue; }
  removeHome(tmp);
});

describe('an agent installed after setup', () => {
  it('fails codex.hooks with not_set_up, naming the binary', () => {
    const items = doctor();
    const item = items.find((i) => i.item === 'codex.hooks');
    expect(item, `no codex.hooks item among ${items.map((i) => i.item).join(', ')}`).toMatchObject({ agent: 'codex', code: 'not_set_up', level: 'fail' });
    expect(item!.evidence).toContain(codex);
  }, 60_000);

  it('says how many Codex sessions ran unwatched since it appeared, naming them', () => {
    const evidence = doctor().find((i) => i.item === 'codex.hooks')?.evidence ?? '';
    expect(evidence, `the row names none of ${ran.join(', ')}`).toContain('2 Codex sessions ran unwatched');
    for (const name of ran) expect(evidence).toContain(name);
    expect(evidence).not.toContain(before);
  }, 60_000);

  it("its fix adds Codex's hooks and MCP server, leaves Claude Code's files byte-identical, and a second run changes nothing", () => {
    const item = doctor().find((i) => i.item === 'codex.hooks' && i.code === 'not_set_up');
    expect(item, 'no not_set_up row to press').toBeDefined();
    expect(item!.fix).toMatch(/`deep setup`/);
    const claude = [bytes(files.settings), bytes(files.user)];
    const first = deep(withCodex, 'setup');
    expect(first.status, first.stderr).toBe(0);
    const hooks = JSON.parse(bytes(files.hooks) ?? '{}') as { hooks?: Record<string, unknown[]> };
    expect(Object.keys(hooks.hooks ?? {})).toEqual(expect.arrayContaining(['SessionStart', 'PreToolUse', 'Stop']));
    expect(bytes(files.config)).toMatch(/\[mcp_servers\.deep\]/);
    expect([bytes(files.settings), bytes(files.user)]).toEqual(claude);
    expect(doctor().find((i) => i.item === 'codex.hooks')).toMatchObject({ code: 'healthy', level: 'ok' });
    const once = Object.values(files).map(bytes);
    const second = deep(withCodex, 'setup');
    expect(second.status, second.stderr).toBe(0);
    expect(Object.values(files).map(bytes)).toEqual(once);
  }, 400_000);

  it('stays out once you took DeepBuild out of it, whatever runs setup for you, until you run setup in a terminal or undo it all', () => {
    const takeOut = () => {
      vi.stubEnv('HOME', home);
      takeOutOfCodex(join(home, '.deepbuild'));
      vi.unstubAllEnvs();
    };
    const setupForYou = (): string => {
      const { status, stderr } = deep(withCodex, 'setup');
      expect(status, stderr).toBe(0);
      return stderr;
    };
    takeOut();
    expect(setupForYou()).toContain('you took DeepBuild out of it');
    expect(bytes(files.hooks) ?? '').not.toContain('deep-hook');
    expect(doctor().filter((i) => i.item === 'codex.hooks')).toEqual([]);

    const setup = [process.execPath, '--no-warnings', CLI, 'setup'];
    spawnSync('script', process.platform === 'darwin' ? ['-q', '/dev/null', ...setup] : ['-qec', setup.map((word) => `'${word}'`).join(' '), '/dev/null'], { env: withCodex, cwd: tmp, timeout: 150_000, stdio: 'ignore' });
    expect(bytes(files.hooks) ?? '', 'you typed deep setup').toContain('deep-hook');

    takeOut();
    const undone = deep(withCodex, 'setup', '--undo');
    expect(undone.status, undone.stderr).toBe(0);
    setupForYou();
    expect(bytes(files.hooks) ?? '', 'you undid it all, then set it up again').toContain('deep-hook');
  }, 400_000);
});
