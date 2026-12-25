import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { before, test } from 'node:test';
import { aloneFile, inside, parallelFile, scene, timedNodeFile, timedParallelFile, until } from './acceptance/3297/helpers.mjs';

const FILES = { [parallelFile('p')]: 'p', [timedParallelFile(0)]: 't', [aloneFile(0, 'a')]: 'a' };
const LISTED = 64 * 1024;

let box, ran;
const looks = [];

function tree(root) {
  const ps = spawnSync('ps', ['-A', '-ww', '-o', 'pid=,ppid=,args='], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const rows = ps.stdout.split('\n').map((line) => line.match(/^\s*(\d+)\s+(\d+)\s(.*)$/)).filter(Boolean).map(([, pid, ppid, args]) => ({ pid: Number(pid), ppid: Number(ppid), args }));
  const mine = new Set([root]);
  for (let grew = true; grew;) {
    grew = false;
    for (const row of rows) if (!mine.has(row.pid) && mine.has(row.ppid)) { mine.add(row.pid); grew = true; }
  }
  return rows.filter((row) => mine.has(row.pid));
}

before(async () => {
  box = scene({ files: FILES });
  box.flag('p', 'slow', '4000');
  box.flag('t', 'slow', '4000');
  const code = "const m = await import(process.cwd() + '/scripts/lanes.mjs'); process.exitCode = m.runLanes(m.checks.filter(({ name }) => name === 'unit'), { cwd: process.cwd(), timedWait: 5 });";
  const child = spawn(process.execPath, [join(box.tree, 'scripts/throttle.mjs'), 'watch', '--', process.execPath, '--input-type=module', '-e', code], { cwd: box.tree, env: box.env, detached: true, stdio: 'ignore' });
  const seen = new Set();
  box.children.push({ stop: () => { for (const pid of seen) try { process.kill(pid, 'SIGKILL'); } catch {} } });
  const exited = new Promise((done) => child.on('exit', (status) => done(status)));
  // deadline: a look at the run's processes every half second, while it runs.
  const look = setInterval(() => {
    const rows = tree(child.pid);
    for (const row of rows) seen.add(row.pid);
    const widest = rows.reduce((wide, row) => (row.args.length > wide.length ? row.args : wide), '');
    looks.push({ at: Date.now(), bytes: rows.reduce((sum, row) => sum + row.args.length + 1, 0), widest: `${widest.length} bytes: ${widest.slice(0, 160)}` });
  }, 500);
  ran = await until(() => child.exitCode !== null || child.signalCode !== null, 900);
  clearInterval(look);
  if (!ran) box.children.at(-1).stop();
  await (ran ? exited : null);
}, { timeout: 20 * 60_000 });

test('while the parallel block\'s tests run, the unit lane run as the main watch runs it adds under 64 KiB to the machine\'s process listing', () => {
  assert.ok(ran, 'the lane run did not end within 15 minutes');
  const [block] = box.spans('p');
  assert.ok(block?.to, `${box.fileOf('p')} did not run to its end`);
  const during = looks.filter(({ at }) => at >= block.from && at <= block.to);
  assert.ok(during.length, 'no look fell while the parallel block\'s test ran');
  const most = during.reduce((top, look) => (look.bytes > top.bytes ? look : top));
  assert.ok(most.bytes <= LISTED, `the run's processes put ${most.bytes} bytes into \`ps -ax\`; its widest, ${most.widest}…`);
});

test('its excludes still hold: the alone file runs once, in the alone block, never in the parallel one', () => {
  assert.equal(box.spans('a', () => true).length, 1, `${box.fileOf('a')} ran ${box.spans('a', () => true).length} times`);
});

test('a timed file of the parallel block runs under a timed grant, the block\'s other file not beside it', () => {
  const [timed] = box.spans('t');
  assert.ok(timed?.to, `${box.fileOf('t')} did not run to its end`);
  assert.deepEqual(inside(box.spans('p'), timed).map(({ name }) => name), [], `${box.fileOf('p')} ran beside ${box.fileOf('t')}`);
  const grants = box.timed();
  assert.ok(grants.some(({ from, to }) => from <= timed.from && (to ?? Infinity) >= timed.to), `${box.fileOf('t')} ran under no timed grant; the log's: ${JSON.stringify(grants)}`);
});

test('a lane other than unit runs its commands as written: an env-prefixed vitest naming a timed file runs that file', async () => {
  const live = scene({ files: { [timedParallelFile(0)]: 't' } });
  const command = ['env', 'DEEP_LIVE_PROBE=1', process.execPath, 'node_modules/vitest/vitest.mjs', 'run', live.fileOf('t')];
  const code = `const m = await import(process.cwd() + '/scripts/lanes.mjs'); process.exitCode = m.runLanes([{ name: 'live', fix: 'none', commands: [${JSON.stringify(command)}] }], { cwd: process.cwd() });`;
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd: live.tree, env: live.env, encoding: 'utf8', timeout: 10 * 60_000 });
  assert.equal(live.spans('t', () => true).length, 1, `${live.fileOf('t')} ran ${live.spans('t', () => true).length} times; the lane said: ${run.stdout.slice(-600)}`);
  assert.equal(run.status, 0, run.stdout.slice(-600));
});

test('given a timed wait, as the main watch gives one, a timed file another session\'s grant blocks waits that long for its grant and each timed file after it, of either runner, asks with no wait', async () => {
  const held = scene({ files: { [timedNodeFile(0)]: 'n', [timedParallelFile(0)]: 't', [timedParallelFile(1)]: 'u' } });
  const holder = spawn(process.execPath, [join(held.tree, 'scripts/throttle.mjs'), 'watch', '--', process.execPath, '-e', 'setTimeout(() => {}, 600000)'], { cwd: held.dir, env: held.env, detached: true, stdio: 'ignore' });
  held.children.push({ stop: () => { try { process.kill(-holder.pid, 'SIGKILL'); } catch {} } });
  assert.ok(await until(() => held.log().some(({ event, class: cls }) => event === 'granted' && cls === 'watch'), 60), 'the other session got no watch grant');
  const command = [process.execPath, 'node_modules/vitest/vitest.mjs', 'run', held.fileOf('t'), held.fileOf('u')];
  const code = `const m = await import(process.cwd() + '/scripts/lanes.mjs'); process.exitCode = m.runLanes([{ name: 'unit', fix: 'none', commands: [${JSON.stringify([process.execPath, '--test', held.fileOf('n')])}, ${JSON.stringify(command)}] }], { cwd: process.cwd(), timedWait: 0.05 });`;
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd: held.tree, env: held.env, encoding: 'utf8', timeout: 5 * 60_000 });
  const waits = held.log().filter(({ event, class: cls }) => event === 'timeout' && cls === 'timed').map(({ wait }) => wait);
  assert.deepEqual(waits, [0.05, 0, 0], `the timed requests that got no grant waited ${JSON.stringify(waits)} min; the lane said: ${String(run.stdout).slice(-600)}`);
  assert.deepEqual(['n', 't', 'u'].map((name) => held.spans(name, () => true).length), [0, 0, 0], 'a timed file ran with no timed grant');
  assert.match(run.stdout, /INCONCLUSIVE unit/, run.stdout.slice(-600));
});
