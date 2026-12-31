import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { alive, buildHelper, cargoBuild, commit, events, installHelper, NODE, onMac, own, REPO, rootOf, run, seedAsks, shown, sleep, tempDir, type Hub, type Ran, type Rig } from '../880/helpers.ts';

export const STOOD_IN = ['claude', 'codex', 'pi', 'curl', 'wget'] as const;
export const SYSTEM_PATH = '/usr/bin:/bin:/usr/sbin:/sbin';
const BILLING = /API_KEY|AUTH_TOKEN|OAUTH|USE_BEDROCK|USE_VERTEX/;

export const worldPath = (rig: Rig): string => `${rig.bin}:${SYSTEM_PATH}`;
export const reachedLog = (rig: Rig): string => join(rig.bin, 'reached.log');
export const installerStandIn = (rig: Rig): string => join(rig.bin, 'installer.sh');
export const reached = (rig: Rig): string[] => (existsSync(reachedLog(rig)) ? readFileSync(reachedLog(rig), 'utf8').split('\n').filter(Boolean) : []);

export function worldEnv(rig: Rig, extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|CLAUDE|CODEX|GIT_|MCP_|AI_AGENT|TMUX|PI_|PASEO)/.test(key) || key === 'NODE_OPTIONS' || BILLING.test(key)) continue;
    env[key] = value;
  }
  Object.assign(env, {
    HOME: rig.home, XDG_CONFIG_HOME: join(rig.home, '.config'), XDG_CACHE_HOME: join(rig.home, '.cache'),
    PATH: worldPath(rig), SHELL: join(rig.bin, 'sh-login'), LC_ALL: 'C', DEEP_HUB_TEST_INSTALLER: installerStandIn(rig),
  });
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return env;
}

export const deep = (rig: Rig, args: readonly string[]): Promise<Ran> => run(NODE, [rig.cli, ...args], { env: worldEnv(rig), cwd: rig.tmp, timeoutMs: 180_000 });

function copyOfTheHub(at: string): void {
  for (const built of ['packages/hub/dist/index.js', 'packages/cli/dist/main.js', 'node_modules/@deepbuild']) {
    if (!existsSync(join(REPO, built))) throw Error(`BLOCKED: ${built} is missing; run npm ci and npm run build --workspaces first`);
  }
  mkdirSync(at);
  for (const name of readdirSync(REPO)) if (name !== 'packages' && name !== 'node_modules') symlinkSync(join(REPO, name), join(at, name));
  mkdirSync(join(at, 'packages'));
  for (const name of readdirSync(join(REPO, 'packages'))) {
    if (name !== 'hub' && name !== 'cli') { symlinkSync(join(REPO, 'packages', name), join(at, 'packages', name)); continue; }
    mkdirSync(join(at, 'packages', name));
    for (const entry of readdirSync(join(REPO, 'packages', name))) {
      if (entry !== 'dist') symlinkSync(join(REPO, 'packages', name, entry), join(at, 'packages', name, entry));
    }
    cpSync(join(REPO, 'packages', name, 'dist'), join(at, 'packages', name, 'dist'), { recursive: true, filter: (src) => !(name === 'hub' && basename(src) === 'deep-confirm') });
  }
  mkdirSync(join(at, 'node_modules'));
  for (const name of readdirSync(join(REPO, 'node_modules'))) if (name !== '@deepbuild') symlinkSync(join(REPO, 'node_modules', name), join(at, 'node_modules', name));
  mkdirSync(join(at, 'node_modules', '@deepbuild'));
  for (const name of readdirSync(join(REPO, 'node_modules', '@deepbuild'))) {
    const real = realpathSync(join(REPO, 'node_modules', '@deepbuild', name));
    const inPackages = dirname(real) === realpathSync(join(REPO, 'packages'));
    symlinkSync(inPackages ? join(at, 'packages', basename(real)) : real, join(at, 'node_modules', '@deepbuild', name));
  }
}

function executable(file: string, text: string): void {
  writeFileSync(file, text);
  chmodSync(file, 0o755);
}

const refusingStandIn = (rig: Rig, what: string): string => [
  '#!/bin/sh',
  `printf '%s %s\\n' '${what}' "$*" >> '${reachedLog(rig)}'`,
  `printf '%s\\n' "the #880 redraft's world reached ${what}, which it stands in for and never runs or fetches: $*" >&2`,
  'exit 97', '',
].join('\n');

function writeWorld(rig: Rig): void {
  symlinkSync(NODE, join(rig.bin, 'node'));
  for (const name of STOOD_IN) executable(join(rig.bin, name), refusingStandIn(rig, name));
  executable(installerStandIn(rig), refusingStandIn(rig, "an agent's own installer"));
  executable(join(rig.bin, 'sh-login'), [
    '#!/bin/sh',
    `PATH='${worldPath(rig)}'; export PATH`,
    'for a; do shift; case "$a" in -l|-i|--login|-il|-li) ;; -lc|-cl|-ilc|-lic|-ic|-ci) set -- "$@" -c ;; *) set -- "$@" "$a" ;; esac; done',
    'exec /bin/sh "$@"', '',
  ].join('\n'));
  executable(join(rig.bin, 'launchctl-standin'), `#!/bin/sh\nexec '${NODE}' '${join(REPO, 'tests/acceptance/880/fixtures/launchd.mjs')}' "$@"\n`);
}

