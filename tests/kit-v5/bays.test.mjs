import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { WRONG } from './wrong.mjs';

const here = import.meta.dirname, scratch = mkdtempSync(join(tmpdir(), 'kit-v5-'));
const kit = join(scratch, 'kit');
cpSync(join(here, 'kit'), kit, { recursive: true });
if (process.env.WRONG_KIT) {
  const [right, wrong] = WRONG[process.env.WRONG_KIT], file = join(kit, 'run.mjs'), code = readFileSync(file, 'utf8');
  if (code.split(right).length !== 2) throw Error(`the wrong version ${process.env.WRONG_KIT} does not fit the kit once`);
  writeFileSync(file, code.replace(right, () => wrong));
}
const { Run } = await import(join(kit, 'run.mjs'));

const env = { ...process.env, XDG_RUNTIME_DIR: `/run/user/${userInfo().uid}`, TZ: 'UTC', LC_ALL: 'C' };
const said = (program, ...args) => spawnSync(program, args, { env, encoding: 'utf8' });
const startOf = (pid) => said('ps', '-o', 'lstart=', '-p', String(pid)).stdout.trim();
const cgroupOf = (pid) => readFileSync(`/proc/${pid}/cgroup`, 'utf8').trim();
const until = async (what, holds) => {
  for (let look = 0; look < 100; look++) {
    if (holds()) return;
    await new Promise((done) => setTimeout(done, 100));
  }
  throw Error(`${what} did not come in 10 s`);
};
const started = [];
const stop = ({ pid, start }) => startOf(pid) === start && process.kill(pid, 'SIGKILL');
after(() => started.forEach(stop));

const scripts = join(scratch, 'scripts');
mkdirSync(scripts);
for (const name of ['proof.mjs', 'perf.mjs']) copyFileSync(join(here, 'waits.mjs'), join(scripts, name));
const notNode = join(scratch, 'not-node');
symlinkSync(process.execPath, notNode);

let units = 0;
async function neighbour({ program = process.execPath, script = 'scripts/proof.mjs', aside = false } = {}) {
  const unit = `kitv5-${process.pid}-${++units}.service`;
  const made = said('systemd-run', '--user', '--collect', '--quiet', `--unit=${unit}`, `--working-directory=${scratch}`, '-p', 'Type=exec', '-p', 'RuntimeMaxSec=300', '-p', 'MemoryMax=512M', '-p', 'Delegate=yes', program, script, ...aside ? ['aside'] : []);
  assert.equal(made.status, 0, `the neighbour's unit started: ${made.stderr}`);
  const pid = Number(said('systemctl', '--user', 'show', '-p', 'MainPID', '--value', unit).stdout);
  const holder = { pid, start: startOf(pid), unit };
  started.push(holder);
  if (aside) await until('the move out of its unit', () => cgroupOf(pid).endsWith('/kitv5-aside.service'));
  return holder;
}
async function gone() {
  const holder = await neighbour();
  stop(holder);
  await until('the end of the holder', () => !startOf(holder.pid));
  return holder;
}

