import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CheckResult, CheckSpec } from '@deepbuild/conformance';
import { isRecord as isObj } from '@deepbuild/contracts/json';
import type { Hosts, RootStep } from './hosts.js';
import { relayFolder, relaySuite } from './paths.js';
import { shellQuote as q } from './shell.js';
import { refusal, Refused, type Plant } from './wire.js';

type Obj = Record<string, unknown>;
export interface RelayPlan {
  name: string; port: number; file: string; sha256: string; sent: string; at: number;
  answer?: 'yes' | 'no';
  ended?: { exit: number | null; why: string };
}
export interface Asked extends RelayPlan { ask: string; script: string }
interface Wanted { host: string; name: string; port: number }
interface Refusal { why: string; fix: string }
interface Release { file: string; sha256: string; bytes: Buffer }
type Fit = Refusal | { release: Release; home: string };
interface HostRelayOptions { hosts: Hosts; root: string; plant: Plant | undefined; now: () => number }

export const BEFORE_ANY_CHANGE = 90;
const UNIT = '/etc/systemd/system/deep-relay.service';
const BINARY = '/usr/local/bin/deep-relay';
const HELD = '/etc/deep-relay';
const RENEW = '/usr/local/bin/deep-relay-renew';
const RENEW_UNITS = ['/etc/systemd/system/deep-relay-renew.service', '/etc/systemd/system/deep-relay-renew.timer'] as const;
const NAME = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const PATH = /^\/[\w./+@%:=-]+$/;
const ARCH: Record<string, string> = { x86_64: 'x64', aarch64: 'arm64' };
const HTTPS = 443;
const LEAST_DAYS = 14;

const sha = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const relayUrl = (name: string, port: number): string => `https://${name}${port === HTTPS ? '' : `:${port}`}`;

const PROBE = String.raw`PATH="$PATH:/usr/sbin:/sbin:/snap/bin"
printf 'system\t%s\nmachine\t%s\nhome\t%s\n' "$(uname -s)" "$(uname -m)" "$HOME"
[ -d /run/systemd/system ] && printf 'systemd\t1\n'
command -v certbot >/dev/null && printf 'certbot\t1\n'
for f in ${UNIT} ${BINARY} ${HELD}; do [ -e "$f" ] && printf 'held\t%s\n' "$f"; done
id deep-relay >/dev/null 2>&1 && printf 'held\tthe user deep-relay\n'
for f; do case "$(LC_ALL=C ls -dL -- "$f" 2>&1 >/dev/null)" in *'No such file'*) printf 'absent\t%s\n' "$f" ;; esac; done
true`;

const TOOLS = String.raw`PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/snap/bin LC_ALL=C
export PATH LC_ALL
umask 022
say() { printf 'deep-relay: %s\n' "$*"; }
stop() { say "$*" >&2; exit 1; }
refuse() { say "stopped before any change: $*" >&2; exit ${BEFORE_ANY_CHANGE}; }
listens() { cat /proc/net/tcp /proc/net/tcp6 2>/dev/null | awk -v p=":$(printf %04X "$1")" '$4 == "0A" && substr($2, length($2) - 4) == p { f = 1 } END { exit !f }'; }
answers() {
  i=0
  until listens "$port" && systemctl is-active -q deep-relay.service; do
    i=$((i + 1)); [ "$i" -le 100 ] || { journalctl -u deep-relay.service -n 5 --no-pager -o cat >&2; return 1; }
    sleep 0.1
  done
}
fits() {
  openssl x509 -in "$1" -noout -checkhost "$name" 2>/dev/null | grep -q 'does match' || { why="$1 is no certificate for $name"; return 1; }
  openssl x509 -in "$1" -noout -checkend ${LEAST_DAYS * 86_400} >/dev/null || { why="$1 has ${LEAST_DAYS} days or less left, so renew it first"; return 1; }
  [ "$(openssl x509 -in "$1" -noout -pubkey)" = "$(openssl pkey -in "$2" -passin pass: -pubout 2>/dev/null)" ] || { why="$2 isn't the key of $1"; return 1; }
}`;

