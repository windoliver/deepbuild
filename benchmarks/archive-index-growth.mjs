import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../scripts/benchmark.mjs';
import { append, write } from '../tests/acceptance/2365/probe/fixture.mjs';
import { budgetsText } from '../scripts/budget-tasks.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const task = JSON.parse(budgetsText(join(root, 'benchmarks/budgets.json'))).tasks.find((t) => t.id === 'archive-index-growth');
if (!task?.targets) throw Error('archive-index-growth has no frozen targets');
if (process.argv[2] === 'judge') {
  const report = JSON.parse(readFileSync(0, 'utf8')).current;
  if (!Array.isArray(report?.runs) || report.runs.length !== 6) {
    console.log(JSON.stringify({ status: 'BLOCKED', reason: 'expected one warm-up and five refresh readings' }));
  } else {
    const samples = report.runs.slice(1);
    const targets = {};
    for (const name of ['ms', 'maxGapMs', 'rise']) targets[name] = judgeLimit({ limit: task.targets[name], runs: samples.map((r) => r[name]), fingerprint: report.machine, loads: samples.map((r) => r.load), idle: samples.map((r) => r.idle) });
    targets.readBytes = { status: report.runs.every((r) => Number.isSafeInteger(r.readBytes) && r.readBytes > 0 && r.readBytes < task.targets.readBytes) ? 'PASS' : 'FAIL', runs: report.runs.map((r) => r.readBytes) };
    const status = ['FAIL', 'BLOCKED', 'INCONCLUSIVE'].find((s) => Object.values(targets).some((v) => v.status === s)) ?? 'PASS';
    console.log(JSON.stringify({ status, targets, reason: Object.entries(targets).filter(([, v]) => v.status !== 'PASS').map(([k, v]) => `${k}: ${v.reason ?? v.status}`).join('; ') }));
  }
} else {
  const directory = mkdtempSync(join(tmpdir(), 'deep-archive-index-growth-'));
  const id = '34761000-0000-4000-a000-000000000100';
  const path = (home) => join(home, '.claude/projects/-tmp-dh3476-work-long-session', `${id}.jsonl`);
  const probe = (home, now, ...mode) => {
    const load = { start: loadavg()[0] }, mark = idleMark();
    const result = spawnSync(process.execPath, ['--expose-gc', join(root, 'tests/acceptance/3476/probe/refresh.mjs'), home, String(now), ...mode], { encoding: 'utf8', timeout: 3_600_000, maxBuffer: 64 << 20, env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: home, LC_ALL: 'C' } });
    load.end = loadavg()[0];
    const idle = idleSince(mark);
    if (result.status !== 0) throw Error(`archive-index-growth child failed: ${result.stderr}`);
    const line = result.stdout.split('\n').find((l) => l.includes('"at":"result"'));
    if (!line) throw Error('archive-index-growth child reported no result');
    const reading = { ...JSON.parse(line), load, idle };
    if (reading.error) throw Error(reading.error);
    return reading;
  };
  try {
    const home = join(directory, 'seed');
    mkdirSync(join(home, '.claude/projects/-tmp-dh3476-work-long-session'), { recursive: true });
    const before = write(path(home), 100_000_000);
    probe(home, 1_800_000_000_000, 'pass');
    probe(home, 1_800_000_000_000, 'refresh');
    const Database = createRequire(import.meta.url)('better-sqlite3');
    const ledger = new Database(join(home, '.deepbuild/ledger.db'), { readonly: true });
    const session = ledger.prepare('SELECT session FROM archive_sessions').pluck().get();
    const indexBytes = ledger.prepare("SELECT sum(pgsize) FROM dbstat WHERE name LIKE 'archive_%'").pluck().get();
    ledger.close();
    const sizes = join(directory, 'sizes.json');
    probe(home, 1_800_000_000_000, 'sizes', session, sizes);
    const textBytes = JSON.parse(readFileSync(sizes, 'utf8')).reduce((sum, size) => sum + size, 0);
    append(path(home), 1_000_000);
    probe(home, 1_800_003_600_000, 'pass');
    const runs = [];
    for (let n = 0; n < 6; n++) {
      const copy = join(directory, `sample-${n}`);
      cpSync(home, copy, { recursive: true });
      const { ms, maxGapMs, rise, read, load, idle } = probe(copy, 1_800_003_600_000, 'refresh');
      runs.push({ ms, maxGapMs, rise, readBytes: read.bytes, load, idle });
      rmSync(copy, { recursive: true, force: true });
    }
    console.log(JSON.stringify({ task: task.id, machine: fingerprint(), source: { bytes: before.bytes, toolShare: before.toolShare, longest: before.longest }, firstIndex: { textBytes, indexBytes }, runs }));
  } finally { rmSync(directory, { recursive: true, force: true }); }
}
