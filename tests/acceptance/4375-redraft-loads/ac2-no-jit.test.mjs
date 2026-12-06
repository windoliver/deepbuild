import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { AC2, NODES, cpuSeconds, executableRegionsOutsideText, releaseRuntime, writeGridPanel } from './helpers.mjs';

const vmmap = promisify(execFile);
const LOADED_CPU_SECONDS = 1;

test(`AC2 ${AC2}: a process updating #358's 443-node panel maps zero native JIT code pages, no executable region outside __TEXT`, { timeout: 2 * 3_600_000 }, async (t) => {
  if (process.platform !== 'darwin') {
    t.skip(`INCONCLUSIVE: the process's regions are read with macOS's vmmap; this is ${process.platform}`);
    return;
  }
  const bin = releaseRuntime();
  const out = join(mkdtempSync(join(tmpdir(), 'deep-4375-loads-jit-')), 'bench.json');
  const child = spawn(bin, ['bench', '--panel', writeGridPanel(), '--panels', '1', '--warmup', '64', '--updates', '20000', '--out', out], { stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (data) => { stderr += data; });
  let status;
  const exited = new Promise((resolve) => child.on('close', (code, signal) => { status = code ?? signal; resolve(); }));
  const snapshots = [];
  let unread;
  while (status === undefined) {
    const cpu = cpuSeconds(child.pid);
    const read = await vmmap('/usr/bin/vmmap', ['-wide', String(child.pid)], { maxBuffer: 1 << 28 }).catch((error) => ({ failed: error }));
    if (read.failed) unread = read.failed.message;
    else snapshots.push({ cpu, executable: executableRegionsOutsideText(read.stdout), sawText: /^__TEXT\s/m.test(read.stdout) });
  }
  await exited;
  assert.equal(status, 0, `BLOCKED: deep-panel-runtime bench exited ${status}: ${stderr.slice(-2000)}`);
  assert.equal(JSON.parse(readFileSync(out, 'utf8')).nodes, NODES, `BLOCKED: the benchmark's panel must render ${NODES} nodes`);
  const loaded = snapshots.filter((s) => s.sawText && s.cpu !== null && s.cpu >= LOADED_CPU_SECONDS);
  assert.ok(loaded.length > 0, `BLOCKED: no vmmap snapshot was taken after the bench had run ${LOADED_CPU_SECONDS} s of CPU time (${snapshots.length} snapshots, CPU ${JSON.stringify(snapshots.map((s) => s.cpu))}; vmmap's last refusal: ${unread ?? 'none'})`);
  const found = loaded.flatMap((s) => s.executable);
  t.diagnostic(`${loaded.length} vmmap snapshots of the panel updating; executable regions outside __TEXT: ${found.length}`);
  assert.deepEqual(found, [], `executable regions outside __TEXT, JIT code pages, are mapped:\n${[...new Set(found)].join('\n')}`);
});
