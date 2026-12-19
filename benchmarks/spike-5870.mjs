// #5870 spike, on its branch alone: the shipped relay carrying N scripted copies of one light
// fixture piece in lockstep at 20 match steps a second, every copy's message forwarded to every
// other copy as today, then merged into one frame for each copy a step. One JSON line a pass:
// bytes a second one copy received, the relay's CPU time and memory, and one copy's step time
// (from sending a step to holding every copy's message for it). Readings, held to no limit.
//
//   node benchmarks/spike-5870.mjs <forwarded | merged> <copies> [--relay <bin>] [--load <bin>]
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { startReading } from './process-reader.mjs';

const [kind, given, ...rest] = process.argv.slice(2);
const copies = Number(given);
const flag = (name) => { const i = rest.indexOf(name); return i < 0 ? undefined : rest[i + 1]; };
if (!['forwarded', 'merged'].includes(kind) || !(copies >= 2 && copies <= 65_535)) {
  process.stderr.write('usage: node benchmarks/spike-5870.mjs <forwarded | merged> <copies> [--relay <bin>] [--load <bin>]\n');
  process.exit(2);
}
// A light fixture piece: one 8-byte control entry a copy a step. 200 steps are 10 s at 20 Hz.
const ENTRY_BYTES = 8;
const STEPS = 200;
const root = fileURLToPath(new URL('../', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'deep-spike-5870-'));
const at = (name) => join(dir, name);
const rounded = (x) => (x === null || x === undefined ? null : Math.round(x * 100) / 100);

function certificate() {
  writeFileSync(at('ca.cnf'), '[req]\ndistinguished_name = dn\nprompt = no\n[dn]\nCN = deep spike 5870 throwaway authority\n[ca]\nbasicConstraints = critical,CA:TRUE\nkeyUsage = critical,keyCertSign,cRLSign\nsubjectKeyIdentifier = hash\n');
  writeFileSync(at('relay.cnf'), '[req]\ndistinguished_name = dn\nprompt = no\n[dn]\nCN = 127.0.0.1\n');
  writeFileSync(at('relay.ext'), 'subjectAltName = IP:127.0.0.1\nbasicConstraints = critical,CA:FALSE\nkeyUsage = critical,digitalSignature\nextendedKeyUsage = serverAuth\nauthorityKeyIdentifier = keyid\n');
  for (const step of [
    ['ecparam', '-name', 'prime256v1', '-param_enc', 'named_curve', '-out', at('p256.pem')],
    ['req', '-x509', '-new', '-newkey', `ec:${at('p256.pem')}`, '-nodes', '-keyout', at('ca.key'), '-out', at('ca.pem'), '-days', '1', '-config', at('ca.cnf'), '-extensions', 'ca'],
    ['req', '-new', '-newkey', `ec:${at('p256.pem')}`, '-nodes', '-keyout', at('relay.key'), '-out', at('relay.csr'), '-config', at('relay.cnf')],
    ['x509', '-req', '-in', at('relay.csr'), '-CA', at('ca.pem'), '-CAkey', at('ca.key'), '-set_serial', '1', '-out', at('relay.pem'), '-days', '1', '-sha256', '-extfile', at('relay.ext')],
  ]) {
    const r = spawnSync('openssl', step, { cwd: dir, encoding: 'utf8' });
    if (r.status !== 0) throw Error(`openssl ${step[0]} failed: ${r.error?.message ?? r.stderr}`);
  }
}

function startRelay(bin, more) {
  const child = spawn(bin, ['--listen', '127.0.0.1:0', '--cert', at('relay.pem'), '--key', at('relay.key'), ...more], { stdio: ['ignore', 'pipe', 'pipe'] });
  let said = '';
  child.stderr.setEncoding('utf8').on('data', (text) => { said += text; });
  return new Promise((done, fail) => {
    child.once('close', (code) => fail(Error(`deep-relay exited ${code} before listening: ${said.trim()}`)));
    child.stdout.setEncoding('utf8').once('data', (line) => {
      const { listening, profile } = JSON.parse(line.split('\n')[0]);
      done({ child, port: Number(listening.split(':')[1]), profile });
    });
  });
}

function driver(bin, port) {
  const child = spawn(bin, [`https://127.0.0.1:${port}`, at('ca.pem')], { stdio: ['pipe', 'pipe', 'inherit'] });
  const answers = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const ask = async (what) => {
    child.stdin.write(`${what}\n`);
    const { value } = await answers.next();
    const answer = JSON.parse(value ?? '{"error":"the load driver stopped"}');
    if (answer.error) throw Error(answer.error);
    return answer;
  };
  return { child, ask };
}

let relay;
let load;
try {
  certificate();
  const relayBin = flag('--relay') ?? join(root, 'target', 'release', 'deep-relay');
  const loadBin = flag('--load') ?? join(root, 'target', 'release', 'deep-relay-load');
  relay = await startRelay(relayBin, ['--connections', String(copies + 64), '--frame-bytes', String(1 << 20), ...(kind === 'merged' ? ['--merge'] : [])]);
  const machine = `${spawnSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).stdout?.trim() || process.platform}, ${cpus()[0].model}`;
  const memory = () => startReading(relay.child.pid).stop().processes[0];
  load = driver(loadBin, relay.port);
  const before = memory();
  const t0 = Date.now();
  await load.ask(`lockseat ${copies}`);
  const seatedMs = Date.now() - t0;
  const span = startReading(relay.child.pid);
  const played = await load.ask(`lockstep ${STEPS} ${ENTRY_BYTES}`);
  const { cpuMs } = span.stop().total;
  const after = memory();
  const c0 = played.copy0 ?? {};
  process.stdout.write(`${JSON.stringify({
    issue: '#5870 spike', pass: kind, copies, hz: 20, steps: STEPS, entry_bytes: ENTRY_BYTES,
    copy_bytes_per_s: rounded(c0.bytes_per_s), copy_bytes_per_s_median: rounded(played.bytes_per_s_median),
    copy_frames: c0.frames, copy_steps_run: c0.steps_run, copy_steps_per_s: rounded(c0.steps_per_s), seconds: rounded(c0.seconds),
    step_ms_p50: rounded(c0.confirm_ms_p50), step_ms_p99: rounded(c0.confirm_ms_p99),
    relay_cpu_ms: rounded(cpuMs), relay_cpu_share: cpuMs === null || !c0.seconds ? null : rounded(cpuMs / (c0.seconds * 1000)),
    relay_footprint_mib: rounded(after?.footprintBytes / 2 ** 20), relay_peak_mib: rounded(after?.peakFootprintBytes / 2 ** 20),
    relay_idle_mib: rounded(before?.footprintBytes / 2 ** 20), seated_ms: seatedMs,
    least_steps_run: played.least_steps_run, threads: played.threads, faults: played.faults, fault: played.fault ?? null,
    profile: relay.profile, machine, load: rounded(loadavg()[0]),
  })}\n`);
} finally {
  load?.child.kill('SIGTERM');
  relay?.child.kill('SIGTERM');
  rmSync(dir, { recursive: true, force: true });
}
