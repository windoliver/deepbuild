import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { cpus, loadavg, tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fingerprint, idleMark, idleSince, references, summarize } from '../scripts/benchmark.mjs';
import { holds } from '../scripts/throttle.mjs';

const require = createRequire(resolve('packages/briefs/package.json'));
const { briefOf } = require('@deepbuild/briefs');
const manifest = 'benchmarks/tasks/0234-brief-pruning.json';
const { margin, targets: limits } = JSON.parse(readFileSync(new URL('../' + manifest, import.meta.url), 'utf8'));
const sizes = [24, 48, 96, 192];
const words = 'Plan a trip for families';
const sources = new Map([['words', words]]);
const lines = [{ id: 'audience', field: 'for', text: 'Families', cites: [{ at: 'words', quote: 'families' }] }];

function chain(size, broken) {
  const tasks = Array.from({ length: size }, (_, i) => ({
    title: `Task ${i}`, serves: ['audience'], blocked_by: i || broken ? [`Task ${i - 1}`] : [],
  }));
  const draft = { makes: 'plan', lines, tasks };
  return () => {
    const start = performance.now();
    const result = briefOf(draft, sources, [], words);
    const ms = performance.now() - start;
    assert.equal(result.tasks.length, broken ? 0 : size);
    assert.equal(result.left_out.length, broken ? size : 0);
    return { ms, peakBytes: process.resourceUsage().maxRSS * 1024 };
  };
}

function paired(base, size, workload) {
  const samples = { base: [], change: [] };
  const sides = [['base', base], ['change', process.cwd()]];
  for (let i = 0; i < 20; i++) {
    for (const [side, cwd] of sides) {
      const args = ['--conditions=development', import.meta.filename, 'sample', String(size), workload];
      samples[side].push(JSON.parse(execFileSync(process.execPath, args, { cwd, timeout: 60_000 })));
    }
    sides.reverse();
  }
  return samples;
}

function compare(base, scheduled) {
  const start = idleMark();
  const loads = [loadavg()[0]];
  const targets = {};
  const misses = [];
  const noisy = [];
  const first = !existsSync(resolve(base, manifest));
  for (const workload of ['broken', 'valid']) {
    for (const size of sizes) {
      const key = `${workload}${size}`;
      const samples = paired(base, size, workload);
      const before = summarize(samples.base);
      const change = summarize(samples.change);
      targets[key] = { base: before, change };
      loads.push(loadavg()[0]);
      const slower = (a, b) => first && key === 'broken96' ? a >= b * limits.broken96 : a > b * (1 + margin);
      if (slower(change.p50Ms, before.p50Ms) || change.peakBytes > before.peakBytes * (1 + margin)) misses.push(key);
      const byOrder = [0, 1].map((parity) => {
        const median = (side) => summarize(side.filter((_, i) => i % 2 === parity)).p50Ms;
        return slower(median(samples.change), median(samples.base));
      });
      if (byOrder[0] !== byOrder[1]) noisy.push(key);
    }
  }
  const idle = idleSince(start);
  const machine = fingerprint();
  const reference = references.some(({ model, chip, memoryBytes }) => model === machine.model && chip === machine.chip && memoryBytes === machine.memoryBytes);
  const quiet = idle >= 1000 && loads.every((load) => load < cpus().length) && !noisy.length;
  const eligible = (scheduled || (!first && holds('timed'))) && quiet && reference && machine.macosBuild && machine.power === 'ac' && machine.lowPowerMode === false && machine.thermalState === 'nominal';
  const status = !eligible ? 'INCONCLUSIVE' : misses.length ? 'FAIL' : 'PASS';
  return { status, targets, loads, idle, machine, reason: JSON.stringify({ scheduled, quiet, noisy, misses, targets }) };
}

function judge() {
  const { current } = JSON.parse(readFileSync(0, 'utf8'));
  if (current?.work?.chains !== sizes.length * 2) return { status: 'INCONCLUSIVE', reason: 'Missing chain measurements.' };
  if (holds('timed', { window: true })) {
    const base = resolve('../../base/copy');
    if (!existsSync(resolve(base, 'packages/briefs/package.json'))) return { status: 'INCONCLUSIVE', reason: 'Missing window base.' };
    return compare(base, true);
  }
  const base = mkdtempSync(resolve(tmpdir(), 'brief-pruning-'));
  try {
    const commit = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { encoding: 'utf8' }).trim();
    const input = execFileSync('git', ['archive', commit, 'packages/briefs', 'benchmarks/tasks'], { maxBuffer: 16 * 1024 * 1024 });
    execFileSync('tar', ['-xf', '-', '-C', base], { input });
    return compare(base, false);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

const [mode, size, workload] = process.argv.slice(2);
if (mode === 'sample') {
  const run = chain(Number(size), workload === 'broken');
  run();
  console.log(JSON.stringify(run()));
} else if (mode === 'judge') {
  console.log(JSON.stringify(judge()));
} else {
  const runs = sizes.flatMap((n) => [chain(n, true)(), chain(n, false)()]);
  console.log(JSON.stringify({ work: { chains: runs.length }, runs }));
}
