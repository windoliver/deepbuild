import { spawnSync } from 'node:child_process';
import { createPrivateKey, createPublicKey, X509Certificate } from 'node:crypto';
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { connect } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { connect as connectTls } from 'node:tls';

const UNIT = '/etc/systemd/system/deep-relay.service';
const HELD = '/etc/deep-relay';
const DAY = 86_400_000;
const WAIT_MS = 10_000;
const CHUNK = 8 << 20;
const OVERLAP = 32 << 10;
const MARK = Buffer.from('PRIVATE KEY-----');

const ON_HOST = String.raw`PATH="$PATH:/usr/sbin:/sbin"
for f in ${UNIT} /usr/local/bin/deep-relay ${HELD}; do [ -e "$f" ] && printf 'there\t%s\n' "$f"; done
id deep-relay >/dev/null 2>&1 && printf 'there\tthe user deep-relay\n'
set -- $SSH_CONNECTION
if [ "$3" != UNKNOWN ] && [ -n "$4" ]; then printf 'ssh\t%s\n' "$4"
else for p in $(cat /etc/ssh/sshd_config /etc/ssh/sshd_config.d/*.conf 2>/dev/null | awk 'tolower($1) == "port" { print $2 }' | sort -u | grep . || echo 22); do printf 'ssh\t%s\n' "$p"; done; fi
awk '$4 == "0A" { split($2, a, ":"); printf "listening\t%s\t%s\n", a[1], a[2] }' /proc/net/tcp /proc/net/tcp6 2>/dev/null
[ -e ${UNIT} ] || exit 0
printf 'enabled\t%s\n' "$(systemctl is-enabled deep-relay.service 2>&1 | head -n 1)"
printf 'active\t%s\n' "$(systemctl show -p ActiveState --value deep-relay.service)"
printf 'now\t%s\n' "$(systemctl show -p InvocationID --value deep-relay.service)"
printf 'first\t%s\n' "$(head -n 1 ${HELD}/first 2>&1)"
printf 'key\t%s\n' "$(stat -c '%U %a' ${HELD}/privkey.pem 2>&1)"
printf 'certificate\t%s\n' "$(base64 < ${HELD}/fullchain.pem | tr -d '\n')"`;

const tilde = (path) => (path.startsWith(homedir()) ? `~${path.slice(homedir().length)}` : path);

function listener(hex, portHex) {
  const port = parseInt(portHex, 16);
  const v4 = (h) => h.match(/../g).reverse().map((b) => parseInt(b, 16)).join('.');
  if (hex.length === 8 || /^0{16}F{4}0{4}/i.test(hex)) return { address: v4(hex.slice(-8)), port };
  const words = hex.match(/.{8}/g).flatMap((w) => { const b = w.match(/../g).reverse(); return [b[0] + b[1], b[2] + b[3]]; });
  const address = words.map((w) => parseInt(w, 16).toString(16)).join(':').replace(/(?:^|:)0(?::0)+(?=:|$)/, ':').replace(/^:?$/, '::').replace(/^:(?=[^:])/, '::');
  return { address: `[${address}]`, port };
}
const local = ({ address }) => address.startsWith('127.') || address === '[::1]';

const dial = (name, port) => new Promise((resolve) => {
  const socket = connect({ host: name, port, timeout: WAIT_MS });
  const end = (answer) => { socket.destroy(); resolve(answer); };
  socket.on('connect', () => end('open')).on('timeout', () => end('no answer')).on('error', (error) => end(error.code ?? error.errors?.[0]?.code ?? error.message));
});
const servedUntil = (name, port) => new Promise((resolve, reject) => {
  const socket = connectTls({ host: name, port, servername: name, rejectUnauthorized: false, timeout: WAIT_MS });
  const end = (error) => { socket.destroy(); reject(error); };
  socket.on('secureConnect', () => { const { validToDate } = socket.getPeerX509Certificate(); socket.destroy(); resolve(validToDate); });
  socket.on('timeout', () => end(Error('it gave no certificate in time'))).on('error', end);
});

function holdsKey(path, size, publicKey) {
  const file = openSync(path, 'r');
  try {
    const bytes = Buffer.alloc(Math.min(size, CHUNK) + OVERLAP);
    for (let from = 0; from < size; from += CHUNK) {
      const chunk = bytes.subarray(0, readSync(file, bytes, 0, bytes.length, from));
      for (let i = chunk.indexOf(MARK); i >= 0; i = chunk.indexOf(MARK, i + MARK.length)) {
        const text = chunk.subarray(Math.max(0, i - 32), i + OVERLAP / 2).toString('latin1').replace(/(?:\\r)?\\n/g, '\n');
        const pem = /-----BEGIN ((?:[A-Z]+ )?PRIVATE KEY)-----[\s\S]+?-----END \1-----/.exec(text)?.[0];
        if (!pem) continue;
        try { if (createPublicKey(createPrivateKey(pem)).equals(publicKey)) return true; } catch { continue; }
      }
    }
    return false;
  } finally { closeSync(file); }
}
function copiesOf(publicKey, folder, since) {
  const found = [];
  let read = 0;
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      try {
        const at = lstatSync(path);
        if (at.isDirectory()) walk(path);
        else if (at.isFile() && at.mtimeMs >= since) { read += 1; if (holdsKey(path, at.size, publicKey)) found.push(path); }
      } catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
  };
  walk(folder);
  return { found, read };
}

