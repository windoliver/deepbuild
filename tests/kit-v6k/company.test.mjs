import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { after, test as register } from 'node:test';
import { WRONG } from './wrong-company.mjs';

const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'kit-v6k-'))), kit = join(scratch, 'kits/v6k'), units = [];
const env = { ...process.env, XDG_RUNTIME_DIR: `/run/user/${userInfo().uid}`, TZ: 'UTC', LC_ALL: 'C' };
after(() => {
  for (const { unit } of units) spawnSync('systemctl', ['--user', 'stop', unit], { env });
  rmSync(scratch, { recursive: true, force: true });
});
cpSync(join(import.meta.dirname, 'kit'), kit, { recursive: true });
const wrong = WRONG[process.env.WRONG_KIT];
if (wrong) {
  const file = join(kit, 'run.mjs');
  for (const [right, other] of [wrong.edit, ...wrong.also ? [wrong.also] : []]) {
    const code = readFileSync(file, 'utf8');
    if (code.split(right).length !== 2) throw Error(`${right} is not once in run.mjs`);
    writeFileSync(file, code.replace(right, () => other));
  }
}
const test = (name, body) => (!wrong || wrong.test === name) && register(name, { timeout: 120_000 }, body);
const { Run, busyBetween } = await import(join(kit, 'run.mjs')), { LIMITS } = await import(join(kit, 'plan.mjs'));
LIMITS.busySeconds = 1;

const said = (program, ...args) => {
  const { status, stdout, stderr } = spawnSync(program, args, { env, encoding: 'utf8' });
  assert.equal(status, 0, `${program} ${args.join(' ')}: ${stderr}`);
  return stdout.trim();
};
let places = 0;
function place() {
  const dir = join(scratch, `place-${places++}`), runs = join(dir, 'runs'), root = join(dir, 'bays'), table = join(dir, 'table.json');
  for (const pair of [1, 2, 3]) for (const role of ['base', 'change']) {
    mkdirSync(join(root, `${pair}`, role, 'target/debug/deps'), { recursive: true });
    writeFileSync(join(root, `${pair}`, `${role}.seal.json`), '{}');
  }
  const proof = (at, ...words) => {
    const [before, lanes] = words[0].startsWith('--') ? [words.slice(0, 1), words.slice(1)] : [[], words];
    const cwd = join(runs, at), unit = `kit-v6k-${process.pid}-${units.length}.service`;
    mkdirSync(join(cwd, 'scripts'), { recursive: true });
    writeFileSync(join(cwd, 'scripts/proof.mjs'), 'setTimeout(() => {}, 300_000);\n');
    said('systemd-run', '--user', '--collect', '--quiet', `--unit=${unit}`, `--working-directory=${cwd}`, '-p', 'Type=exec', '-p', 'RuntimeMaxSec=300', '-p', 'MemoryMax=512M', process.execPath, ...before, 'scripts/proof.mjs', ...lanes);
    units.push({ unit });
    const pid = Number(said('systemctl', '--user', 'show', '-p', 'MainPID', '--value', unit));
    return { name: unit.replace('.service', ''), pid, start: said('ps', '-o', 'lstart=', '-p', `${pid}`) };
  };
  const grants = (...held) => writeFileSync(table, JSON.stringify({ grants: held.map(([{ pid, start }, index]) => ({ id: `${index}`, class: 'bay-pair', pid, start, index, at: 1 })) }));
  grants();
  const company = ({ name = 'second', GiB = 72, cpus = 3, meanwhile = () => {}, ...own } = {}) => new Run(name, { steps: [] }, '0', '0').company({ home: dir, root, table, available: () => GiB, busy: async () => { meanwhile(); return cpus; }, ...own });
  return { root, table, proof, grants, company };
}

test('a proof has no company in a guard, a fixture of a test, or its own unit', async () => {
  const { proof, company } = place(), own = proof('second/trees/trial', 'before', 'trace');
  proof('first/repo', 'guard');
  proof('first/out/_tmp/a-test', 'before', 'trace');
  assert.deepEqual(await company({ name: own.name, GiB: 1, cpus: 6 }), {}, 'no other proof is under way');
  assert.match((await company({ GiB: 1 })).missing, new RegExp(`^beside the proof of ${own.name}, 1 GiB`), 'a proof is company to every other run');
});

test('a proof is seen however it was started, and one that starts within the minute too', async () => {
  const { proof, company } = place(), first = proof('first/repo', '--no-warnings', 'guard', 'before', 'trace');
  assert.match((await company({ GiB: 1 })).missing ?? '', new RegExp(`^beside the proof of ${first.name}, 1 GiB`), 'a flag before the script, and the guard before the proof');
  assert.match((await company({ meanwhile: () => proof('third/repo', 'before') })).missing ?? '', /there is no place for a third$/, 'a third within the minute');
});

