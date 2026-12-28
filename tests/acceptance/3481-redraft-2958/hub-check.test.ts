import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { accessSync, constants, existsSync, readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { withHub } from '../../../packages/hub/test/hub.ts';

const AC1 = '#3481.e99bba39';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const SUPPLIED = process.env.DEEP_BIN_DIR;
const BUILD_MS = 3_600_000;
const CHECK_MS = 120_000;

interface Ran { code: number | null; signal: NodeJS.Signals | null; timedOut: boolean; stdout: string; stderr: string }

const shown = (r: Ran) => `exit ${r.code}${r.signal ? ` (${r.signal})` : ''}${r.timedOut ? ', killed at the timeout' : ''}\nstdout: ${JSON.stringify(r.stdout.slice(0, 2000))}\nstderr: ${JSON.stringify(r.stderr.slice(0, 2000))}`;

function blocked(why: string): Error {
  return Error(`BLOCKED: ${why}`);
}

function appBinary(): string {
  const path = SUPPLIED === undefined ? join(REPO, 'target', 'debug', 'deep-app') : join(resolve(SUPPLIED), 'deep-app');
  if (SUPPLIED === undefined) {
    const env: Record<string, string | undefined> = { ...process.env };
    delete env.CARGO_TARGET_DIR;
    const built = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', 'build', '--locked', '-q', '-p', 'deep-app', '--bin', 'deep-app'], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: BUILD_MS });
    if (built.error || built.status !== 0) throw blocked(`cargo build -p deep-app --bin deep-app failed: ${built.error?.message ?? built.stderr.slice(-3000)}`);
  }
  try {
    accessSync(path, constants.X_OK);
  } catch {
    throw blocked(`deep-app is missing or not executable at ${SUPPLIED === undefined ? 'target/debug' : 'DEEP_BIN_DIR'}`);
  }
  return path;
}

function runHubCheck(app: string, home: string): Promise<Ran> {
  return new Promise((done) => {
    const env: Record<string, string | undefined> = { ...process.env, HOME: home };
    const child = spawn(app, ['--hub-check'], { cwd: home, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, CHECK_MS); // deadline: bounds deep-app --hub-check's run at CHECK_MS
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    child.on('error', (error) => { clearTimeout(timer); done({ code: null, signal: null, timedOut, stdout, stderr: `${stderr}${error.message}` }); });
    child.on('close', (code, signal) => { clearTimeout(timer); done({ code, signal, timedOut, stdout, stderr }); });
  });
}

function writeForeignToken(tokenFile: string, hubToken: string): void {
  let foreign = randomBytes(32).toString('base64url');
  while (foreign === hubToken) foreign = randomBytes(32).toString('base64url');
  writeFileSync(tokenFile, `${foreign}\n`, { mode: 0o600 });
}

function hubAcceptsAppToken(socket: string, token: string): Promise<boolean> {
  return new Promise((done) => {
    const sock = net.connect(socket);
    let got = '';
    let said = false;
    const finish = (accepted: boolean) => { clearTimeout(timer); sock.destroy(); done(accepted); };
    const timer = setTimeout(() => finish(false), 30_000); // deadline: bounds the wait for the hub's reply to the app's hello at 30 s
    sock.on('error', () => finish(false));
    sock.on('close', () => finish(false));
    sock.setEncoding('utf8').on('data', (d: string) => {
      got += d;
      const lines = got.split('\n').filter(Boolean);
      if (!said && got.includes('\n')) {
        said = true;
        sock.write(`${JSON.stringify({ v: 1, hello: 'app', token })}\n`);
        return;
      }
      for (const line of lines.slice(1)) {
        try {
          const reply = JSON.parse(line) as { role?: unknown; error?: unknown };
          if (reply.role === 'app') return finish(true);
          if (reply.error !== undefined) return finish(false);
        } catch {
          return finish(false);
        }
      }
    });
  });
}

describe('#3481 AC1: deep-app --hub-check against a real hub that refuses the app home\'s control token', () => {
  it(`${AC1} with the app home's control.token differing from the hub's, deep-app --hub-check exits non-zero, prints no hub ok and names the credential refusal`, async () => {
    if (!existsSync(CLI)) throw blocked(`no built CLI at packages/cli/dist/main.js for deep hub run; run npm run build --workspaces`);
    const app = appBinary();
    await withHub(async (root, home) => {
      const socket = join(root, 'hub.sock');
      const tokenFile = join(root, 'app', 'hub.token');
      if (!existsSync(socket) || !existsSync(tokenFile)) throw blocked(`the hub started by deep hub run left no hub.sock and control.token in the hub's root`);
      const hubToken = readFileSync(tokenFile, 'utf8').trim();
      if (!(await hubAcceptsAppToken(socket, hubToken))) throw blocked('the hub refused the token it wrote at its launch, so the mismatch below could not be the only difference');
      writeForeignToken(tokenFile, hubToken);
      const ran = await runHubCheck(app, home);
      const output = `${ran.stdout}\n${ran.stderr}`;
      expect(ran.timedOut, `${AC1} deep-app --hub-check must exit within ${CHECK_MS / 1000} s\n${shown(ran)}`).toBe(false);
      expect(ran.code !== null && ran.code !== 0, `${AC1} deep-app --hub-check must exit non-zero when the hub refuses the app's hello\n${shown(ran)}`).toBe(true);
      expect(/hub ok/i.test(output), `${AC1} deep-app --hub-check must print no "hub ok" when the hub refuses the app's hello\n${shown(ran)}`).toBe(false);
      expect(/\bcredential\b/.test(output), `${AC1} deep-app --hub-check must name the credential refusal in its output\n${shown(ran)}`).toBe(true);
    });
  }, BUILD_MS + 5 * 60_000);
});
