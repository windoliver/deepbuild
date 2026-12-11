import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const here = join(root, 'docs', 'evidence', '4262');
const baseSuite = process.argv[2];
const dir = mkdtempSync(join(tmpdir(), 'deep-4262-'));
const at = (f) => join(dir, f);
const bin = (name) => join(root, 'target', 'debug', name);

function made(argv) {
  const r = spawnSync(argv[0], argv.slice(1), { cwd: dir, encoding: 'utf8' });
  if (r.status !== 0) throw Error(`${argv.slice(0, 2).join(' ')} failed: ${r.error?.message ?? r.stderr}`);
  return r.stdout;
}

function certificates() {
  writeFileSync(at('ca.cnf'), '[req]\ndistinguished_name = dn\nprompt = no\n[dn]\nCN = throwaway authority\n[ca]\nbasicConstraints = critical,CA:TRUE\nkeyUsage = critical,keyCertSign,cRLSign\nsubjectKeyIdentifier = hash\n');
  writeFileSync(at('relay.cnf'), '[req]\ndistinguished_name = dn\nprompt = no\n[dn]\nCN = 127.0.0.1\n');
  writeFileSync(at('relay.ext'), 'subjectAltName = IP:127.0.0.1\nbasicConstraints = critical,CA:FALSE\nkeyUsage = critical,digitalSignature\nextendedKeyUsage = serverAuth\nauthorityKeyIdentifier = keyid\n');
  made(['openssl', 'ecparam', '-name', 'prime256v1', '-param_enc', 'named_curve', '-out', at('p256.pem')]);
  made(['openssl', 'req', '-x509', '-new', '-newkey', `ec:${at('p256.pem')}`, '-nodes', '-keyout', at('ca.key'), '-out', at('ca.pem'), '-days', '1', '-config', at('ca.cnf'), '-extensions', 'ca']);
  made(['openssl', 'req', '-new', '-newkey', `ec:${at('p256.pem')}`, '-nodes', '-keyout', at('relay.key'), '-out', at('relay.csr'), '-config', at('relay.cnf')]);
  made(['openssl', 'x509', '-req', '-in', at('relay.csr'), '-CA', at('ca.pem'), '-CAkey', at('ca.key'), '-set_serial', '1', '-out', at('relay.pem'), '-days', '1', '-sha256', '-extfile', at('relay.ext')]);
}

function lines(argv, env, onLine) {
  return new Promise((resolve) => {
    const child = spawn(argv[0], argv.slice(1), { cwd: root, env, stdio: ['ignore', 'pipe', 'inherit'] });
    let pending = '';
    child.stdout.setEncoding('utf8').on('data', (d) => {
      const got = (pending + d).split('\n');
      pending = got.pop();
      for (const line of got) if (line.trim()) onLine(line, child);
    });
    child.once('close', (status) => resolve(status));
  });
}

async function suiteOn(suite, planted, env) {
  const received = [];
  let relay;
  const listening = new Promise((resolve) => {
    lines([bin('deep-relay'), '--listen', '127.0.0.1:0', '--cert', at('relay.pem'), '--key', at('relay.key'), ...(planted ? ['--planted', planted] : [])], env, (line, child) => {
      relay = child;
      const v = JSON.parse(line);
      if (v.listening) resolve(`https://${v.listening}`);
      else if (v.received) received.push({ conn: v.conn, at: performance.now() });
    });
  });
  const url = await listening;
  let report;
  await lines([suite, '--relay', url, '--ca', at('ca.pem')], env, (line) => { report = line; });
  relay.kill('SIGTERM');
  const closing = JSON.parse(report).checks.closing;
  const flood = [...Map.groupBy(received, (r) => r.conn).values()].sort((a, b) => b.length - a.length)[0] ?? [];
  const perSecond = [];
  for (const r of flood) {
    const s = Math.floor((r.at - flood[0].at) / 1000);
    perSecond[s] = (perSecond[s] ?? 0) + 1;
  }
  return {
    closing: closing.status,
    rate_failure: closing.failures.some((f) => f.startsWith('past its rate limit')),
    ...(planted ? { flood_received_per_second: Array.from(perSecond, (n) => n ?? 0) } : {}),
  };
}

async function relayKit(env) {
  const said = [];
  const status = await lines(['node', 'scripts/relay-kit.mjs'], env, (line) => said.push(line));
  return { exit: status, lines: said.filter((l) => !l.startsWith('{')), report: JSON.parse(said.at(-1)).relay_kit.status };
}

try {
  certificates();
  made(['clang', '-dynamiclib', '-O2', '-o', at('tick.dylib'), join(here, 'tick.c')]);
  made(['clang', '-O2', '-o', at('reads'), join(here, 'reads.c')]);
  const plain = { ...process.env };
  const ticked = { ...process.env, DYLD_INSERT_LIBRARIES: at('tick.dylib') };
  const show = (what, result) => console.log(JSON.stringify({ what, ...result }));
  show('read waits, plain', { said: made([at('reads')]).trim() });
  show('read waits, whole 15.625 ms ticks', { said: spawnSync(at('reads'), { env: ticked, encoding: 'utf8' }).stdout.trim() });
  if (baseSuite) {
    show('base suite on deep-relay, whole ticks', await suiteOn(baseSuite, undefined, ticked));
    show('base suite on deep-relay --planted no_limits, whole ticks', await suiteOn(baseSuite, 'no_limits', ticked));
  }
  show('relay-kit, plain', await relayKit(plain));
  show('relay-kit, whole ticks', await relayKit(ticked));
  show('suite on deep-relay --planted no_limits, plain', await suiteOn(bin('deep-relay-suite'), 'no_limits', plain));
  show('suite on deep-relay --planted no_limits, whole ticks', await suiteOn(bin('deep-relay-suite'), 'no_limits', ticked));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
