import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { basename, join } from 'node:path';
import test from 'node:test';
import { buildRuntime, cpuSecondsOf, executableRegionsOf, writeGridPanel } from './runtime.mjs';

const RENDERING_CPU_SECONDS = 0.5;

test('AC2 #4375.520d20a5: a running 443-node panel maps zero native JIT code pages, no executable region outside __TEXT', { timeout: 1_800_000 }, (t) => {
  if (process.platform !== 'darwin') {
    t.skip(`INCONCLUSIVE: vmmap reads a Mac's regions, and this is ${process.platform}`);
    return;
  }
  const executable = buildRuntime();
  const panel = writeGridPanel();
  const child = spawn(executable, ['bench', '--panel', panel, '--panels', '1', '--warmup', '64', '--updates', '1000000', '--out', join(panel, 'held.json')], { stdio: 'ignore' });
  try {
    // deadline: a runtime that never gets to rendering fails here after two minutes instead of hanging the lane
    const until = performance.now() + 120_000;
    for (;;) {
      const used = cpuSecondsOf(child.pid);
      assert.notEqual(used, null, 'the bench is still running the panel when its regions are read');
      if (used >= RENDERING_CPU_SECONDS) break;
      assert.ok(performance.now() < until, `the bench used only ${used} s of CPU in two minutes`);
    }
    const regions = executableRegionsOf(child.pid);
    assert.ok(regions.some(({ type, detail }) => type === '__TEXT' && basename(detail) === basename(executable)), `vmmap read the bench's own __TEXT: ${JSON.stringify(regions.slice(0, 5))}`);
    assert.deepEqual(regions.filter(({ type }) => !type.includes('__TEXT')), [], 'no executable region exists outside the binary\'s and the system libraries\' __TEXT');
  } finally {
    child.kill('SIGKILL');
  }
});
