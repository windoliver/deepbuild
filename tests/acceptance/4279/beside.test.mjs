import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { alive, dump, expectIdleStop, expectRead, logsFolder, notedAs, sandbox, start, TEST, timerFile, tree, until, walk } from './helpers.mjs';

const TIMER = 'tests/fixture-4279-timer.test.mjs';

const reportOfPid = (path, pid) => { try { return JSON.parse(readFileSync(path, 'utf8'))?.header?.processId === pid; } catch { return false; } };

test("#4279.92b2080b a second job's node process, started with the stopped job's flags beside it, writes no report and still runs: the look signals nothing outside the job's tree", TEST, async (t) => {
  const box = sandbox(t);
  const running = start(box, tree(box, { [TIMER]: timerFile(box) }), [TIMER]);
  await until(() => notedAs(box, 'file'), 120_000);
  const file = notedAs(box, 'file');
  const beside = join(box.dir, 'beside');
  mkdirSync(beside);
  writeFileSync(join(beside, 'beside.test.mjs'), timerFile(box, 'beside'));
  const second = file && spawn(process.execPath, ['--test', 'beside.test.mjs'], { cwd: beside, env: { ...box.env, NODE_OPTIONS: file.options }, detached: true, stdio: 'ignore' });
  if (second) box.groups.push(second.pid);
  if (second) await until(() => notedAs(box, 'beside'), 60_000);
  const run = await running.done;
  const all = () => dump(box, run);
  assert.ok(file, `${TIMER} never noted its process, so this run proves nothing\n${all()}`);
  expectIdleStop(box, run);
  expectRead(box, run, file.pid, `${TIMER}'s own process`);

  const neighbour = notedAs(box, 'beside');
  assert.ok(neighbour, `the second job's node process never started, so this run proves nothing\n${all()}`);
  const written = [...walk(logsFolder(run.stdout)), ...walk(beside)].filter((path) => reportOfPid(path, neighbour.pid) || reportOfPid(path, second.pid));
  assert.deepEqual(written, [], `the second job's node process wrote a report, so the look signalled a process outside the stopped job's tree\n${all()}`);
  assert.ok(alive(neighbour.pid, neighbour.start), `the second job's node process ${neighbour.pid} no longer runs after the stop\n${all()}`);
});