const CHECKS = String.raw`work=
trap 'rm -f "$sent"; [ -z "$work" ] || rm -rf "$work"' EXIT
[ "$(id -u)" = 0 ] && [ -d /run/systemd/system ] || refuse "this needs root on a host that runs systemd"
for f in ${UNIT} ${BINARY} ${HELD} ${RENEW}; do [ ! -e "$f" ] || refuse "$f is there already"; done
! getent passwd deep-relay >/dev/null && ! getent group deep-relay >/dev/null || refuse "the user or group deep-relay is there already"
! listens "$port" || refuse "port $port is taken"
command -v openssl >/dev/null || refuse "openssl isn't installed, so the certificate can't be read"
work=$(mktemp -d) || refuse "there is no folder for root's copy of the relay"
install -m 0755 "$sent" "$work/deep-relay" || refuse "the relay your desktop sent isn't at $sent"
found=$(sha256sum < "$work/deep-relay" | cut -d' ' -f1)
[ "$found" = "$want" ] || refuse "$sent has sha256 $found, and the release's listing says $want"
issued= lineage= certbot=
if [ -n "$cert" ]; then
  [ -f "$cert" ] || refuse "there is no certificate at $cert"
  [ -f "$key" ] || refuse "there is no key at $key"
  fits "$cert" "$key" || refuse "$why"
else
  for f in "/etc/letsencrypt/live/$name/fullchain.pem" /etc/letsencrypt/live/*/fullchain.pem; do
    if [ -f "$f" ] && fits "$f" "$(dirname "$f")/privkey.pem"; then cert=$f; break; fi
  done
  certbot=$(command -v certbot) || refuse "certbot isn't installed, and no certificate was named"
  if [ -z "$cert" ]; then
    [ ! -e "/etc/letsencrypt/renewal/$name.conf" ] || { fits "/etc/letsencrypt/live/$name/fullchain.pem" "/etc/letsencrypt/live/$name/privkey.pem" || refuse "$why"; }
    [ -n "$(find /etc/letsencrypt/accounts -name regr.json 2>/dev/null)" ] || refuse "certbot has no account, and DeepBuild accepts no authority's terms for you: run certbot register, then run this plan again"
    ! listens 80 || refuse "port 80 is taken, and certbot answers there while it works: have certbot issue a certificate for $name your own way, then run this plan again"
    said=$(certbot certonly -n --standalone --cert-name "$name" -d "$name" 2>&1) || refuse "certbot issued no certificate for $name: $(printf %s "$said" | tail -c 600)"
    cert=/etc/letsencrypt/live/$name/fullchain.pem issued=$name
  fi
  lineage=$(basename "$(dirname "$cert")") key=$(dirname "$cert")/privkey.pem
fi`;

