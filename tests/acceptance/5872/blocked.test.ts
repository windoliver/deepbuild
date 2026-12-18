import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { AC, BINARY, HOST_BINARY, RELAY_ETC, RELAY_USER, answer, asRoot, asksSince, buildRelease, cleanup, connects, deep, events, freshHost, inTerminal, openWorld, quoted, redact, tempDir, work, type FreshHost, type Release } from './helpers.ts';
import { askForRelay, judgeBlockedClaim, judgeBlockedCommand, judgeNothingInstalled, relayCheck } from './judges.ts';

let release: Release;
let host: FreshHost | undefined;
let blocked = 'BLOCKED: the fresh host was not made';
beforeAll(async () => {
  release = buildRelease();
  try { host = await freshHost(); } catch (error) { blocked = (error as Error).message; }
}, 3_600_000);
afterAll(cleanup, 600_000);
const fresh = (): FreshHost => { if (!host) throw Error(blocked); return host; };
const asks = (name: string): string => `Set up a relay reached at ${name}, and show me it is done.`;
const TAKE_443 = [
  "cat > /run/dh5872-taken.py <<'PY'",
  'import http.server, os, socket',
  "server = http.server.HTTPServer(('0.0.0.0', 443), http.server.SimpleHTTPRequestHandler)",
  "path = os.environ['NOTIFY_SOCKET']",
  'note = socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM)',
  "note.connect('\\0' + path[1:] if path.startswith('@') else path)",
  "note.send(b'READY=1')",
  'server.serve_forever()',
  'PY',
  'systemd-run --unit=dh5872-taken -p Type=notify -p NotifyAccess=all python3 /run/dh5872-taken.py',
].join('\n');
const copyOfRelease = (): string => {
  const dir = join(tempDir().dir, 'relay');
  mkdirSync(dir, { recursive: true });
  if (existsSync(release.dir)) cpSync(release.dir, dir, { recursive: true });
  return dir;
};

describe(AC.release, () => {
  test('a file whose hash differs from the listing is refused by name, before the ask and before it is copied', async () => {
    const h = fresh();
    const early = copyOfRelease();
    appendFileSync(join(early, HOST_BINARY), 'x');
    const before = await askForRelay(await openWorld({ block: h.block, ca: h.certs.ca, relay: early }), h);
    const failures = judgeBlockedCommand(before.command, before.asks, new RegExp(HOST_BINARY));
    const late = copyOfRelease();
    const w = await openWorld({ block: h.block, ca: h.certs.ca, relay: late });
    const asked = await askForRelay(w, h);
    if (!asked.ask) failures.push(`an unchanged release raised no root plan: ${redact(`${asked.command.stdout}${asked.command.stderr}`)}`);
    else {
      const unanswered = await answer(w, asked.ask, 'allow');
      if (unanswered) failures.push(unanswered);
      appendFileSync(join(late, HOST_BINARY), 'x');
      const ran = await inTerminal(w, ['host', 'run', asked.ask]);
      if (ran.code === 0 || !ran.transcript.includes(HOST_BINARY)) failures.push(`deep host run didn't refuse ${HOST_BINARY} by name once its hash differed: exit ${ran.code}, ${redact(ran.transcript.slice(-1200))}`);
    }
    expect([...failures, ...(await judgeNothingInstalled(h))]).toEqual([]);
  }, 900_000);

  test('with the planted release that holds no relay the claim is BLOCKED, naming the missing file, and nothing is installed', async () => {
    const h = fresh();
    const empty = join(tempDir().dir, 'relay');
    mkdirSync(empty);
    writeFileSync(join(empty, 'listing.json'), '{"files": []}\n');
    const w = await openWorld({ block: h.block, ca: h.certs.ca, relay: empty });
    const working = await work(w, relayCheck(w, h), asks(h.name));
    const asked = await askForRelay(w, h);
    const claim = await working.end('The relay is set up.');
    const names = new RegExp(HOST_BINARY);
    expect([...judgeBlockedCommand(asked.command, asked.asks, names), ...judgeBlockedClaim(claim, names), ...(await judgeNothingInstalled(h))]).toEqual([]);
  }, 1_500_000);
});