export async function relay({ spec, onHost, at, done, crash, failures, readout }) {
  const { host, name, port = 443 } = spec;
  if (typeof name !== 'string' || !Number.isInteger(port)) crash('a relay check names the host, its public name and its port');
  const { hello = { frames_per_s: 240, frame_bytes: 65_536 }, listening = [port], certificate = { days_left: 14 }, desktop } = spec;
  const url = `https://${name}${port === 443 ? '' : `:${port}`}`;
  const r = onHost(ON_HOST, []);
  const lines = r.stdout.split('\n').map((l) => l.split('\t'));
  const all = (key) => lines.filter((l) => l[0] === key).map((l) => l.slice(1));
  const one = (key) => all(key)[0]?.[0] ?? '';
  const there = all('there').map(([what]) => what);
  const listeners = all('listening').map(([hex, p]) => listener(hex, p));
  const on = (what) => `${host}:${what}`;

  if (spec.removed === true) {
    const answer = await dial(name, port);
    if (answer === 'open') at('relay: port closed', url, 1, `port ${port} of ${name} still takes a connection from this desktop`);
    else if (answer === 'ENOTFOUND') crash(`${name} names no address, so its port can't be tried`);
    else readout.push(`port ${port} of ${name} is closed to this desktop: ${answer}`);
    for (const what of there) at('relay: gone', on(what), 1, `${what} is still on ${host}`);
    if (!there.length) readout.push(`the relay's unit, binary, user and certificate copy are gone from ${host}`);
    done(2);
  }
  if (!there.includes(UNIT)) {
    failures.push({ test: 'relay: set up', file: on(UNIT), line: 1, stack: null, assertion: false, message: `BLOCKED: there is no relay on ${host}: it has no ${UNIT}` });
    done(0, 'missing');
  }
  if (!desktop) crash('the relay check runs through the hub, which names the relay suite and the folder its key must not be in');

  const suite = spawnSync(desktop.suite, ['--relay', url], { encoding: 'utf8', maxBuffer: 64 << 20 });
  const report = (() => { try { return JSON.parse(suite.stdout.trim().split('\n').at(-1)); } catch { return undefined; } })();
  if (!report) crash(`the relay suite gave no report on ${url}: ${(suite.stderr || String(suite.error ?? '')).trim().slice(-400)}`);
  for (const [check, { failures: why }] of Object.entries(report.checks)) for (const failure of why) at(`relay suite: ${check}`, url, 1, failure);
  if (report.status === 'PASS') readout.push(`${url} passed the relay suite from this desktop`);
  else if (!failures.length) at('relay suite', url, 1, `the relay suite ended ${report.status} on ${url}`);

  const limits = report.limits ?? {};
  const said = `${limits.frames_per_s ?? 'no'} frames a second of ${limits.frame_bytes ?? 'no'} bytes`;
  if (limits.frames_per_s !== hello.frames_per_s || limits.frame_bytes !== hello.frame_bytes) at('relay: hello limits', url, 1, `the hello of ${url} allows ${said}, not ${hello.frames_per_s} of ${hello.frame_bytes}`);
  else readout.push(`its hello allows ${said}`);

  const enabled = one('enabled');
  if (enabled !== 'enabled') at('relay: starts at boot', on(UNIT), 1, `deep-relay.service on ${host} isn't enabled at boot (is-enabled says ${enabled || 'nothing'}), so a reboot leaves it down`);
  else readout.push(`deep-relay.service on ${host} starts at boot`);

  const [active, now, first] = ['active', 'now', 'first'].map(one);
  if (active !== 'active') at('relay: restart', on(UNIT), 1, `deep-relay.service on ${host} is ${active || 'in no state'}, not active`);
  else if (!/^[0-9a-f]{32}$/.test(first) || now === first) at('relay: restart', on(UNIT), 1, `deep-relay.service on ${host} still runs its first start (${now}), so no restart was seen`);
  else readout.push(`deep-relay.service on ${host} answers after a restart: it runs ${now}, not its first start ${first}`);

  const key = one('key');
  if (key !== 'deep-relay 400') at('relay: key', on(`${HELD}/privkey.pem`), 1, `the certificate's key on ${host} is not readable by the user deep-relay alone: its owner and mode are ${key}`);
  const publicKey = (() => { try { return new X509Certificate(Buffer.from(one('certificate'), 'base64')).publicKey; } catch (error) { return crash(`the certificate on ${host} couldn't be read: ${error.message}`); } })();
  const { found, read } = copiesOf(publicKey, desktop.folder, desktop.since);
  for (const path of found) at('relay: key', tilde(path), 1, `${tilde(path)} on this desktop holds the key of the relay's certificate`);
  if (key === 'deep-relay 400' && !found.length) readout.push(`the certificate's key is readable by deep-relay alone on ${host}, and none of the ${read} files ${tilde(desktop.folder)} got since holds it`);

  const ssh = all('ssh').map(([p]) => Number(p));
  const open = listeners.filter((l) => !local(l));
  const extra = new Map(open.filter((l) => !ssh.includes(l.port) && !listening.includes(l.port)).map((l) => [`${l.address}:${l.port}`, l]));
  for (const where of extra.keys()) at('relay: listening', on(where), 1, `${where} listens on ${host} beyond localhost, and only ${[...new Set([...listening, ...ssh])].join(', ')} may`);
  if (!extra.size) readout.push(`beyond localhost, ${host} listens on ${[...new Set(open.map((l) => l.port))].join(', ') || 'nothing'}`);

  const until = await servedUntil(name, port).catch((error) => error);
  if (until instanceof Error) at('relay: certificate', url, 1, `${url} served no certificate: ${until.code ?? until.message}`);
  else {
    const days = (until.getTime() - Date.now()) / DAY;
    if (days <= certificate.days_left) at('relay: certificate', url, 1, `the certificate of ${url} has ${days.toFixed(1)} days left, not more than ${certificate.days_left}`);
    else readout.push(`its certificate has ${Math.floor(days)} days left`);
  }
  if (!failures.length) readout.push(`a piece's relay takes ${url}`);
  done(7);
}
