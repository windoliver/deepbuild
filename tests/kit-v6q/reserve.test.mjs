import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test as register } from 'node:test';
import { WRONG } from './wrong-reserve.mjs';

const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'kit-v6q-'))), kit = join(scratch, 'kits/v6q');
cpSync(join(import.meta.dirname, 'kit'), kit, { recursive: true });
const wrong = WRONG[process.env.WRONG_KIT];
if (wrong) {
  const [name, right, other] = wrong.edit, file = join(kit, name), code = readFileSync(file, 'utf8');
  if (code.split(right).length !== 2) throw Error(`${right} is not once in ${name}`);
  writeFileSync(file, code.replace(right, () => other));
}
const test = (name, body) => (!wrong || wrong.test === name) && register(name, { timeout: 120_000 }, body);
const { Run } = await import(join(kit, 'run.mjs'));

const CI = ['npm', 'ci', '--no-audit', '--no-fund'], CONTRACTS = ['npm', 'run', 'generate', '-w', '@deepbuild/contracts'], FETCH = ['cargo', 'fetch', '--locked'];
const tsc = (project) => ['node', 'node_modules/typescript/bin/tsc', '--noEmit', '-p', project];
const SHORT = [CI, CONTRACTS, tsc('tsconfig.json'), FETCH], REAL = ['cargo', 'build', '--frozen', '--bin', 'deep-physics'];

let runs = 0;
async function askedFor(run, kind = 'build') {
  const name = `asks${++runs}`, folder = join(scratch, 'runs', name), one = new Run(name, { session: 'a test', issue: 1, pr: null, landing: false, steps: [] }, '0', '0');
  Object.assign(one, { folder, repo: join(folder, 'repo'), out: join(folder, 'out'), treesFolder: join(folder, 'trees'), env: {}, trees: {} });
  for (const path of ['node_modules/typescript/bin/tsc', 'tsconfig.json', 'tests/tsconfig.json']) {
    const file = join(one.folderAt('head'), path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, '');
  }
  mkdirSync(one.out, { recursive: true });
  const asked = Error('the step was about to run'), step = { name: 'a-step', kind, bound: 60, run };
  one.command = async (argv) => {
    throw Object.assign(asked, { argv });
  };
  await assert.rejects(one.read(step, 'head'), asked, 'the step comes to its command');
  return asked.argv;
}
const reserved = (argv) => argv[argv.slice(0, argv.indexOf('--')).indexOf('--reserve') + 1 || argv.length];

const live = new Set();
after(() => Promise.all([...live].map((one) => one.ends())));
const GIB = 2 ** 30, pass = (ms) => new Promise((done) => setTimeout(done, ms));
function machine(gib) {
  const folder = mkdtempSync(join(scratch, 'table-')), readings = join(folder, 'readings.json'), file = join(folder, 'table.json');
  const { DEEP_THROTTLE, ...rest } = process.env, env = { ...rest, DEEP_THROTTLE_TABLE: folder, DEEP_THROTTLE_READINGS: readings };
  const has = (free) => {
    writeFileSync(`${readings}.new`, JSON.stringify({ memory: free * GIB, load: 1, cores: 20 }));
    renameSync(`${readings}.new`, readings);
  };
  has(gib);
  const inTable = (list, pid) => existsSync(file) && JSON.parse(readFileSync(file, 'utf8'))[list].some((one) => one.pid === pid && one.class !== 'turn');
  const until = async (seen, says) => {
    for (const end = Date.now() + 20_000; !seen(); await pass(50)) assert.ok(Date.now() < end, says);
  };
  const asks = (argv) => {
    assert.ok(argv.includes('--'), 'the step asks the throttle for a grant');
    const child = spawn(argv[0], [...argv.slice(1, argv.indexOf('--') + 1), 'sleep', '300'], { env, stdio: 'ignore' }), exit = once(child, 'exit'), one = {
      child,
      starts: (says) => until(() => inTable('grants', child.pid), says),
      waits: async (says) => {
        await until(() => inTable('requests', child.pid) || inTable('grants', child.pid), 'it asks');
        await pass(1500);
        assert.ok(!inTable('grants', child.pid), says);
      },
      ends: async () => {
        child.kill('SIGTERM');
        await exit;
        live.delete(one);
      },
    };
    live.add(one);
    return one;
  };
  const holds = async (argv, says = 'it starts') => {
    const one = asks(argv);
    await one.starts(says);
    return one;
  };
  return { asks, holds, has, env };
}

