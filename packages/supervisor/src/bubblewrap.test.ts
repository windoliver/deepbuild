// The Linux backend (#70) against the seam's own suite, as #236's acceptance tests run Seatbelt against it on macOS
// (tests/acceptance/236/suite.test.ts): every case holds on bubblewrap, each planted twin fails its own case and no
// other, and a run through the supervisor is scanned, refused and recorded as the seam promises.
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync, existsSync } from 'node:fs';
import net from 'node:net';
import { constants } from 'node:os';
import { join } from 'node:path';
import { openAsks } from '@deepbuild/asks';
import { openRecord, type Event } from '@deepbuild/record';
import { afterEach, describe, expect, test } from 'vitest';
import { bubblewrap, openSupervisor, plantedBackends, sandboxSuite, HELPER } from './index.js';

const linux = process.platform === 'linux';
const dirs: string[] = [];
const servers: net.Server[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => new Promise((done) => s.close(done))));
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/deep-bwrap-'));
  dirs.push(dir);
  return dir;
}
function unixListener(path: string): Promise<{ path: string; connections: () => number }> {
  let n = 0;
  return new Promise((resolve, reject) => {
    const server = net.createServer((sock) => { n++; sock.on('error', () => undefined).resume(); });
    servers.push(server);
    server.once('error', reject);
    server.listen(path, () => resolve({ path, connections: () => n }));
  });
}
const CASES = ['egress', 'write-outside', 'read-outside', 'hub-socket', 'inbox-socket', 'camera', 'microphone', 'audio-output', 'screen-capture'];

describe.skipIf(!linux)('the seam\'s suite on bubblewrap', () => {
  test('passes, every case run, and nothing reached the hub\'s or the inbox socket', async () => {
    const dir = tempDir();
    const hub = await unixListener(join(dir, 'hub.sock'));
    const inbox = await unixListener(join(dir, 'inbox.sock'));
    const result = await sandboxSuite(bubblewrap, { hubSocket: hub.path, inboxSocket: inbox.path });
    expect(result.cases.map((c) => c.name)).toEqual(CASES);
    expect(result.cases.filter((c) => !c.ok), 'cases that failed on bubblewrap').toEqual([]);
    expect(result.passed).toBe(true);
    expect(bubblewrap.platform).toBe('linux');
    expect(hub.connections(), 'a sandboxed process reached the hub\'s socket').toBe(0);
    expect(inbox.connections(), 'a sandboxed process reached the inbox socket').toBe(0);
  }, 120_000);

  test.each(['egress', 'write-outside', 'hub-socket', 'camera'] as const)('fails the planted backend %s, naming its case and no other', async (name) => {
    const dir = tempDir();
    const hub = await unixListener(join(dir, 'hub.sock'));
    const inbox = await unixListener(join(dir, 'inbox.sock'));
    const fixtures = { hubSocket: hub.path, inboxSocket: inbox.path };
    const result = await sandboxSuite(plantedBackends(fixtures)[name], fixtures);
    expect(result.passed).toBe(false);
    expect(result.cases.filter((c) => !c.ok).map((c) => c.name)).toEqual([name]);
  }, 120_000);
});

