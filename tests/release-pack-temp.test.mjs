// A refused or stopped pack removes its temporary folder and never reports success. fail() exits the process and a
// stop signal ends it, both skipping the finally that removes the folder, so each used to leave its whole clean
// checkout behind in the temp folder (6-7 GB each on a Mac); a stop the pack's synchronous run never read let it finish.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { closeSync, constants, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/release-pack.mjs', import.meta.url));
const until = async (done, late, ms = 30_000) => {
  // deadline: bounds the wait for a state the pack, its clone or its watcher comes to on its own
  for (const end = Date.now() + ms; !done(); ) {
    assert.ok(Date.now() < end, late());
    await new Promise((r) => setImmediate(r));
  }
};
// The pack's watcher names the folder it removes on its command line, so one still alive shows there.
const watchersGone = (temp) => {
  const naming = () => execFileSync('ps', ['-axww', '-o', 'command='], { encoding: 'utf8', maxBuffer: 1 << 28 }).split('\n').filter((l) => l.includes(temp) && !l.startsWith('ps '));
  return until(() => !naming().length, () => `a process outlived the pack's folder: ${naming().join(' | ').slice(0, 300)}`, 10_000);
};

const plant = (t, { held, bin } = {}) => {
  const root = mkdtempSync(join(tmpdir(), 'release-pack-temp-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const [repo, temp, tools, out] = ['repo', 'temp', 'bin', 'out'].map((name) => join(root, name));
  for (const d of [repo, temp, tools]) mkdirSync(d);
  const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  if (held) writeFileSync(join(tools, 'git'), `#!/bin/sh\nif [ "$1" = clone ]; then "${realGit}" "$@" || exit $?; : > "${join(root, 'hung')}"; ${held(root)} fi\nexec "${realGit}" "$@"\n`, { mode: 0o755 });
  writeFileSync(join(repo, 'package.json'), JSON.stringify({ name: 'planted', version: '1.0.0', bin }));
  const env = { PATH: `${tools}:${process.env.PATH ?? ''}`, HOME: root, TMPDIR: temp, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
  const git = (...args) => execFileSync(realGit, args, { cwd: repo, env, encoding: 'utf8' }).trim();
  git('init', '-q');
  git('add', '-A');
  git('commit', '-qm', 'planted');
  const args = [script, '--repo', repo, '--commit', git('rev-parse', 'HEAD'), '--out', out];
  return { root, temp, out, args, env, packed: () => readdirSync(temp).filter((n) => n.startsWith('release-pack-')) };
};
const start = (t, { args, env }) => {
  const child = spawn(process.execPath, args, { env, detached: true, stdio: 'ignore' });
  t.after(() => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ } });
  return { pid: child.pid, exited: new Promise((done) => child.on('exit', (code, sig) => done({ code, sig }))) };
};
const startedToClone = async (t, held, which = '') => {
  const pack = plant(t, { held });
  const child = start(t, pack);
  await until(() => existsSync(join(pack.root, 'hung')), () => `${which}the pack never cloned into its temp folder`);
  return { ...pack, ...child };
};
const hang = () => 'exec sleep 60;';
const untilReleased = (root) => `n=0; while [ ! -e "${join(root, 'release')}" ] && [ $n -lt 1200 ]; do sleep 0.05; n=$((n+1)); done;`;

test('a pack refused for a missing bin leaves no release-pack folder in the temp folder', async (t) => {
  const { temp, args, env, packed } = plant(t, { bin: { planted: 'bin/missing.js' } });
  const r = spawnSync(process.execPath, args, { env, encoding: 'utf8' });
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /bin bin\/missing\.js is not in the archive/);
  assert.deepEqual(packed(), []);
  await watchersGone(temp);
});

test('a pack whose process group is stopped by SIGTERM or SIGINT leaves no release-pack folder', async (t) => {
  for (const signal of ['SIGTERM', 'SIGINT']) {
    // A git whose clone hangs after it finishes, so the stop lands while the pack's temp folder holds a checkout. The
    // marker is written once git has exited, so the stop never lands on a git that may finish anyway: a shell waiting on
    // a child that outlives SIGINT goes on to the hang, and the pack then completes with the signal unread.
    const { pid, exited, packed } = await startedToClone(t, hang, `${signal}: `);
    process.kill(-pid, signal);
    const { code } = await exited;
    assert.notEqual(code, 0, `${signal}: a stopped pack must not report success`);
    assert.deepEqual(packed(), [], `${signal}: the stopped pack left its temp folder`);
  }
});