const grant = ({ pid, start }, index, more = {}) => ({ id: 'a1', class: 'bay-pair', pid, start, nested: false, window: false, index, at: 1, ...more });
const process1 = { pid: 9_999_999, start: 'Mon Dec 28 01:09:52 2026' };
const command = JSON.stringify(process1), build = JSON.stringify({ owner: process1, supervisor: process1, group: process1 });
let count = 0;
function bays(records, table) {
  const folder = join(scratch, `bays-${++count}`), root = join(folder, 'bays'), file = join(folder, 'table.json');
  for (const bay of ['1', '2', '3']) for (const role of ['base', 'change']) mkdirSync(join(root, bay, role, 'target/.deep-proof-builds'), { recursive: true });
  for (const [path, text] of Object.entries(records)) writeFileSync(join(root, path), text);
  if (table !== undefined) writeFileSync(file, typeof table === 'string' ? table : JSON.stringify({ grants: table, requests: [], seq: 1 }));
  return [root, file];
}
function during(changed, act) {
  const before = Object.fromEntries(Object.keys(changed).map((key) => [key, process.env[key]]));
  Object.assign(process.env, changed);
  try {
    return act();
  } finally {
    for (const [key, value] of Object.entries(before)) if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
}
function withPs(lines, act) {
  const folder = join(scratch, `ps-${++count}`);
  mkdirSync(folder);
  writeFileSync(join(folder, 'ps'), ['#!/bin/sh', ...lines, ''].join('\n'), { mode: 0o755 });
  return during({ PATH: `${folder}:${process.env.PATH}` }, act);
}
const runNamed = (name) => new Run(name, { session: 'a test', issue: 1, steps: [] }, '0', '0');
const refused = (records, table, name = 'beside') => runNamed(name).bayRecords(...bays(records, table));
const COMMAND = '2/command.json', BUILD = '2/change/target/.deep-proof-builds/77.json';

test('a neighbour that proves now', async () => {
  const live = await neighbour();
  assert.deepEqual(refused({ [COMMAND]: command }, [grant(live, 2)]), [], 'its command is no reason to refuse');
  assert.deepEqual(refused({ [BUILD]: build }, [grant(live, 2)]), [], 'its build without a command is no reason to refuse');
  assert.deepEqual(refused({ [COMMAND]: command, [BUILD]: build }, [grant(live, 2)]), [], 'its command and build are no reason to refuse');
  assert.deepEqual(refused({ [COMMAND]: command, '3/command.json': command }, [grant(live, 2)]), ['bay 3 command.json'], 'its grant answers for its own bay alone');
});

test('two neighbours that prove now, by a full path too', async () => {
  const one = await neighbour(), two = await neighbour({ script: join(scripts, 'proof.mjs') });
  assert.deepEqual(refused({ '1/command.json': command, '3/command.json': command }, [grant(one, 1), grant(two, 3)]), [], 'each answers for its bay');
});

test('a holder that has ended, its grant still in the table', async () => {
  const dead = await gone();
  assert.deepEqual(refused({ [COMMAND]: command }, [grant(dead, 2)]), ['bay 2 command.json'], 'what a dead proof left is reported');
  assert.deepEqual(refused({ [BUILD]: build }, [grant(dead, 2)]), ['bay 2 build record'], 'a build record alone, of a dead proof, is reported');
});

test('a dead proof whose command still runs', async () => {
  const dead = await gone(), orphan = await neighbour({ script: 'scripts/perf.mjs' });
  assert.deepEqual(refused({ [COMMAND]: JSON.stringify({ pid: orphan.pid, start: orphan.start }) }, [grant(dead, 2)]), ['bay 2 command.json'], 'a running command answers for no proof');
});

test('a holder that has ended and is not yet reaped', async () => {
  const shell = spawn('/bin/sh', ['-c', 'node scripts/proof.mjs & echo $!; exec sleep 60'], { cwd: scratch, env: { ...env, PATH: `${join(process.execPath, '..')}:/usr/bin:/bin` }, stdio: ['ignore', 'pipe', 'ignore'] });
  const pid = Number(await new Promise((done) => shell.stdout.once('data', (text) => done(String(text)))));
  started.push({ pid: shell.pid, start: startOf(shell.pid) });
  const holder = { pid, start: startOf(pid) };
  process.kill(pid, 'SIGKILL');
  await until('the zombie', () => said('ps', '-o', 'stat=', '-p', String(pid)).stdout.startsWith('Z'));
  assert.deepEqual(refused({ [COMMAND]: command }, [grant(holder, 2)]), ['bay 2 command.json'], 'a zombie holds nothing');
});

test('a state of zombie beside a command line that still reads', async () => {
  const live = await neighbour(), places = bays({ [COMMAND]: command }, [grant(live, 2)]);
  assert.deepEqual(withPs(['/usr/bin/ps "$@" | sed "s/^ *[^ ]*/Z/"'], () => runNamed('beside').bayRecords(...places)), ['bay 2 command.json'], 'the state alone decides');
});

test('a number taken while its holder was being read', async () => {
  const live = await neighbour(), places = bays({ [COMMAND]: command }, [grant(live, 2)]);
  const twice = ['if [ -e "$0.seen" ]; then echo "Ssl Thu Jan  1 00:00:00 2026"; else : > "$0.seen"; exec /usr/bin/ps "$@"; fi'];
  assert.deepEqual(withPs(twice, () => runNamed('beside').bayRecords(...places)), ['bay 2 command.json'], 'its start is read again at the end');
});

test('a machine or a shell in another time zone', async () => {
  const live = await neighbour(), places = bays({ [COMMAND]: command }, [grant(live, 2)]);
  for (const TZ of ['Asia/Tokyo', 'America/Los_Angeles']) assert.deepEqual(during({ TZ }, () => runNamed('beside').bayRecords(...places)), [], `the start is read as the table writes it, in ${TZ}`);
});

test('a grant that the throttle itself gave', async () => {
  const folder = join(scratch, 'throttle'), told = join(folder, 'told');
  mkdirSync(folder);
  const { DEEP_THROTTLE, ...rest } = env;
  const holder = spawn(process.execPath, ['scripts/proof.mjs', 'acquire', join(kit, 'throttle.mjs'), told], { cwd: scratch, env: { ...rest, DEEP_THROTTLE_TABLE: folder }, stdio: 'ignore' });
  started.push({ pid: holder.pid, start: startOf(holder.pid) });
  await until('the grant', () => existsSync(told) && readFileSync(told, 'utf8') !== '');
  const [root] = bays({ '1/command.json': command, '2/command.json': command });
  assert.equal(readFileSync(told, 'utf8'), '1');
  assert.deepEqual(runNamed('beside').bayRecords(root, join(folder, 'table.json')), ['bay 2 command.json'], 'bay 1 is held, bay 2 is not');
});

test('a bay folder whose name is not the number of a grant', async () => {
  const live = await neighbour(), places = bays({}, [grant(live, 2)]);
  for (const bay of ['02', '002']) {
    mkdirSync(join(places[0], bay));
    writeFileSync(join(places[0], bay, 'command.json'), command);
  }
  assert.deepEqual(runNamed('beside').bayRecords(...places), ['bay 002 command.json', 'bay 02 command.json'], 'no grant answers for a padded number');
});

test('a bay that cannot be listed', async () => {
  const live = await neighbour();
  for (const [closed, says] of [
    ['2', ['bay 2 command.json, unreadable', 'bay 2 base build records, unreadable', 'bay 2 change build records, unreadable']],
    ['2/change/target/.deep-proof-builds', ['bay 2 change build records, unreadable']],
    ['', ['the bays folder, unreadable']],
  ]) for (const table of [[grant(live, 2)], []]) {
    const places = bays({}, table), folder = join(places[0], closed);
    chmodSync(folder, 0);
    try {
      assert.deepEqual(runNamed('beside').bayRecords(...places), says, `a closed ${closed || 'root'} is reported`);
    } finally {
      chmodSync(folder, 0o755);
    }
  }
  const [root, table] = bays({}, []);
  for (const bay of ['1', '2']) rmSync(join(root, bay, 'base/target'), { recursive: true });
  assert.deepEqual(runNamed('beside').bayRecords(root, table), [], 'a bay with no target holds no record');
});

test('a number that another process has taken', async () => {
  const live = await neighbour();
  const earlier = live.start.replace(/:(\d\d) /, (_, seconds) => `:${String((Number(seconds) + 59) % 60).padStart(2, '0')} `);
  assert.notEqual(earlier, live.start);
  assert.deepEqual(refused({ [COMMAND]: command }, [grant({ ...live, start: earlier }, 2)]), ['bay 2 command.json'], 'one second apart is another process');
});

test('a live process that is no proof of another run', async () => {
  const program = await neighbour({ program: notNode }), other = await neighbour({ script: 'scripts/perf.mjs' }), outside = await neighbour({ aside: true }), own = await neighbour();
  assert.deepEqual(refused({ [COMMAND]: command }, [grant(other, 2)]), ['bay 2 command.json'], 'another script is no proof');
  assert.deepEqual(refused({ [COMMAND]: command }, [grant(program, 2)]), ['bay 2 command.json'], 'another program is no proof');
  assert.deepEqual(refused({ [COMMAND]: command }, [grant(outside, 2)]), ['bay 2 command.json'], 'a cgroup that is no active unit is no run');
  assert.deepEqual(refused({ [COMMAND]: command }, [grant(own, 2)], own.unit.replace('.service', '')), ['bay 2 command.json'], 'the unit of this run is no neighbour');
});

test('a record that does not read', async () => {
  const live = await neighbour();
  for (const text of ['', '{"pid":18', '{}', 'null', '{"pid":"18","start":"x"}', '{"pid":18,"start":" "}']) assert.deepEqual(refused({ [COMMAND]: text }, [grant(live, 2)]), ['bay 2 command.json, unreadable'], `reported in a held bay: ${text}`);
  for (const text of ['', command, JSON.stringify({ owner: process1, supervisor: process1 })]) assert.deepEqual(refused({ [BUILD]: text }, [grant(live, 2)]), ['bay 2 build record, unreadable'], `a build's is reported in a held bay: ${text}`);
  assert.deepEqual(refused({ [COMMAND]: '' }, []), ['bay 2 command.json, unreadable'], 'reported in a bay no one holds');
});

test('a table that names no holder', async () => {
  const live = await neighbour();
  for (const [says, table] of Object.entries({
    'no table': undefined, 'a torn table': '{"grants":[{"id"', 'no list of grants': '{}', 'no grant': [], 'a test grant of that number': [grant(live, 2, { class: 'test' })],
    'a grant with no number': [grant(live, undefined)], 'a grant with no process': [grant({}, 2)],
  })) assert.deepEqual(refused({ [COMMAND]: command }, table), ['bay 2 command.json'], says);
});

test('bays without records', () => {
  assert.deepEqual(refused({}, undefined), [], 'nothing to answer for');
  assert.deepEqual(runNamed('beside').bayRecords(join(scratch, 'absent'), join(scratch, 'absent')), [], 'no bays');
});

test('a proof step starts beside a live proof and not beside what a dead one left', async () => {
  const live = await neighbour(), dead = await gone();
  const read = (records, table) => {
    const run = runNamed('beside'), places = bays(records, table);
    Object.assign(run, { env: {}, out: scratch, folderAt: () => scratch, bayRecords: () => Run.prototype.bayRecords.apply(run, places), command: () => Promise.reject(Error('the proof was started')) });
    return run.read({ name: 'proof', kind: 'lane', bound: 60, run: ['node', 'scripts/proof.mjs', 'before'] }, 'head');
  };
  await assert.rejects(read({ [COMMAND]: command }, [grant(live, 2)]), { message: 'the proof was started' });
  const { state, says } = await read({ [COMMAND]: command }, [grant(dead, 2)]);
  assert.deepEqual([state, says], ['INCONCLUSIVE', 'not run: the shared bays hold records that no live proof answers for (bay 2 command.json)']);
});

test('a proof step beside a bay that cannot be listed', async () => {
  const run = runNamed('beside'), [root, table] = bays({}, []), folder = join(root, '3/base/target/.deep-proof-builds');
  Object.assign(run, { env: {}, out: scratch, folderAt: () => scratch, bayRecords: () => Run.prototype.bayRecords.call(run, root, table), command: () => Promise.reject(Error('the proof was started')) });
  chmodSync(folder, 0);
  try {
    const { state, says } = await run.read({ name: 'proof', kind: 'lane', bound: 60, run: ['node', 'scripts/proof.mjs', 'before'] }, 'head').catch(({ message }) => ({ state: 'threw', says: message }));
    assert.deepEqual([state, says], ['INCONCLUSIVE', 'not run: the shared bays hold records that no live proof answers for (bay 3 base build records, unreadable)']);
  } finally {
    chmodSync(folder, 0o755);
  }
});

test('the sweep after a step stops what its own unit left and nothing of a neighbour', async () => {
  const live = await neighbour(), unit = `kitv5-${process.pid}-sweep`, out = join(scratch, 'sweep');
  mkdirSync(out);
  const ran = said('systemd-run', '--user', '--collect', '--quiet', '--wait', `--unit=${unit}`, '-p', 'RuntimeMaxSec=60', '-p', 'MemoryMax=512M', process.execPath, join(here, 'sweeps.mjs'), kit, unit, out);
  assert.equal(ran.status, 0, `the sweeping unit ended well: ${ran.stderr}`);
  assert.deepEqual(JSON.parse(readFileSync(join(out, 'swept.json'), 'utf8')), { ownUnit: true, before: true, swept: 1, after: false }, 'its own leftover is stopped');
  assert.equal(startOf(live.pid), live.start, 'the neighbour still runs');
  assert.ok(!readFileSync(join(out, '_left-running.log'), 'utf8').includes(` ${live.pid} `), 'the neighbour is not counted');
});
