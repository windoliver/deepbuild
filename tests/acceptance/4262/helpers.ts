import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const CRITERION = "On Windows, the relay suite's rate case floods past `frames_per_s`, and the shipped relay is closed for it with its peer told, as on a Mac. The planted relay with no limits still fails the case.";
export const AC1 = `AC1 #4262.${createHash('sha256').update(CRITERION.trim().replace(/\s+/g, ' ')).digest('hex').slice(0, 8)}`;

export const SHIPPED_FRAMES_PER_S = 240;
export const SECONDS_RUNNING_THE_RELAY_CLOSES_AFTER = 3;

export function blockedOffWindows(): void {
  if (process.platform !== 'win32') {
    throw Error(`BLOCKED: the criterion is the relay suite on Windows, read on the reference Windows machine (README: How to run); this machine is ${process.platform} ${process.arch}`);
  }
}

export interface Logged { conn: number; received: string; at: number }
export interface Closing { status: string; failures: string[] }
export interface SuiteRun { status: string; exit: number | null; closing: Closing; log: Logged[] }
interface Certs { ca: string; cert: string; key: string }
interface Bins { relay: string; suite: string }
interface Relay { url: string; log: Logged[]; stop: () => void }

const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);

function buildRelayBinaries(dir: string): Bins {
  const args = ['build', '--locked', '--bin', 'deep-relay', '--bin', 'deep-relay-suite'];
  const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  const r = spawnSync('cargo', args, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) throw Error(`BLOCKED: cargo ${args.join(' ')} failed: ${(r.error?.message ?? r.stderr ?? '').slice(-3000)}`);
  const debug = join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'debug');
  const bins = { relay: join(dir, exe('deep-relay')), suite: join(dir, exe('deep-relay-suite')) };
  copyFileSync(join(debug, exe('deep-relay')), bins.relay);
  copyFileSync(join(debug, exe('deep-relay-suite')), bins.suite);
  return bins;
}

function makeThrowawayCertificates(dir: string): Certs {
  const at = (f: string): string => join(dir, f);
  writeFileSync(at('ca.cnf'), '[req]\ndistinguished_name = dn\nprompt = no\n[dn]\nCN = deep-4262 throwaway authority\n[ca]\nbasicConstraints = critical,CA:TRUE\nkeyUsage = critical,keyCertSign,cRLSign\nsubjectKeyIdentifier = hash\n');
  writeFileSync(at('relay.cnf'), '[req]\ndistinguished_name = dn\nprompt = no\n[dn]\nCN = 127.0.0.1\n');
  writeFileSync(at('relay.ext'), 'subjectAltName = IP:127.0.0.1\nbasicConstraints = critical,CA:FALSE\nkeyUsage = critical,digitalSignature\nextendedKeyUsage = serverAuth\nauthorityKeyIdentifier = keyid\n');
  for (const step of [
    ['ecparam', '-name', 'prime256v1', '-param_enc', 'named_curve', '-out', at('p256.pem')],
    ['req', '-x509', '-new', '-newkey', `ec:${at('p256.pem')}`, '-nodes', '-keyout', at('ca.key'), '-out', at('ca.pem'), '-days', '1', '-config', at('ca.cnf'), '-extensions', 'ca'],
    ['req', '-new', '-newkey', `ec:${at('p256.pem')}`, '-nodes', '-keyout', at('relay.key'), '-out', at('relay.csr'), '-config', at('relay.cnf')],
    ['x509', '-req', '-in', at('relay.csr'), '-CA', at('ca.pem'), '-CAkey', at('ca.key'), '-set_serial', '4262', '-out', at('relay.pem'), '-days', '1', '-sha256', '-extfile', at('relay.ext')],
  ]) {
    const r = spawnSync('openssl', step, { cwd: dir, encoding: 'utf8' });
    if (r.status !== 0) throw Error(`BLOCKED: openssl ${step[0]} failed: ${r.error?.message ?? r.stderr}`);
  }
  return { ca: at('ca.pem'), cert: at('relay.pem'), key: at('relay.key') };
}

