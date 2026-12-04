import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url)).replace(/\/$/, '');
const TARGET = process.env.CARGO_TARGET_DIR ? resolve(REPO, process.env.CARGO_TARGET_DIR) : join(REPO, 'target');
const RUSTUP_BINS = ['/opt/homebrew/opt/rustup/bin', join(process.env.HOME ?? '', '.cargo', 'bin')].filter((d) => existsSync(d));
const ENV = {
  ...process.env,
  CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0',
  ...(RUSTUP_BINS.length ? { PATH: `${RUSTUP_BINS.join(':')}:${process.env.PATH ?? ''}` } : {}),
};
const MIB = 1024 * 1024;

let dir = '';
let built;
process.on('exit', () => { if (dir) rmSync(dir, { recursive: true, force: true }); });

export function logicBin() {
  if (!built) {
    dir = mkdtempSync(join(tmpdir(), 'deep-980-redraft-4688-'));
    const bin = join(dir, 'deep-logic');
    const run = spawnSync('cargo', ['build', '--locked', '--release', '-p', 'deep-logic', '--bin', 'deep-logic'], { cwd: REPO, env: ENV, encoding: 'utf8', maxBuffer: 256 * MIB, timeout: 3_600_000 }); // deadline: a first cold release build of deep-logic and wasmtime takes many minutes; an hour bounds it
    const error = run.status === 0 ? '' : `cargo build --locked --release -p deep-logic --bin deep-logic failed (${run.error?.message ?? `exit ${run.status}`}): ${(run.stderr ?? '').slice(-3000)}`;
    if (!error) copyFileSync(join(TARGET, 'release', 'deep-logic'), bin);
    built = { bin, error };
  }
  if (built.error) throw Error(built.error);
  return built.bin;
}

export function onHost(calls) {
  const input = `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`;
  const run = spawnSync(logicBin(), [], { cwd: REPO, input, encoding: 'utf8', maxBuffer: 2048 * MIB, timeout: 1_800_000, killSignal: 'SIGKILL' }); // deadline: a bake of 3,730 steps of a 2,000-entity model; half an hour bounds it
  if (run.status !== 0) throw Error(`deep-logic exited ${run.status ?? run.signal} (${run.error?.message ?? ''}): ${(run.stderr ?? '').slice(-2000)}`);
  const lines = run.stdout.split('\n').filter((l) => l !== '').map((l) => JSON.parse(l));
  if (lines.length !== calls.length) throw Error(`deep-logic answered ${lines.length} lines to ${calls.length} calls: ${run.stdout.slice(0, 1500)}`);
  return lines;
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
  child.stderr.on('data', (d) => { stderr += d; });
  child.stdin.on('error', () => {});
  const pid = child.pid;
  if (pid === undefined) throw Error('deep-logic did not start');
  const exited = new Promise((res) => child.once('exit', (code, signal) => res(JSON.stringify({ ok: false, code: 'exited', exit: code ?? signal, stderr: stderr.slice(-1500) }))));
  return {
    call: async (c) => {
      const got = new Promise((res) => waiting.push(res));
      child.stdin.write(`${JSON.stringify(c)}\n`);
      return JSON.parse(await Promise.race([got, exited]));
    },
    stop: () => { if (child.exitCode === null && child.signalCode === null) { try { process.kill(pid, 'SIGKILL'); } catch {} } },
  };
}

export function firstParty(iface) {
  const [reply] = onHost([{ call: 'first_party' }]);
  if (reply.ok !== true) throw Error(`first_party: ${JSON.stringify(reply).slice(0, 600)}`);
  const pack = reply.packs.find((p) => p.interfaces && p.interfaces[iface]);
  if (!pack) throw Error(`no first-party pack declares ${iface}: ${reply.packs.map((p) => `${p.name}@${p.version}`).join(', ')}`);
  const entry = pack.interfaces[iface];
  const libs = Object.entries(pack.libs ?? {}).filter(([, e]) => Array.isArray(e.implements) && e.implements.includes(iface));
  if (libs.length !== 1) throw Error(`${pack.name}@${pack.version} carries ${libs.length} libraries implementing ${iface}, not one`);
  const [name, lib] = libs[0];
  const b64 = reply.assets[lib.asset];
  if (typeof b64 !== 'string') throw Error(`first_party holds no asset ${lib.asset} for ${name}`);
  return { exports: entry.exports, lib: { name, asset: lib.asset, b64 } };
}