test('a short step starts beside four young builds, where a real build waits', async () => {
  const { asks, holds } = machine(104), real = await askedFor(REAL);
  for (let count = 0; count < 4; count++) await holds(real);
  for (const run of SHORT) await (await holds(await askedFor(run), `${run.slice(0, 3).join(' ')} starts in the 8 GiB that four young builds leave`)).ends();
  await asks(real).waits('a real build waits for a whole run of memory');
});

test('a short step needs and counts what it reserves, no more and no less', async () => {
  const { asks, holds, has } = machine(30), real = await askedFor(REAL);
  await holds(real);
  const short = asks(await askedFor(CI));
  await short.waits('7 GiB are not there');
  has(31);
  await short.starts('7 GiB are there');
  has(54);
  const next = asks(real);
  await next.waits('a run, the 7 GiB of a young short step and a run more are 55');
  has(55);
  await next.starts('55 GiB are enough');
});

test('an older copy on the same table counts a short step as a whole run, and keeps what it reserves', async () => {
  const { asks, holds, has } = machine(71), real = await askedFor(REAL), older = [process.execPath, join(import.meta.dirname, '../../scripts/throttle.mjs'), 'build', '--wait', '5', '--turns', '0', '--'];
  const first = await holds(older);
  await holds(await askedFor(CI), 'a short step starts beside a build of an older copy');
  const next = asks(older);
  await next.waits('an older copy counts 24 GiB for each of the two');
  has(72);
  await next.starts('72 GiB are enough for it');
  await next.ends();
  has(54);
  const last = asks(real);
  await last.waits('the build of the older copy still counts as a whole run');
  has(55);
  await last.starts('and the short step as what it reserves');
  await first.ends();
});

test('the four measured commands are short, word for word, and no other step is', async () => {
  for (const run of SHORT) assert.equal(reserved(await askedFor(run)), '7', `${run.join(' ')} reserves 7 GiB`);
  const others = [REAL, ['npm', 'ci'], [...CI, '--force'], ['npm', 'run', 'generate', '-w', '@deepbuild/other'], ['npm', 'run', 'build', '--workspaces', '--if-present'], tsc('tests/tsconfig.json'), ['node', 'node_modules/typescript/bin/tsc', '--noEmit', '-p tsconfig.json'], ['cargo', 'fetch'], ['cargo', 'test', '--frozen', '--no-run']];
  for (const run of others) assert.equal(reserved(await askedFor(run)), undefined, `${run.join(' ')} reserves a whole run`);
  assert.equal(reserved(await askedFor(tsc('tsconfig.json'), 'test')), undefined, 'a test step reserves a whole run');
});

test('a short step still holds a build grant, of six, and none while a timed request waits', async () => {
  const { asks, holds } = machine(1000), real = await askedFor(REAL), short = await askedFor(CI), held = [];
  for (let count = 0; count < 6; count++) held.push(await holds(real));
  const seventh = asks(short);
  await seventh.waits('six are held');
  await held.pop().ends();
  await seventh.starts('one of six is free');
  for (const one of [seventh, ...held.splice(1)]) await one.ends();
  const timed = asks([process.execPath, join(kit, 'throttle.mjs'), 'timed', '--wait', '5', '--']);
  await timed.waits('a build is held');
  const beside = asks(short);
  await beside.waits('nothing starts while a timed request waits');
  await timed.ends();
  await beside.starts('the timed request is gone');
});

test("a reservation is a build's alone, above nothing and up to a whole run", async () => {
  const { env } = machine(100), says = (...options) => {
    const { status, stdout } = spawnSync(process.execPath, [join(kit, 'throttle.mjs'), ...options, '--', 'true'], { env, encoding: 'utf8' });
    return [status, /^BLOCKED throttle: usage: /m.test(stdout)];
  };
  for (const size of ['7', '0.5', '24']) assert.deepEqual(says('build', '--reserve', size), [0, false], `a build may reserve ${size} GiB`);
  for (const size of ['0', '-1', '25', 'all', '']) assert.deepEqual(says('build', '--reserve', size), [2, true], `a build may not reserve ${JSON.stringify(size)}`);
  for (const other of ['test', 'timed', 'bay-pair', 'watch']) assert.deepEqual(says(other, '--reserve', '7'), [2, true], `${other} takes no reservation`);
});