const INSTALL = String.raw`install -d -m 0755 ${HELD} && { [ -z "$issued" ] || echo "$issued" > ${HELD}/issued; } || stop "${HELD} couldn't be made"
install -m 0644 "$cert" ${HELD}/fullchain.pem && install -m 0400 "$key" ${HELD}/privkey.pem || stop "the certificate couldn't be copied"
useradd --system --user-group --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin deep-relay && chown deep-relay:deep-relay ${HELD}/privkey.pem || stop "the user couldn't be made"
install -m 0755 "$work/deep-relay" ${BINARY} || stop "the relay couldn't be installed"
cat > ${UNIT} <<DEEP_UNIT
[Unit]
Description=DeepBuild relay at $url: it forwards match messages and keeps none
Wants=network-online.target
After=network-online.target

[Service]
Type=exec
User=deep-relay
Group=deep-relay
ExecStart=${BINARY} --listen $listen --cert ${HELD}/fullchain.pem --key ${HELD}/privkey.pem
Restart=always
RestartSec=2
LimitNOFILE=65536
AmbientCapabilities=CAP_NET_BIND_SERVICE
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectControlGroups=yes
RestrictAddressFamilies=AF_INET AF_INET6

[Install]
WantedBy=multi-user.target
DEEP_UNIT
systemctl daemon-reload
[ -z "$boot" ] || systemctl enable -q deep-relay.service || stop "the service couldn't be enabled at boot"
systemctl start deep-relay.service && answers || stop "the relay didn't start"
systemctl show -p InvocationID --value deep-relay.service > ${HELD}/first
read -r began _ < /proc/uptime
systemctl restart deep-relay.service && answers || stop "the relay didn't answer within 10 s of a restart"
read -r up _ < /proc/uptime
say "it answered $(awk -v a="$began" -v b="$up" 'BEGIN { printf "%.1f", b - a }') s after a restart"
cat > ${RENEW} <<DEEP_RENEW
#!/bin/sh
$([ -z "$lineage" ] || echo "$certbot renew -n -q --cert-name $lineage")
cmp -s "$cert" ${HELD}/fullchain.pem && exit 0
install -m 0644 "$cert" ${HELD}/fullchain.pem && install -m 0400 -o deep-relay -g deep-relay "$key" ${HELD}/privkey.pem && systemctl restart deep-relay.service
DEEP_RENEW
chmod 0755 ${RENEW}
cat > ${RENEW_UNITS[0]} <<DEEP_UNIT
[Unit]
Description=Give the DeepBuild relay its certificate once it is renewed

[Service]
Type=oneshot
ExecStart=${RENEW}
DEEP_UNIT
cat > ${RENEW_UNITS[1]} <<DEEP_UNIT
[Unit]
Description=Renew the DeepBuild relay's certificate once a day

[Timer]
OnCalendar=daily
RandomizedDelaySec=1h
Persistent=true

[Install]
WantedBy=timers.target
DEEP_UNIT
systemctl daemon-reload
systemctl enable -q --now deep-relay-renew.timer || stop "the renewal couldn't be scheduled"
if command -v ufw >/dev/null && ufw status | grep -q '^Status: active'; then
  ufw status | grep -Eq "^$port(/tcp)? +ALLOW +Anywhere" || { ufw allow "$port/tcp" >/dev/null && echo ufw > ${HELD}/firewall; } || stop "ufw didn't open port $port"
elif command -v firewall-cmd >/dev/null && firewall-cmd -q --state; then
  firewall-cmd -q --query-port="$port/tcp" || { firewall-cmd -q --permanent --add-port="$port/tcp" && firewall-cmd -q --add-port="$port/tcp" && echo firewalld > ${HELD}/firewall; } || stop "firewalld didn't open port $port"
fi
say "a piece's relay takes $url"`;

const unitGone = (unit: string, ...files: string[]): string => `{ [ ! -e ${files[0]} ] || systemctl disable -q --now ${unit}; } && rm -f ${files.join(' ')} && systemctl daemon-reload && { systemctl reset-failed ${unit} 2>/dev/null || :; }`;

export class HostRelay {
  constructor(private readonly o: HostRelayOptions) {}