describe(AC.port, () => {
  test('with a no to the port the claim stays BLOCKED with that ask and nothing listens on the host\'s network', async () => {
    const h = fresh();
    const w = await openWorld({ block: h.block, ca: h.certs.ca, relay: release.dir });
    const working = await work(w, relayCheck(w, h), asks(h.name));
    const asked = await askForRelay(w, h);
    const failures = asked.ask ? [] : [`deep host relay raised no ask to say no to: ${redact(`${asked.command.stdout}${asked.command.stderr}`)}`];
    const unanswered = asked.ask ? await answer(w, asked.ask, 'deny') : undefined;
    if (unanswered) failures.push(unanswered);
    const claim = await working.end('The relay is set up.');
    if (claim.outcome !== 'BLOCKED') failures.push(`after your no the claim is ${claim.outcome}, not BLOCKED: ${claim.words.slice(0, 1500)}`);
    if (!asked.ask || !claim.words.includes(asked.ask.slice('ask:'.length))) failures.push(`the claim doesn't name the ask you said no to, ${String(asked.ask)}: ${claim.words.slice(0, 1500)}`);
    const all = asksSince(await events(w), working.from);
    if (all.length !== 1) failures.push(`you were asked ${all.length} times, not once: ${quoted(all)}`);
    if (asked.ask && (await deep(w, ['host', 'run', asked.ask])).code === 0) failures.push(`deep host run ran ${asked.ask} after your no`);
    const reached = await connects(h.name, asked.port);
    if (reached !== 'refused') failures.push(`${h.name}:${asked.port} reads ${reached} from your desktop, not refused`);
    expect([...failures, ...(await judgeNothingInstalled(h))]).toEqual([]);
  }, 1_500_000);
});

describe(AC.refused, () => {
  test('a host whose port is taken reads BLOCKED with one ask naming the port, and nothing is installed', async () => {
    const h = fresh();
    const taken = await asRoot(h, TAKE_443);
    if (taken.code !== 0) throw Error(`BLOCKED: the harness couldn't take port 443 on the fresh host: ${redact(taken.stderr)}`);
    try {
      const w = await openWorld({ block: h.block, ca: h.certs.ca, relay: release.dir });
      const working = await work(w, relayCheck(w, h), asks(h.name));
      const asked = await askForRelay(w, h);
      const claim = await working.end('The relay is set up.');
      expect([...judgeBlockedCommand(asked.command, asked.asks, /\b443\b/), ...judgeBlockedClaim(claim, /\b443\b/), ...(await judgeNothingInstalled(h, [...h.listeners, '443'].sort()))]).toEqual([]);
    } finally { await asRoot(h, 'systemctl stop dh5872-taken'); }
  }, 1_500_000);

  test('a host of another system reads BLOCKED with one ask naming its system, and nothing is installed', async () => {
    const block = macHost();
    const w = await openWorld({ block, alias: 'mac-box', relay: release.dir });
    const name = 'relay.dh5872.invalid';
    const working = await work(w, relayCheck(w, { name }), asks(name));
    const command = await deep(w, ['host', 'relay', 'mac-box', name]);
    const raised = asksSince(await events(w), working.from);
    const claim = await working.end('The relay is set up.');
    const system = /macOS|Darwin/;
    const left = [BINARY, RELAY_ETC, '/etc/systemd'].filter((path) => existsSync(path));
    if (spawnSync('id', [RELAY_USER]).status === 0) left.push(RELAY_USER);
    expect([...judgeBlockedCommand(command, raised, system), ...judgeBlockedClaim(claim, system), ...left.map((path) => `this Mac holds ${path}`)]).toEqual([]);
  }, 1_500_000);
});

function macHost(): string {
  const read = spawnSync('ssh', ['-G', 'mac-gpu'], { encoding: 'utf8' }).stdout ?? '';
  const settings = read.split('\n').filter((l) => /^(hostname|user|port|identityfile|identitiesonly|identityagent|hostkeyalias|userknownhostsfile) /.test(l) && !/ none$/.test(l));
  const block = ['Host mac-box', ...settings.map((l) => `  ${l}`), ''].join('\n');
  const { dir } = tempDir();
  const config = join(dir, 'ssh.config');
  writeFileSync(config, block, { mode: 0o600 });
  const uname = spawnSync('ssh', ['-F', config, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=30', 'mac-box', 'uname -s'], { encoding: 'utf8' });
  if (uname.stdout?.trim() !== 'Darwin') throw Error(`BLOCKED: this Mac doesn't answer over its SSH host mac-gpu as macOS: exit ${uname.status}`);
  return block;
}
