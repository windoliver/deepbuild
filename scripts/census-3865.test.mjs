import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const named = ['wiki-build', 'claude-code-map', 'hub-core-effect', 'extension-source-call', 'extension-store-query', 'extension-schedule-fire', 'reading-batch-refresh', 'canvas-math', 'canvas-ground', 'canvas-game-state'];
const tasks = Object.fromEntries(readdirSync('benchmarks/tasks').map((name) => JSON.parse(readFileSync(`benchmarks/tasks/${name}`, 'utf8'))).map((task) => [task.id, task]));
const tail = (text) => text.split('\n').filter(Boolean).slice(-12).join('\n').slice(-3000);

for (const id of named) {
  test(`budget task ${id} runs and prints a measurement`, () => {
    if (id === 'hub-core-effect') assert.equal(spawnSync('npm', ['ci', '--prefix', 'spikes/hub-core', '--no-audit', '--no-fund'], { stdio: 'inherit' }).status, 0, 'the spike install as scripts/benchmark.mjs warm() runs it failed');
    const [command, ...args] = tasks[id].command;
    const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 3 * 3600_000 });
    const last = result.stdout.trim().split('\n').at(-1) ?? '';
    console.log(`CENSUS ${id} exit=${result.status} signal=${result.signal} last=${last.slice(0, 600)}`);
    assert.equal(result.status, 0, `${id} exited ${result.status}\nstdout:\n${tail(result.stdout)}\nstderr:\n${tail(result.stderr)}`);
    assert.doesNotThrow(() => JSON.parse(last), `${id} printed no JSON last line: ${last.slice(0, 300)}`);
  });
}