test('a second proof starts when memory, a warm pair and the CPUs are there, and is told each that is not', async () => {
  const { proof, grants, company, root } = place(), first = proof('first/trees/trial', 'before', 'trace'), beside = `beside the proof of ${first.name}`;
  grants([first, 1]);
  assert.deepEqual(await company(), { says: `${beside}: 72 GiB available, CPUs 10-15 busy 3.0 of 6, bay pair 2 sealed and built` });
  assert.deepEqual(await company({ GiB: 71.9 }), { missing: `${beside}, 71 GiB of memory are available, under 72` }, 'too little memory');
  assert.deepEqual(await company({ cpus: 3.1 }), { missing: `${beside}, CPUs 10-15 were busy 3.1 of 6 over the last minute, over 3` }, 'busy CPUs');
  rmSync(join(root, '2/base.seal.json'));
  assert.deepEqual(await company(), { missing: `${beside}, bay pair 2 has no seal or no build (base)` }, 'a pair without a seal');
  rmSync(join(root, '2/change/target'), { recursive: true });
  assert.deepEqual(await company({ GiB: 9 }), { missing: `${beside}, 9 GiB of memory are available, under 72; bay pair 2 has no seal or no build (base and change)` }, 'a cold pair');
});

test('the pair is the one the throttle gives next, after that of a proof without a bay yet', async () => {
  const { proof, grants, company, table, root } = place(), first = proof('first/repo', 'before');
  const pairOf = async () => { const { says, missing } = await company(); return says?.match(/bay pair \d/)[0] ?? missing.split(', ')[1]; };
  assert.equal(await pairOf(), 'bay pair 2', 'the first proof takes pair 1');
  grants([first, 3]);
  assert.equal(await pairOf(), 'bay pair 1', 'the first proof has pair 3');
  grants([first, 2], [{ pid: 9_999_999, start: 'Mon Dec 28 01:09:52 2026' }, 1]);
  assert.equal(await pairOf(), 'bay pair 1', 'a process that ended has pair 1');
  const alive = { pid: process.pid, start: said('ps', '-o', 'lstart=', '-p', `${process.pid}`) };
  grants([first, 1], [alive, 2], [alive, 3]);
  assert.equal(await pairOf(), 'no bay pair is free');
  writeFileSync(table, '{"grants":[');
  assert.equal(await pairOf(), "the throttle's table cannot be read", 'a table cut short');
  grants([first, 1]);
  rmSync(join(root, '1'), { recursive: true });
  proof('third/repo', 'before');
  assert.match((await company()).missing, /there is no place for a third$/, 'a third proof');
});

test('busy is what some CPUs did between two readings, waiting for a disk not counted', () => {
  const stat = (...cpus) => ['cpu 9 9 9 9 9 9 9 9 0 0', ...cpus.map(([name, busy, idle, disk]) => `cpu${name} ${busy} 0 0 ${idle} ${disk} 0 0 0 7 7`), 'intr 1'].join('\n');
  assert.equal(busyBetween(stat([1, 0, 0, 0], [10, 100, 50, 0], [15, 100, 50, 0]), stat([1, 100, 0, 0], [10, 200, 50, 0], [15, 125, 75, 50]), [10, 15]), 1.25, 'one CPU and a quarter');
});

test("the machine's own readings are GiB and CPUs", async () => {
  const { proof, company } = place();
  proof('first/repo', 'before');
  const { says, missing } = await company({ available: undefined }), GiB = Number((says ?? missing).match(/(\d+) GiB/)?.[1]);
  assert.ok(GiB > 0 && GiB < 4096, 'memory in GiB');
  LIMITS.secondProofBusy = -1;
  const cpus = Number((await company({ busy: undefined })).missing.match(/busy ([\d.]+) of 6/)?.[1]);
  LIMITS.secondProofBusy = 3;
  assert.ok(cpus >= 0 && cpus <= 6, `${cpus} CPUs`);
});

test('the minute counts as testing time, and a proof without room is not run', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-29T12:00:00Z') });
  const folder = join(scratch, 'refused'), step = { name: 'proof', kind: 'lane', bound: 600, needs: [], run: ['node', 'scripts/proof.mjs', 'before', 'trace'] };
  mkdirSync(join(folder, 'scripts'), { recursive: true });
  writeFileSync(join(folder, 'scripts/proof.mjs'), '');
  const reads = async (company, testing) => {
    const run = new Run('refused', { issue: 47, session: 'a test', steps: [step] }, '0', '0'), ran = Error('the proof ran');
    Object.assign(run, { folder, out: folder, env: {}, made: true, testing, trees: { head: 'a'.repeat(40) }, git: () => ({ text: '' }), folderAt: () => folder, bayRecords: () => [] });
    run.company = async () => { t.mock.timers.tick(60_000); return company; };
    run.command = async (argv, log, { seconds }) => { throw Object.assign(ran, { seconds }); };
    try {
      const { state, says } = await run.read(step, 'head');
      return [`${state} ${says}`, run.testing];
    } catch (error) {
      if (error !== ran) throw error;
      return [ran.message, ran.seconds];
    }
  };
  assert.deepEqual(await reads({ missing: 'beside another, no room' }, 100), ['BLOCKED not run: beside another, no room', 160], 'no room');
  assert.deepEqual(await reads({ says: 'beside another' }, 100), ['the proof ran', 3440], 'the hour less what is spent');
  assert.deepEqual(await reads({ says: 'beside another' }, 3540), ['the proof ran', 1], 'an hour that the minute used up');
});