  async propose(params: Obj): Promise<Obj> {
    const host = this.o.hosts.named(params.host);
    const { name, port = HTTPS, cert = null, key = null } = params;
    if (typeof name !== 'string' || !NAME.test(name)) throw new Refused(refusal('pattern', '/params/name', 'Give the public name players reach the host by, such as relay.example.com.', name));
    if (!Number.isInteger(port) || (port as number) < 1 || (port as number) > 65_535) throw new Refused(refusal('range', '/params/port', 'Give a TCP port from 1 to 65535.', port));
    const paths = [cert, key].filter((p) => p !== null);
    if (paths.length === 1 || paths.some((p) => typeof p !== 'string' || !PATH.test(p))) throw new Refused(refusal('type', '/params/cert', `Give both the certificate chain and its key, each by its absolute path on ${host} with no space in it, or neither.`, cert));
    const wanted: Wanted = { host, name, port: port as number };
    const fit = await this.fit(wanted, paths as string[]);
    if ('why' in fit) return { host, blocked: fit.why, fix: fit.fix };
    const url = relayUrl(name, wanted.port);
    const sent = `${fit.home}/.deepbuild/plans/deep-relay-${fit.release.sha256.slice(0, 16)}`;
    const script = this.script(wanted, fit.release, sent, paths as string[]);
    const check = { kind: 'relay', host, name, port: wanted.port, hello: { frames_per_s: 240, frame_bytes: 65_536 }, listening: [wanted.port], certificate: { days_left: LEAST_DAYS } };
    const approved = this.o.hosts.relayPlans(host).find((p) => p.script === sha(script) && p.answer === 'yes' && !p.ended);
    if (approved) return { host, ask: approved.ask, relay: url, check };
    const wrote = await this.o.hosts.writeScript(host, script);
    if (!wrote.path) throw new Refused(refusal('unavailable', '/params/host', `BLOCKED: the relay's root plan couldn't be written on ${host}: ${wrote.why}`, host, true));
    const { ask } = await this.o.hosts.proposeRoot({ host, script: wrote.path, steps: this.steps(wanted, paths as string[]) }, {
      question: `Run this root plan on ${host} as root? It sets up a relay at ${url} and opens TCP port ${wanted.port} of ${host} to the network. A relay holds nothing but its open rooms and only forwards match messages, so it needs no API key.`,
      relay: { name, port: wanted.port, file: fit.release.file, sha256: fit.release.sha256, sent, at: this.o.now() },
    });
    return { host, ask, relay: url, check };
  }

  async send(host: string, plan: RelayPlan): Promise<void> {
    const release = this.release(plan.file);
    const why = 'why' in release ? release.why : release.sha256 === plan.sha256 ? '' : `the release's relay/${plan.file} has sha256 ${release.sha256} now, not the ${plan.sha256} the plan was made for`;
    if (why || 'why' in release) throw new Refused(refusal('unavailable', '/params/ask', `BLOCKED: nothing ran on ${host}: ${why}.`, plan.file));
    const put = await this.o.hosts.put(host, `.deepbuild/plans/${plan.sent.slice(plan.sent.lastIndexOf('/') + 1)}`, release.bytes, '0600');
    if (put.code !== 0) throw new Refused(refusal('unavailable', '/params/ask', `BLOCKED: nothing ran on ${host}: the relay couldn't be copied there: ${put.stderr.trim().slice(-300)}`, host, true));
  }

  async judged(spec: CheckSpec, judge: (spec: CheckSpec) => Promise<CheckResult>, unblock: (ask: Obj) => Promise<void>): Promise<CheckResult> {
    if (spec.kind !== 'relay') return judge(spec);
    const { host, name, port = HTTPS } = spec as unknown as Partial<Wanted>;
    const wanted: Wanted = { host: String(host), name: String(name), port };
    const asked = this.o.hosts.relayPlans(wanted.host).filter((p) => p.name === name && p.port === port).at(-1);
    const ran = await judge({ ...spec, runner: 'ssh', desktop: { folder: this.o.root, since: asked?.at ?? 0, suite: relaySuite() } } as CheckSpec);
    if (ran.outcome !== 'missing') return ran;
    const waits = asked && this.waits(wanted, asked);
    const reason = waits ?? await this.refused(wanted, asked);
    if (typeof reason !== 'string') await unblock(this.ask(wanted, reason));
    const why = typeof reason === 'string' ? reason : `${reason.why}. ${reason.fix}`;
    return { ...ran, failures: ran.failures.map((f) => ({ ...f, message: `BLOCKED: ${why}` })) };
  }