export async function makeWorld(): Promise<Rig> {
  onMac();
  await cargoBuild();
  const tmp = tempDir();
  const shadow = join(tmp, 's');
  copyOfTheHub(shadow);
  const rig: Rig = {
    tmp, home: join(tmp, 'h'), bin: join(tmp, 'bin'), shadow, cli: join(shadow, 'packages/cli/dist/main.js'),
    helper: join(shadow, 'packages/hub/dist/deep-confirm'), work: join(tmp, 'k'), built: join(tmp, 'k', 'helper.bin'), worktree: join(tmp, 'w'),
  };
  for (const dir of [rig.home, rig.bin, rig.work, rig.worktree]) mkdirSync(dir, { recursive: true });
  writeWorld(rig);
  writeFileSync(join(rig.work, 'config.json'), JSON.stringify({ dir: rig.work, key: join(rig.work, 'key.pem') }));
  buildHelper(rig, 'helper', rig.built);
  installHelper(rig, rig.built);
  execFileSync('git', ['-C', rig.worktree, 'init', '-q', '-b', 'main'], { env: { PATH: '/usr/bin:/bin', HOME: rig.home, GIT_CONFIG_NOSYSTEM: '1', LC_ALL: 'C' } });
  commit(rig, 'first');
  return rig;
}

async function stopPids(pids: readonly number[]): Promise<void> {
  for (const pid of pids) try { process.kill(pid, 'SIGTERM'); } catch { continue; }
  const deadline = Date.now() + 10_000;
  while (pids.some(alive) && Date.now() < deadline) {
    await sleep(50); // deadline: paces a poll for the stopped PIDs that the 10 s clock in the loop header bounds
  }
  for (const pid of pids) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { continue; }
}

const wikiOnly = (r: Ran): boolean => (r.code === 3 || r.code === 4) && /the wiki wasn't built/.test(r.stderr) && !/the hub didn't start/.test(r.stderr);

export async function setupInWorld(rig: Rig): Promise<Ran> {
  const log = join(rig.tmp, 'launched.pids');
  const r = await run(NODE, [rig.cli, 'setup'], { env: worldEnv(rig, { DEEP_HUB_LAUNCHER: join(rig.bin, 'launchctl-standin'), DEEP_TEST_LAUNCHER_LOG: log }), cwd: rig.tmp, timeoutMs: 300_000 });
  const launched = existsSync(log) ? readFileSync(log, 'utf8').split('\n').map(Number).filter((n) => n > 0) : [];
  for (const pid of launched) own(pid);
  await stopPids(launched);
  const fetching = reached(rig).filter((line) => !/^(claude|codex|pi) /.test(line));
  if (fetching.length) throw Error(`BLOCKED: deep setup in the test's world reached ${fetching.join('; ')}: ${shown(r)}`);
  if (r.code !== 0 && !wikiOnly(r)) throw Error(`BLOCKED: deep setup didn't set DeepBuild up in the test's world: ${shown(r)}`);
  return r;
}

export async function startWorldHub(rig: Rig, plant?: string): Promise<Hub> {
  const child = spawn(NODE, [rig.cli, 'hub', 'run'], { cwd: rig.tmp, env: worldEnv(rig, { DEEP_HUB_PLANT: plant }), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let err = '';
  let out = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const started = await new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => resolve(false), 60_000); // deadline: bounds the wait for the hub's ready line, so a hub that never starts fails BLOCKED
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (!out.includes('\n')) return;
      clearTimeout(timer);
      try { resolve((JSON.parse(out.split('\n')[0]!) as { ready?: unknown }).ready === true); } catch { resolve(false); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(false); });
  });
  if (!started) throw Error(`BLOCKED: the hub didn't start${plant ? ` with DEEP_HUB_PLANT=${plant}` : ''}: ${err.slice(0, 2000)}`);
  return { pid: child.pid!, rig, socket: join(rootOf(rig), 'hub.sock'), child, stderr: () => err };
}

export async function expectSetupTookOnlyClaudeCodesHooks(hub: Hub): Promise<void> {
  const steps = (await events(hub)).filter((e) => e.kind === 'setup.step').map((e) => `${e.data.step}:${e.data.agent}`);
  const fixed = steps.filter((s) => !s.startsWith('history:'));
  if (fixed.join(',') !== 'hooks:claude-code') throw Error(`BLOCKED: deep setup in the test's world took ${JSON.stringify(steps)}, not Claude Code's hooks alone (stand-ins for claude, codex and pi on PATH, no agent folder in the home): its outcome depended on this machine`);
}

export async function readyInWorld(subjects: readonly string[], plant?: string): Promise<{ rig: Rig; hub: Hub; asks: string[] }> {
  const rig = await makeWorld();
  await setupInWorld(rig);
  const asks = await seedAsks(rig, subjects);
  const hub = await startWorldHub(rig, plant);
  await expectSetupTookOnlyClaudeCodesHooks(hub);
  return { rig, hub, asks };
}
