import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Run } from '../scripts/spark-run/run.mjs';

const linux = { skip: process.platform !== 'linux' && 'a live proof is a systemd user unit', timeout: 120_000 };
const env = { ...process.env, XDG_RUNTIME_DIR: `/run/user/${userInfo().uid}`, TZ: 'UTC', LC_ALL: 'C' };
const said = (program, ...args) => {
  const { status, stdout, stderr } = spawnSync(program, args, { env, encoding: 'utf8' });
  assert.equal(status, 0, `${program} ${args.join(' ')}: ${stderr}`);
  return stdout.trim();
};
const COMMAND = '2/command.json', BUILD = '2/change/target/.deep-proof-builds/77.json';
const process1 = { pid: 9_999_999, start: 'Mon Dec 28 01:09:52 2026' };
const command = JSON.stringify(process1), build = JSON.stringify({ owner: process1, supervisor: process1, group: process1 });
const grant = ({ pid, start }, index, more = {}) => ({ id: 'a1', class: 'bay-pair', pid, start, index, at: 1, ...more });

function sandbox(t) {
  const dir = mkdtempSync(join(tmpdir(), 'deep-spark-bays-')), units = [], root = join(dir, 'bays'), table = join(dir, 'table.json');
  t.after(() => {
    for (const unit of units) spawnSync('systemctl', ['--user', 'stop', unit], { env });
    rmSync(dir, { recursive: true, force: true });
  });
  mkdirSync(join(dir, 'scripts'));
  for (const name of ['proof', 'perf']) writeFileSync(join(dir, `scripts/${name}.mjs`), 'setTimeout(() => {}, 300_000);\n');
  const neighbour = (script = 'scripts/proof.mjs') => {
    const unit = `deep-spark-bays-${process.pid}-${Date.now()}-${units.length}.service`;
    said('systemd-run', '--user', '--collect', '--quiet', `--unit=${unit}`, `--working-directory=${dir}`, '-p', 'Type=exec', '-p', 'RuntimeMaxSec=300', '-p', 'MemoryMax=512M', process.execPath, script);
    units.push(unit);
    const pid = Number(said('systemctl', '--user', 'show', '-p', 'MainPID', '--value', unit));
    return { unit, pid, start: said('ps', '-o', 'lstart=', '-p', String(pid)) };
  };
  const gone = () => {
    const holder = neighbour();
    said('systemctl', '--user', 'stop', holder.unit);
    return holder;
  };
  const refused = (records, grants, name = 'beside') => {
    rmSync(root, { recursive: true, force: true });
    for (const bay of ['1', '2', '3']) for (const role of ['base', 'change']) mkdirSync(join(root, bay, role, 'target/.deep-proof-builds'), { recursive: true });
    for (const [path, text] of Object.entries(records)) writeFileSync(join(root, path), text);
    writeFileSync(table, typeof grants === 'string' ? grants : JSON.stringify({ grants }));
    return new Run({ folder: join(dir, name), plan: {} }).bayRecords(root, table);
  };
  return { root, table, neighbour, gone, refused, dir };
}

test('a proof is not held by the bays that live proofs of other runs hold', linux, (t) => {
  const { neighbour, refused, dir } = sandbox(t), one = neighbour(), two = neighbour(join(dir, 'scripts/proof.mjs'));
  assert.deepEqual(refused({ '1/command.json': command, [COMMAND]: command, [BUILD]: build }, [grant(one, 1), grant(two, 2)]), []);
  assert.deepEqual(refused({ [COMMAND]: command, '3/command.json': command }, [grant(one, 2)]), ['bay 3 command.json'], 'a grant answers for another bay than its own');
});

test('a proof is held by what a proof that ended left in a bay', linux, (t) => {
  const { gone, refused } = sandbox(t), dead = gone();
  assert.deepEqual(refused({ [COMMAND]: command }, [grant(dead, 2)]), ['bay 2 command.json']);
  assert.deepEqual(refused({ [BUILD]: build }, [grant(dead, 2)]), ['bay 2 build record']);
});

test('a live process that is no proof of another run answers for no bay', linux, (t) => {
  const { neighbour, refused } = sandbox(t), live = neighbour(), held = { [COMMAND]: command }, left = ['bay 2 command.json'];
  const earlier = live.start.replace(/:(\d\d) /, (_, seconds) => `:${String((Number(seconds) + 59) % 60).padStart(2, '0')} `);
  assert.deepEqual(refused(held, [grant({ ...live, start: earlier }, 2)]), left, 'a process that has the number of one that ended');
  assert.deepEqual(refused(held, [grant(neighbour('scripts/perf.mjs'), 2)]), left, 'another script');
  assert.deepEqual(refused(held, [grant(live, 2)], live.unit.replace('.service', '')), left, 'the run\'s own unit');
  assert.deepEqual(refused(held, [grant(live, 2, { class: 'test' })]), left, 'a grant of another kind');
  assert.deepEqual(refused(held, '{"grants":[{"id"'), left, 'a table cut short');
});

test('a proof is held by what cannot be read in a bay, a live proof\'s too', linux, (t) => {
  const { neighbour, refused, root, table, dir } = sandbox(t), live = neighbour();
  for (const text of ['', '{"pid":18', 'null', '{"pid":"18","start":"x"}']) assert.deepEqual(refused({ [COMMAND]: text }, [grant(live, 2)]), ['bay 2 command.json, unreadable'], text);
  assert.deepEqual(refused({ [BUILD]: command }, [grant(live, 2)]), ['bay 2 build record, unreadable']);
  const closed = join(root, '2/change/target/.deep-proof-builds');
  refused({}, [grant(live, 2)]);
  chmodSync(closed, 0);
  try {
    assert.deepEqual(new Run({ folder: join(dir, 'beside'), plan: {} }).bayRecords(root, table), ['bay 2 change build records, unreadable']);
  } finally {
    chmodSync(closed, 0o755);
  }
});

test('a proof is not held by bays without records, or by no bays', linux, (t) => {
  const { refused, dir, table } = sandbox(t);
  assert.deepEqual(refused({}, []), []);
  assert.deepEqual(new Run({ folder: join(dir, 'beside'), plan: {} }).bayRecords(join(dir, 'absent'), table), []);
});
