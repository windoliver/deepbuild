import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ID = '#3934.5b34efd5';
const THROTTLE = realpathSync(fileURLToPath(new URL('../../../scripts/throttle.mjs', import.meta.url)));
const MACHINE = fileURLToPath(new URL('./plants/machine.mjs', import.meta.url));
const CORES = 8;
const UNSET = /^(?:DEEP_|NODE_TEST_CONTEXT$|NODE_OPTIONS$|CARGO_MAKEFLAGS$|MAKEFLAGS$|MFLAGS$|PLANT_)/;
const pause = (ms) => new Promise((done) => setTimeout(done, ms)); // deadline: the caller's own short wait

function sandbox(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-3934-')));
  const table = join(dir, 'table'), home = join(dir, 'user'), temp = join(dir, 'tmp'), machine = join(dir, 'machine.json');
  for (const folder of [table, home, temp]) mkdirSync(folder);
  const env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !UNSET.test(name))),
    NODE_OPTIONS: `--import=${pathToFileURL(MACHINE).href}`,
    PLANT_3934_MACHINE: machine,
    HOME: home,
    TMPDIR: temp,
    DEEP_THROTTLE_TABLE: table,
    DEEP_THROTTLE_ASIDE_MIN: '0.05',
  };
  const children = [];
  t.after(() => {
    for (const child of children) if (child.exitCode === null && child.signalCode === null) try { process.kill(-child.pid, 'SIGKILL'); } catch {}
    rmSync(dir, { recursive: true, force: true });
  });
  const box = { dir, table, env, children };
  box.machine = (idle, load) => {
    writeFileSync(`${machine}.next`, JSON.stringify({ cores: CORES, idle, load }));
    renameSync(`${machine}.next`, machine);
  };
  return box;
}

function ask(box, cls, name) {
  const started = join(box.dir, `${name}.started`), go = join(box.dir, `${name}.go`);
  const holder = `const fs = require('node:fs'); fs.writeFileSync(${JSON.stringify(started)}, ''); setTimeout(() => process.exit(9), 60000); const look = setInterval(() => { if (fs.existsSync(${JSON.stringify(go)})) process.exit(0); }, 50);`; // deadline: a held command ends itself after 60 s if the test never lets it go
  const child = spawn(process.execPath, [THROTTLE, cls, '--wait', '1', '--', process.execPath, '-e', holder], { cwd: box.dir, env: box.env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  box.children.push(child);
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  const ended = new Promise((done) => child.on('close', (status) => done({ status, output })));
  return {
    pid: child.pid,
    named: `the ${cls === 'timed' ? 'top-level timed request' : `${cls} request`} ${name} (throttle pid ${child.pid})`,
    ended,
    started: () => existsSync(started),
    go: () => writeFileSync(go, ''),
    output: () => output,
  };
}

const logOf = (box) => {
  const file = join(box.table, 'log');
  return existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : [];
};
const at = (box, event, pid) => logOf(box).findIndex((entry) => entry.event === event && entry.pid === pid);
const waiting = (box, pid) => {
  const file = join(box.table, 'table.json');
  return existsSync(file) && JSON.parse(readFileSync(file, 'utf8')).requests.some((request) => request.pid === pid);
};

async function until(box, check, what, ms = 20_000) { // deadline: every wait here is a few seconds of the throttle's own polls; 20 s is far past them
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() >= end) assert.fail(`${what} within ${ms / 1000} s; the log:\n${logOf(box).map((entry) => JSON.stringify(entry)).join('\n')}`);
    await pause(100); // deadline: one poll of a bounded wait
  }
}

async function asideWithBuildFlowing(t) {
  const box = sandbox(t);
  box.machine(1, 0.5);
  const timed = ask(box, 'timed', 'timed');
  await until(box, () => waiting(box, timed.pid) || timed.started(), `${timed.named} never joined the line`);
  await until(box, () => at(box, 'aside', timed.pid) >= 0 || timed.started(), `${timed.named}, with 1 of ${CORES} cores idle, neither started nor stood aside`);
  assert.ok(!timed.started(), `${timed.named} started its command with 1 of ${CORES} cores idle, under half, because the load read 0.5:\n${timed.output()}`);
  const build = ask(box, 'build', 'build');
  await until(box, () => build.started(), `${build.named}, behind ${timed.named} with 1 of ${CORES} cores idle and a load of 0.5, never started`);
  const aside = at(box, 'aside', timed.pid);
  assert.ok(aside >= 0, `${build.named} started but ${timed.named} never stood aside`);
  assert.ok(aside < at(box, 'granted', build.pid), `${build.named} was granted before ${timed.named} stood aside, while it drained`);
  assert.ok(!timed.started(), `${timed.named} started its command with 1 of ${CORES} cores idle, under half, because the load read 0.5:\n${timed.output()}`);
  return { box, timed, build };
}

test(`${ID} a drained top-level timed request with under half the cores idle stands aside after its bound, and build and test grants flow again, whatever the load`, async (t) => {
  const { box, timed, build } = await asideWithBuildFlowing(t);
  const check = ask(box, 'test', 'test');
  check.go();
  const { status, output } = await check.ended;
  assert.equal(status, 0, `${check.named}, asked while ${timed.named} stood aside, ended ${status}:\n${output}`);
  assert.ok(check.started(), `${check.named} ended without running its command:\n${output}`);
  assert.ok(!timed.started() && waiting(box, timed.pid), `${timed.named} must still wait, with 1 of ${CORES} cores idle`);
  build.go();
  assert.equal((await build.ended).status, 0, `${build.named} must end 0:\n${build.output()}`);
});

test(`${ID} once half the cores are idle the timed request drains again and runs alone: nothing is granted beside it`, async (t) => {
  const { box, timed, build } = await asideWithBuildFlowing(t);
  box.machine(CORES / 2, 2 * CORES);
  await until(box, () => at(box, 'drain', timed.pid) >= 0, `${timed.named} never drained again with ${CORES / 2} of ${CORES} cores idle and a load of ${2 * CORES}`);
  const later = ask(box, 'build', 'later');
  await pause(1500); // deadline: a held-off request is looked at again five times a second; 1.5 s is seven looks
  assert.ok(!later.started(), `${later.named} started while ${timed.named} drained`);
  assert.ok(!timed.started(), `${timed.named} started while ${build.named} still held its grant`);
  build.go();
  assert.equal((await build.ended).status, 0, `${build.named} must end 0:\n${build.output()}`);
  await until(box, () => timed.started(), `${timed.named}, drained with ${CORES / 2} of ${CORES} cores idle and a load of ${2 * CORES}, never started`);
  await pause(1500); // deadline: a held-off request is looked at again five times a second; 1.5 s is seven looks
  assert.ok(!later.started(), `${later.named} started beside ${timed.named}'s held timed grant`);
  timed.go();
  const ran = await timed.ended;
  assert.equal(ran.status, 0, `${timed.named} must end 0:\n${ran.output}`);
  await until(box, () => later.started(), `${later.named} never started after ${timed.named} gave its grant back`);
  assert.ok(at(box, 'granted', later.pid) > at(box, 'released', timed.pid), `${later.named} was granted before ${timed.named} gave its grant back`);
  later.go();
  assert.equal((await later.ended).status, 0, `${later.named} must end 0:\n${later.output()}`);
});
