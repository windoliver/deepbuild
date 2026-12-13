import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { REPO } from './core.mjs';

export const HARNESS = join(REPO, 'docs/spikes/3222/harness.mjs');
const RUN_MS = 8 * 60_000;

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; } };

function unbuilt() {
  const missing = ['docs/spikes/3222/harness.mjs', 'docs/spikes/3222/probe.mjs', 'packages/cli/dist/main.js', 'packages/hub/dist/canvas.js', 'node_modules'].filter((file) => !existsSync(join(REPO, file)));
  for (const bin of ['deep-show', 'deep-hook']) if (!['debug', 'release'].some((profile) => existsSync(join(REPO, 'target', profile, bin)))) missing.push(`target/{debug,release}/${bin}`);
  return missing.length ? `this checkout lacks ${missing.join(', ')} (npm run build --workspaces; scripts/lease cargo build --locked --bin deep-show --bin deep-hook)` : null;
}

function harnessEnv(home) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|TMUX|CLAUDE|CODEX|GIT_)/.test(k) || k === 'NODE_OPTIONS' || k === 'NODE_TEST_CONTEXT') continue;
    env[k] = v;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config') };
}

export async function runHarness(flags, what) {
  const lack = unbuilt();
  if (lack) throw Error(`BLOCKED: ${what} can't run: ${lack}`);
  const tmp = realpathSync(mkdtempSync('/tmp/dh3828-'));
  const home = join(tmp, 'h');
  mkdirSync(home);
  const outFile = join(tmp, 'out.json');
  const child = spawn(process.execPath, [HARNESS, ...flags, '--gate', '--home', home, '--out', outFile], { cwd: REPO, env: harnessEnv(home), stdio: ['pipe', 'pipe', 'pipe'] });
  let said = '';
  child.stderr.setEncoding('utf8').on('data', (d) => { said = (said + d).slice(-3000); });
  child.stdin.on('error', () => undefined);
  const exited = new Promise((done) => { child.once('exit', (code, signal) => done({ code, signal })); child.once('error', (error) => done({ code: null, signal: error.message })); });
  let hub, timer;
  // deadline: turns a harness that never ends into a result that names it.
  const late = new Promise((done) => { timer = setTimeout(() => done('late'), RUN_MS); });
  try {
    const first = new Promise((done) => {
      createInterface({ input: child.stdout }).once('line', done);
      void exited.then(() => done(undefined));
    });
    const line = await Promise.race([first, late]);
    if (line === 'late') throw Error(`INCONCLUSIVE: ${what} wasn't ready in ${RUN_MS / 60_000} minutes`);
    let ready;
    try { ready = JSON.parse(line ?? ''); } catch { ready = undefined; }
    if (ready?.ready !== true || !Number.isInteger(ready.hub)) throw Error(`BLOCKED: ${what}: the harness didn't start its hub and sessions (its first line is ${JSON.stringify(line ?? null)}); it said: ${said.trim().slice(-1500)}`);
    hub = ready.hub;
    child.stdin.end('go\n');
    const end = await Promise.race([exited, late]);
    if (end === 'late') throw Error(`INCONCLUSIVE: ${what} hadn't ended ${RUN_MS / 60_000} minutes after it started`);
    if (end.code !== 0) throw Error(`BLOCKED: ${what}: the harness exited ${end.code ?? end.signal}: ${said.trim().slice(-1500)}`);
    if (!existsSync(outFile)) throw Error(`BLOCKED: ${what}: the harness wrote no --out file`);
    return JSON.parse(readFileSync(outFile, 'utf8'));
  } finally {
    clearTimeout(timer);
    if (child.exitCode === null && child.signalCode === null && child.pid) {
      try { process.kill(child.pid, 'SIGTERM'); } catch { }
      let grace;
      // deadline: bounds the wait for the harness's own cleanup before it is killed.
      const gone = await Promise.race([exited, new Promise((done) => { grace = setTimeout(() => done('still'), 30_000); })]);
      clearTimeout(grace);
      if (gone === 'still') try { process.kill(child.pid, 'SIGKILL'); } catch { }
    }
    if (hub && alive(hub)) try { process.kill(hub, 'SIGKILL'); } catch { }
    rmSync(tmp, { recursive: true, force: true });
  }
}