function startRelay(bin: string, certs: Certs, live: Set<ChildProcess>, planted?: string): Promise<Relay> {
  const args = ['--listen', '127.0.0.1:0', '--cert', certs.cert, '--key', certs.key, ...(planted ? ['--planted', planted] : [])];
  const child = spawn(bin, args, { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'] });
  live.add(child);
  const stop = (): void => { child.kill(); live.delete(child); };
  const log: Logged[] = [];
  let stderr = '';
  let pending = '';
  child.stderr.setEncoding('utf8').on('data', (d: string) => { stderr += d; });
  return new Promise((resolve, reject) => {
    child.once('error', (e) => reject(Error(`deep-relay could not start: ${e.message}`)));
    child.once('exit', (code) => reject(Error(`deep-relay ${args.join(' ')} exited ${code} before listening: ${stderr.slice(-1500)}`)));
    child.stdout.setEncoding('utf8').on('data', (d: string) => {
      const at = performance.now();
      const lines = (pending + d).split('\n');
      pending = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        const value = JSON.parse(line) as { listening?: string; conn?: number; received?: string };
        if (typeof value.listening === 'string') resolve({ url: `https://${value.listening}`, log, stop });
        else if (typeof value.received === 'string') log.push({ conn: Number(value.conn), received: value.received, at });
      }
    });
  });
}

function runSuite(bin: string, url: string, ca: string, live: Set<ChildProcess>): Promise<Omit<SuiteRun, 'log'>> {
  const child = spawn(bin, ['--relay', url, '--ca', ca], { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'] });
  live.add(child);
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8').on('data', (d: string) => { stdout += d; });
  child.stderr.setEncoding('utf8').on('data', (d: string) => { stderr += d; });
  return new Promise((resolve, reject) => {
    child.once('error', (e) => reject(Error(`deep-relay-suite could not start: ${e.message}`)));
    child.once('close', (exit) => {
      live.delete(child);
      const last = stdout.trim().split('\n').at(-1) ?? '';
      let report: { status?: string; checks?: { closing?: Closing } };
      try { report = JSON.parse(last) as typeof report; } catch { return reject(Error(`deep-relay-suite exited ${exit} with no report; stderr: ${stderr.slice(-1500)}`)); }
      const closing = report.checks?.closing;
      if (!closing) return reject(Error(`deep-relay-suite's report has no closing check: ${last.slice(0, 1500)}`));
      resolve({ status: String(report.status), exit, closing: { status: closing.status, failures: closing.failures } });
    });
  });
}

export interface RelayKit { run: (planted?: string) => Promise<SuiteRun>; noLimits: () => Promise<SuiteRun>; dispose: () => void }

export function relayKit(): RelayKit {
  const live = new Set<ChildProcess>();
  let dir = '';
  let made: { bins: Bins; certs: Certs } | undefined;
  let noLimits: Promise<SuiteRun> | undefined;
  const ready = (): { bins: Bins; certs: Certs } => {
    if (made) return made;
    dir = mkdtempSync(join(tmpdir(), 'dh4262-'));
    made = { bins: buildRelayBinaries(dir), certs: makeThrowawayCertificates(dir) };
    return made;
  };
  const run = async (planted?: string): Promise<SuiteRun> => {
    const { bins, certs } = ready();
    const relay = await startRelay(bins.relay, certs, live, planted);
    try {
      return { ...(await runSuite(bins.suite, relay.url, certs.ca, live)), log: relay.log };
    } finally {
      relay.stop();
    }
  };
  return {
    run,
    noLimits: () => (noLimits ??= run('no_limits')),
    dispose: () => {
      for (const child of live) child.kill();
      live.clear();
      if (dir) rmSync(dir, { recursive: true, force: true });
    },
  };
}

export function floodPerSecond(log: Logged[]): number[] {
  const frames = new Map<number, number>();
  for (const l of log) if (l.received === 'forward') frames.set(l.conn, (frames.get(l.conn) ?? 0) + 1);
  const flood = [...frames].sort((a, b) => b[1] - a[1])[0]?.[0];
  const messages = log.filter((l) => l.conn === flood);
  const perSecond: number[] = [];
  for (const m of messages) {
    const second = Math.floor((m.at - messages[0]!.at) / 1000);
    while (perSecond.length <= second) perSecond.push(0);
    perSecond[second] = (perSecond[second] ?? 0) + 1;
  }
  return perSecond;
}

export function longestRunPast(perSecond: number[], limit: number): number {
  let longest = 0;
  let running = 0;
  for (const n of perSecond) {
    running = n > limit ? running + 1 : 0;
    longest = Math.max(longest, running);
  }
  return longest;
}
