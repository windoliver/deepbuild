import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function makeRelayCertificate(dir, authority) {
  const at = (f) => join(dir, f);
  writeFileSync(at('ca.cnf'), `[req]\ndistinguished_name = dn\nprompt = no\n[dn]\nCN = ${authority}\n[ca]\nbasicConstraints = critical,CA:TRUE\nkeyUsage = critical,keyCertSign,cRLSign\nsubjectKeyIdentifier = hash\n`);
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
