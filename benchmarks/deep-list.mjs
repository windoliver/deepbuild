// `deep` over 700 rows, for the perf lane's budgets (issue #1463): node benchmarks/deep-list.mjs. It seeds a record in
// a temp HOME with 140 sessions in 7 repos, each with five open asks, starts the hub on it, and times five `deep` runs
// after a warm-up, printing the median as one JSON line. Each run must list the 700 asks with their one count. The
// issue's 100 ms stays in tests/acceptance/1463/budget.test.ts. It stops only the hub it started, by PID.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { askSources } from '../packages/asks/dist/index.js';
import { CLI, envWithout, median, ready, startHub, stop } from './cli-hub.mjs';
import { tempFolder } from './folders.mjs';
import { DAY, END, recordIn, ulidAt } from './month-record.mjs';

const choice = askSources().find((row) => row.kind === 'choice').fixture.ask;

const dir = tempFolder('deep-list-bench-');
const env = { ...envWithout(), HOME: dir, LC_ALL: 'C' };
const record = await recordIn(dir);
// Setup finished here, so `deep` lists and sets nothing up.
writeFileSync(join(dir, '.deepbuild', 'setup-finished.json'), JSON.stringify({ version: JSON.parse(readFileSync(new URL('../packages/cli/package.json', import.meta.url), 'utf8')).version }));
for (let n = 0; n < 140; n++) {
  const session = `bench-${String(n).padStart(3, '0')}`;
  const project = `repo${n % 7}`;
  const who = { writer: 'hook', actor: 'you', scope: 'you', session, project, agent: 'claude-code' };
  const at = END - 3_600_000 + n * 1000;
  await record.append(who, { v: 3, id: ulidAt(at), kind: 'session.start', ts: at, data: { agent: 'claude-code', worktree: `/work/${project}`, branch: 'main', thread: session, loads: [] } });
  // Each ask its own key, so none supersedes another.
  for (let k = 0; k < 5; k++) {
    const ts = END - 600_000 + n * 10 + k;
    await record.append({ ...who, writer: 'core' }, { v: 6, id: ulidAt(ts), kind: 'ask.created', ts, data: { ...structuredClone(choice), question: `Keep store ${n}-${k} on SQLite or plain files?`, deadline: END + DAY, key: createHash('sha256').update(`deep-list ${n}-${k}`).digest('hex') } });
  }
}
await record.close();

const hub = startHub(env);
try {
  await ready(hub);
  const runs = [];
  for (let i = 0; i <= 5; i++) {
    const t0 = performance.now();
    const out = execFileSync(process.execPath, [CLI], { env, encoding: 'utf8' });
    const ms = performance.now() - t0;
    if (!out.trimEnd().endsWith('700 asks need you')) throw Error(`deep didn't end on "700 asks need you":\n${out.slice(-2000)}`);
    // The first run warms the hub, which builds the rows, and the file cache; it isn't counted.
    if (i > 0) runs.push(ms);
  }
  console.log(JSON.stringify({ deepMs: median(runs), rows: 840 }));
} finally {
  await stop(hub);
  rmSync(dir, { recursive: true, force: true });
}
