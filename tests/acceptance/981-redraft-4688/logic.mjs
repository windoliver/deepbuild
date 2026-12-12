import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TARGET = process.env.CARGO_TARGET_DIR ? resolve(REPO, process.env.CARGO_TARGET_DIR) : join(REPO, 'target');
const RUSTUP = ['/opt/homebrew/opt/rustup/bin', join(process.env.HOME ?? '', '.cargo', 'bin')].filter((d) => existsSync(d));

let built;
export function logicBin() {
  if (built) return built;
  const run = spawnSync('cargo', ['build', '--locked', '--release', '-p', 'deep-logic', '--bin', 'deep-logic'], {
    cwd: REPO,
    encoding: 'utf8',
    maxBuffer: 1 << 26,
    timeout: 3_000_000, // deadline: a cold release build of deep-logic and the sandbox crates; a hung cargo stops the test here, not at the runner's bound
    env: {
      ...process.env,
      CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0',
      CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0',
      ...(RUSTUP.length ? { PATH: `${RUSTUP.join(':')}:${process.env.PATH ?? ''}` } : {}),
    },
  });
  if (run.error || run.status !== 0) {
    built = { error: `cargo build --locked --release -p deep-logic --bin deep-logic failed: ${run.error?.message ?? (run.stderr ?? '').slice(-3000)}` };
    return built;
  }
  const dir = mkdtempSync(join(tmpdir(), 'deep-981-redraft-4688-'));
  const bin = join(dir, 'deep-logic');
  copyFileSync(join(TARGET, 'release', 'deep-logic'), bin);
  built = { bin, dir, error: '' };
  return built;
}

export function dropBin() {
  if (built?.dir) rmSync(built.dir, { recursive: true, force: true });
  built = undefined;
}

export function live(bin) {
  const child = spawn(bin, [], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
  let buffer = '';
  let stderr = '';
  const waiting = [];
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d) => {
    buffer += d;
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl);
      buffer = buffer.slice(nl + 1);
      waiting.shift()?.(line);
    }
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (d) => {
    stderr += d;
  });
  child.stdin.on('error', () => {});
  const pid = child.pid;
  if (pid === undefined) throw Error('deep-logic did not start');
  const exited = new Promise((res) => child.once('exit', () => res(JSON.stringify({ ok: false, code: 'exited', stderr: stderr.slice(-1500) }))));
  return {
    async call(c) {
      const got = new Promise((res) => waiting.push(res));
      child.stdin.write(`${JSON.stringify(c)}\n`);
      const text = await Promise.race([got, exited]);
      try {
        return JSON.parse(text);
      } catch {
        return { ok: false, code: 'unparsed', text: String(text).slice(0, 1500) };
      }
    },
    stop() {
      if (child.exitCode === null && child.signalCode === null) {
        try {
          process.kill(pid, 'SIGKILL');
        } catch {
          return;
        }
      }
    },
  };
}
