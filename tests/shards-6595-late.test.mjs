import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { availableParallelism, loadavg, tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const CHECKOUT = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const lanes = await import(join(CHECKOUT, 'scripts/lanes.mjs'));
const [A, B] = lanes.alone.filter((entry) => entry.endsWith('/') && !lanes.listed(lanes.timed, `${entry}x.test.mjs`)).slice(0, 2);
const EXCLUSIVE = lanes.exclusive[0];
const SLOW = lanes.slow.find((file) => file.startsWith('tests/acceptance/'));

const probe = (name, ms, sibling) => `import { appendFileSync, readFileSync } from 'node:fs';
import test from 'node:test';
const note = (event) => appendFileSync(process.env.T_SHARDS_EVENTS, JSON.stringify({ name: ${JSON.stringify(name)}, event, t: Date.now(), cwd: process.cwd(), throttle: process.env.DEEP_THROTTLE ?? null }) + '\\n');
const met = () => readFileSync(process.env.T_SHARDS_EVENTS, 'utf8').includes(${JSON.stringify(JSON.stringify({ name: sibling, event: 'start' }).slice(0, -1))});
test(${JSON.stringify(name)}, async () => {
  note('start');
  ${sibling ? `for (const end = Date.now() + ${ms}; Date.now() < end && !met();) await new Promise((done) => setTimeout(done, 50));` : ''}
  await new Promise((done) => setTimeout(done, ${sibling ? 50 : ms}));
  note('end');
});
`;

function scene(t, scripts = join(CHECKOUT, 'scripts'), extra = {}, [a, b] = [A, B]) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-shards-')));
  const home = join(dir, 'home'), tree = join(dir, 'tree'), bin = join(dir, 'bin');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const folder of [home, tree, bin]) mkdirSync(folder);
  cpSync(scripts, join(tree, 'scripts'), { recursive: true });
  const lint = lanes.checks.find(({ name }) => name === 'lint').commands.map(([, script]) => script).filter((script) => script?.startsWith('scripts/'));
  for (const script of lint) writeFileSync(join(tree, script), '// a lint stub\n');
  writeFileSync(join(tree, 'scripts/known-failures.json'), `${JSON.stringify({ failures: {}, lint: {}, timing: [] })}\n`);
  symlinkSync(join(CHECKOUT, 'node_modules'), join(tree, 'node_modules'));
  const files = { [`${a}shard-a.test.mjs`]: probe('a', 1500), [`${b}shard-b.test.mjs`]: probe('b', 1500), [`${EXCLUSIVE}shard-x.test.mjs`]: probe('x', 300) };
  if (SLOW) files[SLOW] = probe('slow', 0);
  for (const [path, text] of Object.entries({ '.gitignore': 'node_modules\n', ...files })) {
    mkdirSync(dirname(join(tree, path)), { recursive: true });
    writeFileSync(join(tree, path), text);
  }
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: tree, stdio: 'pipe' });
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-qm', 'fixture');
  writeFileSync(join(bin, 'cargo'), '#!/bin/sh\nif [ "$1" = metadata ]; then echo \'{"packages":[],"workspace_members":[],"version":1}\'; fi\nexit 0\n');
  chmodSync(join(bin, 'cargo'), 0o755);
  const env = { ...process.env, HOME: home, PATH: `${bin}${delimiter}${process.env.PATH}`, T_SHARDS_EVENTS: join(dir, 'events.jsonl'), DEEP_SHARDS: '2', DEEP_TEST_SHARD_FLOOR: '0', ...extra };
  for (const name of ['DEEP_THROTTLE', 'NODE_TEST_CONTEXT', 'CARGO_TARGET_DIR']) delete env[name];
  const affected = (args) => {
    const child = spawn(process.execPath, ['scripts/affected.mjs', ...args], { cwd: tree, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    let out = '';
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.stderr.on('data', (chunk) => { out += chunk; });
    t.after(() => { if (child.exitCode === null) try { process.kill(-child.pid, 'SIGKILL'); } catch {} });
    return Object.assign(new Promise((done) => child.on('close', (status) => done({ status, out }))), { pid: child.pid });
  };
  const events = () => (existsSync(env.T_SHARDS_EVENTS) ? readFileSync(env.T_SHARDS_EVENTS, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : []);
  const at = (name, event) => events().find((e) => e.name === name && e.event === event);
  return { tree, git, files: Object.keys(files), affected, events, at, home };
}

const ROUNDS = 8;
const LATE = { test: 300, build: 700 };
function late(t) {
  const dir = mkdtempSync(join(tmpdir(), 'deep-shards-late-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'late.mjs');
  writeFileSync(file, `const ms = ${JSON.stringify(LATE)}[process.argv[2]];
if (ms && process.argv[1]?.endsWith('/scripts/throttle.mjs') && process.cwd().endsWith('/deepbuild-shards/2')) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
`);
  return { NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --import=${file}`.trim() };
}
const turns = (s) => {
  const file = join(s.home, '.deepbuild/throttle/log');
  return existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)).filter(({ event }) => event === 'turn').map(({ at }) => at) : [];
};
async function rounds(t, hold, extra) {
  const seen = [];
  for (let k = 0; k < ROUNDS; k++) {
    const s = scene(t, undefined, extra);
    hold(s);
    const run = await s.affected([`${A}shard-a.test.mjs`, `${B}shard-b.test.mjs`]);
    const [a, b, aEnd, bEnd] = [s.at('a', 'start'), s.at('b', 'start'), s.at('a', 'end'), s.at('b', 'end')];
    const overlap = Boolean(a && b && aEnd && bEnd && a.t < bEnd.t && b.t < aEnd.t);
    seen.push({ overlap, load: loadavg()[0], starts: [a && new Date(a.t).toISOString(), b && new Date(b.t).toISOString()], bAfterA: a && b ? b.t - a.t : null, turns: turns(s), cwds: [a?.cwd, b?.cwd], shards: run.out.split('\n').filter((line) => line.startsWith('SHARD')), verdict: run.out.split('\n').find((line) => / affected: /.test(line)) });
  }
  for (const round of seen) console.log(`ROUND ${JSON.stringify(round)}`);
  return seen;
}

test('with one shard job asking 300 ms late and its lease starting 700 ms late, under the 1500 ms hold, the two alone folders run at once in every round', async (t) => {
  const seen = await rounds(t, (s) => {
    writeFileSync(join(s.tree, `${A}shard-a.test.mjs`), probe('a', 60000, 'b'));
    writeFileSync(join(s.tree, `${B}shard-b.test.mjs`), probe('b', 60000, 'a'));
  }, late(t));
  assert.ok(seen.every(({ overlap }) => overlap), `the two alone folders ran one after the other, not at once\n${JSON.stringify(seen, null, 1)}`);
});
