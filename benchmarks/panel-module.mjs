// The panel module's load path, for the perf lane's budgets (issue #1425): node benchmarks/panel-module.mjs. Each of the
// 12 panels in crates/deep-app/panels runs in `target/debug/deep-app panel-bench`, which loads it in the app's process
// through the panel runtime (#4375) and updates it 20 times. Prints each panel's slowest update as one JSON line; a
// panel the app refuses fails the run.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../', import.meta.url));
const APP = join(REPO, 'target', 'debug', 'deep-app');
const PANELS = join(REPO, 'crates', 'deep-app', 'panels');

execFileSync('cargo', ['build', '--locked', '-q', '-p', 'deep-app', '--bin', 'deep-app', '--features', 'deep-app/panel-check,deep-app/spike'], { cwd: REPO, stdio: 'inherit' });
const out = mkdtempSync(join(tmpdir(), 'deep-panel-module-'));
const slowestMs = {};
try {
  for (const panel of readdirSync(PANELS).filter((name) => existsSync(join(PANELS, name, 'main.js'))).sort()) {
    const report = join(out, `${panel}.json`);
    const run = spawnSync(APP, ['panel-bench', '--origin', 'agent_built', '--panel', join(PANELS, panel), '--runs', '1', '--updates', '20', '--out', report], { encoding: 'utf8' });
    if (run.status !== 0) throw Error(`deep-app panel-bench refused ${panel}: ${run.stderr}`);
    slowestMs[panel] = Math.max(...JSON.parse(readFileSync(report, 'utf8')).runs[0].scriptNs) / 1e6;
  }
} finally {
  rmSync(out, { recursive: true, force: true });
}
console.log(JSON.stringify({ slowestMs }));