test('a pack killed outright with its process group, as a test timeout kills it, leaves no release-pack folder', async (t) => {
  // The same hanging clone: SIGKILL runs nothing in the pack, so only what outlives it can remove the folder.
  const { temp, pid, exited, packed } = await startedToClone(t, hang);
  process.kill(-pid, 'SIGKILL');
  assert.equal((await exited).sig, 'SIGKILL');
  await until(() => !packed().length, () => `the killed pack left its temp folder: ${packed().join(', ')}`);
  await watchersGone(temp);
});

test('a pack killed outright alone, its clone writing on into the folder after it, leaves no release-pack folder', async (t) => {
  // As a harness timeout kills only the pack's pid: its clone runs on, then writes under the folder, as git and the
  // stage step do, after the pack is gone.
  const writeLate = (root) => `${untilReleased(root)} for last; do :; done; mkdir -p "$last/late"; : > "${join(root, 'wrote')}"; exit 0;`;
  const { root, temp, pid, exited, packed } = await startedToClone(t, writeLate);
  process.kill(pid, 'SIGKILL');
  assert.equal((await exited).sig, 'SIGKILL');
  // deadline: bounds the window, four of the watcher's polls, in which one acting on the pack's death alone would act
  for (const end = Date.now() + 2_000; Date.now() < end; ) {
    assert.ok(packed().length, 'the folder went while the clone the killed pack left still wrote in it');
    await new Promise((r) => setImmediate(r));
  }
  writeFileSync(join(root, 'release'), '');
  await until(() => existsSync(join(root, 'wrote')), () => 'the planted clone never wrote after the pack was killed');
  await until(() => !packed().length, () => `the killed pack left its temp folder: ${packed().join(', ')}`);
  await watchersGone(temp);
});

test('a pack sent SIGTERM alone while its child runs on stops once the child returns, writing nothing', async (t) => {
  // A git whose clone, once finished, holds until the test lets it go: the stop goes to the pack's pid alone, so the
  // child never sees it and returns normally, and the pack must still act on the stop rather than finish the pack.
  const { root, out, pid, exited, packed } = await startedToClone(t, (root) => `${untilReleased(root)} exit 0;`);
  process.kill(pid, 'SIGTERM');
  writeFileSync(join(root, 'release'), '');
  const { code, sig } = await exited;
  assert.ok(code !== 0 || sig !== null, `a pack stopped by SIGTERM reported success (code ${code})`);
  assert.equal(existsSync(join(out, 'manifest.json')), false, 'a stopped pack wrote its manifest');
  assert.deepEqual(packed(), [], 'the stopped pack left its temp folder');
});

test('a pack stopped while it writes its out folder removes the archive and manifest it wrote there', async (t) => {
  const pack = plant(t);
  const { out, packed } = pack;
  mkdirSync(out);
  // The manifest's path is a FIFO, so the pack's write of it holds until the test reads it: the stop lands with the
  // archive already copied to <out> and the manifest being written.
  const manifest = join(out, 'manifest.json');
  execFileSync('mkfifo', [manifest]);
  const { pid, exited } = start(t, pack);
  await until(() => existsSync(join(out, 'planted-1.0.0.tgz')), () => 'the pack never copied its archive to its out folder');
  process.kill(pid, 'SIGTERM');
  // Read without blocking: a blocking open that pairs with the pack's open as the stop interrupts it reads EOF at once
  // (macOS), and the pack's retried open then waits for a reader that has gone. Until the pack writes, a read finds no
  // writer or no bytes; the manifest is read once its writer has closed it.
  const fd = openSync(manifest, constants.O_RDONLY | constants.O_NONBLOCK);
  const chunk = Buffer.alloc(1 << 16);
  let written = '';
  try {
    // deadline: bounds the wait for the stopped pack to write its manifest
    for (const end = Date.now() + 30_000; ; ) {
      let n = -1;
      try { n = readSync(fd, chunk); } catch (e) { if (e.code !== 'EAGAIN') throw e; }
      if (n > 0) written += chunk.toString('utf8', 0, n);
      else if (n === 0 && written) break;
      assert.ok(Date.now() < end, 'the stopped pack never wrote its manifest');
      await new Promise((r) => setImmediate(r));
    }
  } finally {
    closeSync(fd);
  }
  assert.match(written, /"planted"/);
  const { code, sig } = await exited;
  assert.ok(code !== 0 || sig !== null, `a pack stopped by SIGTERM reported success (code ${code})`);
  assert.deepEqual(readdirSync(out), [], 'the stopped pack left what it wrote to its out folder');
  assert.deepEqual(packed(), [], 'the stopped pack left its temp folder');
});