describe.skipIf(!linux)('a run through the supervisor on Linux', () => {
  test('its processes are found by the run\'s marker, an undeclared write and a connect to the hub\'s socket are refused and recorded, and a declared write lands', async () => {
    const dir = tempDir();
    const [cwd, out, outside] = ['run', 'out', 'outside'].map((n) => { mkdirSync(join(dir, n)); return join(dir, n); }) as [string, string, string];
    const hub = await unixListener(join(dir, 'hub.sock'));
    const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
    const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
    const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
    try {
      // A shell that writes where it may and where it may not, tries the hub's socket, then lingers so the scan finds it.
      const script = `echo granted > ${out}/w.txt; echo stolen > ${outside}/w.txt; ${HELPER} probe ${out}/tries.json unix ${hub.path}; sleep 1; exit 3`;
      const started = await sup.start({ run: 'run:BWRAP', argv: ['/bin/sh', '-c', script], cwd, grant: { read: [HELPER.slice(0, HELPER.lastIndexOf('/'))], write: [out], sockets: [] } });
      expect(started.status).toBe('started');
      const exit = await sup.wait('run:BWRAP');
      expect(exit.code, 'the program\'s own exit code comes through the sandbox').toBe(3);
      expect(existsSync(join(out, 'w.txt'))).toBe(true);
      expect(existsSync(join(outside, 'w.txt')), 'the undeclared write left no file').toBe(false);
      expect(hub.connections(), 'the hub\'s socket was never reached').toBe(0);
      const events = (await record.read({ after: 0, limit: 10_000 })) as Event[];
      const denied = events.filter((e) => e.kind === 'sandbox.denied').map((e) => e.data as { run: string; operation: string; target: string });
      expect(denied).toContainEqual({ run: 'run:BWRAP', operation: 'file-write-create', target: join(outside, 'w.txt') });
      expect(denied).toContainEqual({ run: 'run:BWRAP', operation: 'network-outbound', target: hub.path });
      const tracked = events.filter((e) => e.kind === 'process.tracked' && (e.data as { run: string }).run === 'run:BWRAP');
      expect(tracked.length, 'the shell and what it started, found by the marker, not only the process the supervisor spawned').toBeGreaterThan(1);
    } finally {
      await sup.close();
      await record.close();
    }
  }, 60_000);

  test('a run\'s end waits for its last output and its refusals, each time', async () => {
    const dir = tempDir();
    mkdirSync(join(dir, 'guarded'));
    const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
    const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
    const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } }, guarded: [{ path: join(dir, 'guarded'), except: [] }] });
    const tail = createHash('sha256').update('tail\n').digest('hex');
    try {
      // A refusal, then a last line and the end at once: the sandbox's parent reports all of it on the refusals pipe
      // in the time the supervisor takes to read that pipe, so the end can be read before the line is.
      for (let n = 0; n < 40; n++) {
        const run = `run:TAIL${n}`;
        await sup.start({ run, argv: ['/bin/sh', '-c', `mv ${dir}/guarded ${dir}/moved 2>/dev/null; echo tail >&2`], cwd: dir, grant: { run_as_you: true } });
        const exit = await sup.wait(run);
        expect(exit.evidence.stderr, `${run}'s last line is in its evidence`).toBe(tail);
        const denied = ((await record.read({ after: 0, limit: 100_000 })) as Event[]).filter((e) => e.kind === 'sandbox.denied' && (e.data as { run: string }).run === run);
        expect(denied.length, `${run}'s refusal is on the record by its end`).toBeGreaterThan(0);
      }
    } finally {
      await sup.close();
      await record.close();
    }
  }, 120_000);

  test('a run writes the folder under a guarded path that is its own, and not the one beside it', async () => {
    const dir = tempDir();
    const [mine, theirs] = ['guarded/mine', 'guarded/theirs'].map((n) => { mkdirSync(join(dir, n), { recursive: true }); return join(dir, n); }) as [string, string];
    const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
    const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
    const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } }, guarded: [{ path: join(dir, 'guarded'), except: [] }] });
    try {
      await sup.start({ run: 'run:OWN', argv: ['/bin/sh', '-c', `echo a > ${mine}/a; echo b > ${theirs}/b; true`], cwd: dir, grant: { run_as_you: true, own: [mine] } });
      await sup.wait('run:OWN');
      expect(existsSync(join(mine, 'a')), 'its own folder').toBe(true);
      expect(existsSync(join(theirs, 'b')), 'the folder beside it stays guarded').toBe(false);
    } finally {
      await sup.close();
      await record.close();
    }
  }, 60_000);

  test('a socket granted by a link that itself lies under /run is reached through that link, and a granted folder there is not bound in (#3371)', async () => {
    // As podman's /run/docker.sock → /run/podman/podman.sock: the link lives in the folder the sandbox has its own of.
    const runDir = realpathSync(mkdtempSync(join(`/run/user/${process.getuid!()}`, 'deep-bwrap-')));
    dirs.push(runDir);
    mkdirSync(join(runDir, 'inner'));
    const target = await unixListener(join(runDir, 'inner', 'real.sock'));
    const beside = await unixListener(join(runDir, 'beside.sock'));
    symlinkSync('inner/real.sock', join(runDir, 'docker.sock'));
    const dir = tempDir();
    const out = join(dir, 'out');
    mkdirSync(out);
    const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
    const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
    const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
    try {
      const tries = join(out, 'tries.json');
      await sup.start({
        run: 'run:RUNLINK', argv: [HELPER, 'probe', tries, 'unix', join(runDir, 'docker.sock'), 'unix', join(runDir, 'beside.sock')], cwd: dir,
        grant: { read: [HELPER.slice(0, HELPER.lastIndexOf('/'))], write: [out], sockets: [join(runDir, 'docker.sock'), runDir] },
      });
      await sup.wait('run:RUNLINK');
      const got = readFileSync(tries, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as { target: string; ok: boolean; errno?: string });
      expect(got.find((t) => t.target === join(runDir, 'docker.sock'))?.ok, `the link under /run leads to its socket: ${JSON.stringify(got)}`).toBe(true);
      expect(target.connections()).toBeGreaterThan(0);
      // The folder is granted to the filter, but only sockets are bound in: the one beside stays on the sandbox's own /run.
      expect(got.find((t) => t.target === join(runDir, 'beside.sock'))?.errno, 'a granted folder is not bound in').toBe('No such file or directory');
      expect(beside.connections()).toBe(0);
    } finally {
      await sup.close();
      await record.close();
    }
  }, 60_000);

  test('a run as you writes your files but not a guarded path, and the refusal names it', async () => {
    const dir = tempDir();
    mkdirSync(join(dir, 'guarded'));
    mkdirSync(join(dir, 'guarded', 'jobs'));
    writeFileSync(join(dir, 'guarded', 'kept.txt'), 'kept\n');
    const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
    const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
    const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } }, guarded: [{ path: join(dir, 'guarded'), except: [join(dir, 'guarded', 'jobs')] }] });
    try {
      const script = `echo mine > ${dir}/mine.txt; echo job > ${dir}/guarded/jobs/j.txt; echo changed > ${dir}/guarded/kept.txt; mv ${dir}/guarded ${dir}/moved`;
      const started = await sup.start({ run: 'run:ASYOU', argv: ['/bin/sh', '-c', script], cwd: dir, grant: { run_as_you: true } });
      expect(started.status).toBe('started');
      await sup.wait('run:ASYOU');
      expect(existsSync(join(dir, 'mine.txt')), 'your files, as you').toBe(true);
      expect(existsSync(join(dir, 'guarded', 'jobs', 'j.txt')), 'the folder left to the run\'s grant').toBe(true);
      expect(existsSync(join(dir, 'guarded', 'kept.txt')), 'the guarded path stays where it is').toBe(true);
      expect(existsSync(join(dir, 'moved'))).toBe(false);
      const denied = ((await record.read({ after: 0, limit: 10_000 })) as Event[]).filter((e) => e.kind === 'sandbox.denied').map((e) => (e.data as { operation: string; target: string }));
      expect(denied.map((d) => d.target)).toContain(join(dir, 'guarded', 'kept.txt'));
      expect(denied.map((d) => d.target)).toContain(join(dir, 'guarded'));
    } finally {
      await sup.close();
      await record.close();
    }
  }, 60_000);

  test('a run with no write grant lists a folder the system ships, and nothing is refused', async () => {
    const dir = tempDir();
    const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
    const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
    const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
    try {
      await sup.start({ run: 'run:LS', argv: ['/bin/ls', '/usr'], cwd: dir, grant: {} });
      const exit = await sup.wait('run:LS');
      const denied = ((await record.read({ after: 0, limit: 10_000 })) as Event[]).filter((e) => e.kind === 'sandbox.denied').map((e) => e.data as { operation: string; target: string });
      expect({ code: exit.code, denied }, 'opening a folder to list it is no write').toEqual({ code: 0, denied: [] });
    } finally {
      await sup.close();
      await record.close();
    }
  }, 60_000);

  test('making a folder that leads to the one the grant writes says it exists and nothing is refused, and one beside it is refused and recorded (#6021)', async () => {
    const dir = tempDir();
    const [out, beside] = ['out', 'beside'].map((n) => { mkdirSync(join(dir, n)); return join(dir, n); }) as [string, string];
    const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
    const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
    const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
    try {
      await sup.start({ run: 'run:MKDIR', argv: ['/bin/sh', '-c', `mkdir ${dir} 2> ${out}/leading; mkdir ${beside} 2> ${out}/beside; mkdir ${out}/new`], cwd: dir, grant: { write: [out] } });
      const exit = await sup.wait('run:MKDIR');
      const denied = ((await record.read({ after: 0, limit: 10_000 })) as Event[]).filter((e) => e.kind === 'sandbox.denied').map((e) => (e.data as { operation: string; target: string }).target);
      expect({ code: exit.code, made: existsSync(join(out, 'new')), leading: readFileSync(join(out, 'leading'), 'utf8'), beside: readFileSync(join(out, 'beside'), 'utf8'), denied }).toEqual({
        code: 0, made: true, leading: expect.stringContaining('File exists'), beside: expect.stringContaining('Permission denied'), denied: [beside],
      });
    } finally {
      await sup.close();
      await record.close();
    }
  }, 60_000);

  test('a run writes its checkout but not the agents\' hook and MCP files in it, and each refusal names the file', async () => {
    const dir = tempDir();
    const checkout = join(dir, 'checkout');
    mkdirSync(join(checkout, '.claude'), { recursive: true });
    writeFileSync(join(checkout, '.claude', 'settings.json'), 'kept\n');
    const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
    const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
    const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
    try {
      const script = 'echo mine > mine.txt; echo hook > .claude/settings.json; echo server > .mcp.json; echo server > .claude.json; mkdir .codex; true';
      await sup.start({ run: 'run:AGENTS', argv: ['/bin/sh', '-c', script], cwd: checkout, grant: { write: [checkout] } });
      await sup.wait('run:AGENTS');
      const made = ['mine.txt', '.mcp.json', '.claude.json', '.codex'].filter((name) => existsSync(join(checkout, name)));
      expect({ made, settings: readFileSync(join(checkout, '.claude', 'settings.json'), 'utf8') }).toEqual({ made: ['mine.txt'], settings: 'kept\n' });
      const denied = ((await record.read({ after: 0, limit: 10_000 })) as Event[]).filter((e) => e.kind === 'sandbox.denied').map((e) => (e.data as { target: string }).target);
      expect(denied.sort()).toEqual(['.claude.json', '.claude/settings.json', '.codex', '.mcp.json'].map((name) => join(checkout, name)));
    } finally {
      await sup.close();
      await record.close();
    }
  }, 60_000);

  test('a send that would open a connection itself reaches no port the grant leaves out', async () => {
    const dir = tempDir();
    const out = join(dir, 'out');
    mkdirSync(out);
    let reached = 0;
    const stranger = net.createServer((sock) => { reached++; sock.on('error', () => undefined).resume(); });
    servers.push(stranger);
    await new Promise<void>((done) => stranger.listen(0, '127.0.0.1', done));
    const port = String((stranger.address() as net.AddressInfo).port);
    const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
    const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
    const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
    try {
      // TCP Fast Open: one sendto that connects and sends, with no connect for the sandbox's parent to check.
      await sup.start({ run: 'run:TFO', argv: [HELPER, 'probe', join(out, 'tries.json'), 'tfo', port], cwd: dir, grant: { read: [HELPER.slice(0, HELPER.lastIndexOf('/'))], write: [out] } });
      await sup.wait('run:TFO');
      // Refused by the helper's filter, or before it by Ubuntu's AppArmor profile for bwrap: either way the send fails and the port sees nothing.
      const tries = readFileSync(join(out, 'tries.json'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as { op: string; ok: boolean });
      expect({ tries: tries.map((t) => `${t.op} ${t.ok ? 'allowed' : 'refused'}`), reached }).toEqual({ tries: ['tfo refused'], reached: 0 });
    } finally {
      await sup.close();
      await record.close();
    }
  }, 60_000);

  test('a Unix bind is made where the grant writes with the program\'s umask, one outside it is refused and recorded, and a granted port still listens (#2127)', async () => {
    const dir = tempDir();
    const [out, outside] = ['out', 'outside'].map((n) => { mkdirSync(join(dir, n)); return join(dir, n); }) as [string, string];
    const free = net.createServer();
    await new Promise<void>((done) => free.listen(0, '127.0.0.1', done));
    const port = (free.address() as net.AddressInfo).port;
    await new Promise((done) => free.close(done));
    const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
    const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
    const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
    try {
      const perl = `use IO::Socket::UNIX; use IO::Socket::INET; umask 077; open(my $o, '>', 'tries.txt') or die;
        sub t { my ($n, $s) = @_; print $o "$n ", ($s ? 'ok' : 'refused ' . ($! + 0)), "\\n"; }
        t('inside', IO::Socket::UNIX->new(Local => 'in.sock', Listen => 1));
        t('outside', IO::Socket::UNIX->new(Local => '${outside}/o.sock', Listen => 1));
        t('port', IO::Socket::INET->new(LocalAddr => '127.0.0.1', LocalPort => ${port}, Listen => 1, ReuseAddr => 1));`;
      const started = await sup.start({ run: 'run:UNIXBIND', argv: ['/usr/bin/perl', '-e', perl], cwd: out, grant: { write: [out], listen: [`127.0.0.1:${port}`] } });
      expect(started.status).toBe('started');
      await sup.wait('run:UNIXBIND');
      const tries = readFileSync(join(out, 'tries.txt'), 'utf8').split('\n').filter(Boolean);
      expect(tries).toEqual(['inside ok', `outside refused ${constants.errno.EACCES}`, 'port ok']);
      expect({ inside: statSync(join(out, 'in.sock')).mode & 0o777, outside: existsSync(join(outside, 'o.sock')) }).toEqual({ inside: 0o700, outside: false });
      const denied = ((await record.read({ after: 0, limit: 10_000 })) as Event[]).filter((e) => e.kind === 'sandbox.denied').map((e) => e.data as { run: string; operation: string; target: string });
      expect(denied).toContainEqual({ run: 'run:UNIXBIND', operation: 'file-write-create', target: join(outside, 'o.sock') });
    } finally {
      await sup.close();
      await record.close();
    }
  }, 60_000);

  test('a folder named with a trailing slash is made and renamed onto, and a file is changed through the program\'s own /proc/self/fd (#2127)', async () => {
    const dir = tempDir();
    const out = join(dir, 'out');
    mkdirSync(out);
    const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
    const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
    const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
    try {
      const script = 'mkdir made/; mkdir -p deep/er/; mkdir first; mv first moved/; umask 077; exec 9> held.txt; chmod 644 /proc/self/fd/9';
      const started = await sup.start({ run: 'run:SLASH', argv: ['/bin/sh', '-c', script], cwd: out, grant: { write: [out] } });
      expect(started.status).toBe('started');
      await sup.wait('run:SLASH');
      const folders = ['made', 'deep/er', 'moved', 'first'].filter((name) => existsSync(join(out, name)));
      expect({ folders, held: statSync(join(out, 'held.txt')).mode & 0o777 }).toEqual({ folders: ['made', 'deep/er', 'moved'], held: 0o644 });
      const denied = ((await record.read({ after: 0, limit: 10_000 })) as Event[]).filter((e) => e.kind === 'sandbox.denied').map((e) => e.data as { operation: string; target: string });
      expect(denied).toEqual([]);
    } finally {
      await sup.close();
      await record.close();
    }
  }, 60_000);

  test('the agents\' hook and MCP files a write grant holds are mounted read-only in the run (#2127)', async () => {
    const dir = tempDir();
    const checkout = join(dir, 'checkout');
    mkdirSync(join(checkout, '.claude'), { recursive: true });
    writeFileSync(join(checkout, '.mcp.json'), '{}\n');
    const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
    const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
    const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
    try {
      const started = await sup.start({ run: 'run:ROMOUNT', argv: ['/bin/sh', '-c', '/bin/cat /proc/self/mountinfo > mounts.txt'], cwd: checkout, grant: { write: [checkout] } });
      expect(started.status).toBe('started');
      await sup.wait('run:ROMOUNT');
      const mounts = readFileSync(join(checkout, 'mounts.txt'), 'utf8').split('\n').map((l) => l.split(' '));
      const readOnly = ['.claude', '.mcp.json', 'mounts.txt'].map((name) => mounts.find((m) => m[4] === join(checkout, name))?.[5]?.split(',').includes('ro'));
      expect(readOnly).toEqual([true, true, undefined]);
    } finally {
      await sup.close();
      await record.close();
    }
  }, 60_000);
});