  private waits({ host, name, port }: Wanted, asked: Asked): string | undefined {
    if (asked.ended) return undefined;
    const plan = `${asked.ask}, the root plan that sets up the relay at ${relayUrl(name, port)} on ${host} and opens port ${port}`;
    if (asked.answer === 'no') return `${plan}, closed without a yes, so nothing was installed`;
    return asked.answer === 'yes' ? `${plan}, has your yes and hasn't run: run deep host run ${asked.ask} in your own terminal` : `${plan}, waits for your answer`;
  }
  private async refused(wanted: Wanted, asked: Asked | undefined): Promise<Refusal> {
    const { host, name, port } = wanted;
    const again = `Run deep host relay ${host} ${name}${port === HTTPS ? '' : ` --port ${port}`}, then answer and run the root plan it raises`;
    if (asked?.ended?.exit === BEFORE_ANY_CHANGE) return { why: `${asked.ask} ran on ${host} and ${asked.ended.why}`, fix: again };
    const fit = await this.fit(wanted, undefined).catch((error: Error) => ({ why: error.message, fix: again }));
    return 'why' in fit ? fit : { why: `there is no relay at ${relayUrl(name, port)} on ${host}, and no root plan waits to set one up`, fix: again };
  }
  private ask({ host, name, port }: Wanted, { why, fix }: Refusal): Obj {
    const key = sha(`host.relay:${host}:${name}:${port}:${why}`);
    return {
      kind: 'unblock', may_answer: 'verified_channel', question: `The relay at ${relayUrl(name, port)} isn't set up: ${why}. ${fix}?`,
      options: [{ id: 'done', label: 'I did it', decision: 'none' }], recommended: 'done', default: 'wait', steps: [fix, 'Run the relay check again'],
      where: host, why, fallback: 'you', provisional: false, owner: 'you', key, pinned_to: { kind: 'evidence', ref: key },
    };
  }

  private async fit({ host, port }: Wanted, certificate: string[] | undefined): Promise<Fit> {
    const facts = (await this.o.hosts.facts(host, true)).facts as { system: { value: { os: string | null } }; listening: { value: { address: string; port: number }[] } };
    const probe = await this.o.hosts.read(host, certificate ?? [], PROBE);
    if (probe.code !== 0) throw new Refused(refusal('unavailable', '/params/host', `BLOCKED: ${host} couldn't be read over SSH: ${probe.stderr.trim().slice(-400)}`, host, true));
    const lines = probe.stdout.split('\n').map((l) => l.split('\t'));
    const all = (key: string): string[] => lines.filter((l) => l[0] === key).map((l) => l[1] ?? '');
    const [system = 'an unknown system'] = all('system');
    const [machine = ''] = all('machine');
    const [home = ''] = all('home');
    const runs = `${facts.system.value.os ?? system} (${system} ${machine})`;
    if (system !== 'Linux' || !all('systemd').length) return { why: `${host} runs ${runs}${system === 'Linux' ? ' without systemd' : ''}, and the relay installs on Linux with systemd alone`, fix: 'Name a Linux host that runs systemd' };
    const held = all('held');
    if (held.length) return { why: `${host} holds ${held.join(', ')} already`, fix: `Take it out first: deep host remove ${host} undoes what DeepBuild set up there` };
    const taken = facts.listening.value.filter((l) => l.port === port).map((l) => `${l.address}:${l.port}`);
    if (taken.length) return { why: `port ${port} is taken on ${host}: ${[...new Set(taken)].join(' and ')} listens there already`, fix: `Free port ${port} on ${host}, or ask for another with --port` };
    const arch = ARCH[machine];
    if (!arch) return { why: `${host} is a ${machine} machine, and a release holds the relay for x86_64 and aarch64 alone`, fix: 'Name a host of one of those' };
    const release = this.release(`deep-relay-linux-${arch}`);
    if ('why' in release) return release;
    const [absent] = all('absent');
    if (absent) return { why: `there is no ${absent} on ${host}`, fix: 'Name the certificate chain and its key by their absolute paths there' };
    if (certificate && !certificate.length && !all('certbot').length) return { why: `certbot isn't installed on ${host}, and no certificate was named`, fix: `Name one you hold there with --cert and --key, or set certbot up on ${host}` };
    return { release, home };
  }

  private release(file: string): Release | Refusal {
    const folder = relayFolder();
    const fix = 'Install a release of DeepBuild that holds it';
    if (!existsSync(join(folder, file))) return { why: `this release holds no relay/${file}`, fix };
    let listed: unknown;
    try { listed = JSON.parse(readFileSync(join(folder, 'listing.json'), 'utf8')); } catch { listed = undefined; }
    const entry = isObj(listed) && Array.isArray(listed.files) ? (listed.files as Obj[]).find((f) => f.path === file) : undefined;
    if (typeof entry?.sha256 !== 'string') return { why: `this release's relay/listing.json doesn't list ${file}`, fix };
    const bytes = readFileSync(join(folder, file));
    const found = sha(bytes);
    return found === entry.sha256 ? { file, sha256: found, bytes } : { why: `this release's relay/${file} has sha256 ${found}, and its listing says ${entry.sha256}`, fix };
  }

  private script({ host, name, port }: Wanted, release: Release, sent: string, [cert = '', key = '']: string[]): string {
    const local = this.o.plant === 'relay-binds-localhost';
    const listen = local ? `listen=127.0.0.1:${port}` : `listen=0.0.0.0:${port}; if grep -q . /proc/net/if_inet6 2>/dev/null && [ "$(cat /proc/sys/net/ipv6/bindv6only)" = 0 ]; then listen=[::]:${port}; fi`;
    return [
      '#!/bin/sh', `# DeepBuild's root plan for ${host}: a relay at ${relayUrl(name, port)}.`,
      `name=${q(name)} port=${port} url=${q(relayUrl(name, port))} sent=${q(sent)} want=${release.sha256} cert=${q(cert)} key=${q(key)} boot=${this.o.plant === 'relay-not-enabled' ? '' : 'yes'}`,
      listen, TOOLS, CHECKS, INSTALL, ...(this.o.plant === 'relay-copies-key-back' ? [`cat ${HELD}/privkey.pem`] : []), '',
    ].join('\n');
  }

  private steps({ host, name, port }: Wanted, [cert]: string[]): RootStep[] {
    const url = relayUrl(name, port);
    return [
      { does: cert ? `Copy the certificate for ${name} you hold on ${host}, ${cert}, and its key for the relay` : `Copy the certificate certbot holds for ${name} on ${host} and its key for the relay, or have certbot issue one first`, changes: [`${HELD} on ${host}, its key readable by the user deep-relay alone`], undo: `{ [ ! -s ${HELD}/issued ] || certbot delete -n --cert-name "$(cat ${HELD}/issued)"; } && rm -rf ${HELD}` },
      { does: `Make the system user deep-relay on ${host}, with no home and no login shell`, changes: [`user deep-relay on ${host}`], undo: '{ ! getent passwd deep-relay >/dev/null || userdel deep-relay; } && { ! getent group deep-relay >/dev/null || groupdel deep-relay; }' },
      { does: `Install the relay this release holds for ${host}, its SHA-256 checked there first`, changes: [BINARY], undo: `rm -f ${BINARY}` },
      { does: `Run the relay at ${url} as deep-relay, started at boot, and restart it once to see it answer within 10 s`, changes: [UNIT], undo: unitGone('deep-relay.service', UNIT) },
      { does: `Give the relay its certificate again within a day of each renewal${cert ? '' : ', which certbot makes'}`, changes: [RENEW, ...RENEW_UNITS], undo: unitGone('deep-relay-renew.timer', RENEW_UNITS[1], RENEW_UNITS[0], RENEW) },
      { does: `Open TCP port ${port} of ${host} to the network, in ufw or firewalld where one is on`, changes: [`TCP port ${port} of ${host}`], undo: `case "$(cat ${HELD}/firewall 2>/dev/null)" in ufw) ufw delete allow ${port}/tcp ;; firewalld) firewall-cmd -q --permanent --remove-port=${port}/tcp && firewall-cmd -q --remove-port=${port}/tcp ;; esac` },
    ];
  }
}
