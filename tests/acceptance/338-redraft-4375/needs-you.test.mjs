import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const REPLICA = join(ROOT, 'target', 'debug', 'deep-replica');
const PANELS = join(ROOT, 'crates', 'deep-app', 'panels');
const PLANTED = ['338-cap20', '338-drop-folded', '338-list-superseded', '338-hide-newest'];

function viewKit(panel) {
  if (!existsSync(REPLICA)) throw Error(`BLOCKED: no ${REPLICA}; build it with scripts/lease cargo build --locked -p deep-replica (README: How to run)`);
  const run = spawnSync(REPLICA, ['--view-kit', 'needs-you@1', join(PANELS, panel)], { cwd: ROOT, encoding: 'utf8', timeout: 120_000 });
  const line = run.stdout.trim().split('\n').at(-1) ?? '';
  let verdict = null;
  try { verdict = JSON.parse(line); } catch { verdict = null; }
  return { status: run.status, verdict, stderr: run.stderr };
}

test('#338.ed0f5115 the fixture panel that replaces Needs you passes needs-you@1 on the fixture record, its rows the inbox projection\'s row for row', () => {
  const { status, verdict, stderr } = viewKit('338-needs-you');
  assert.deepEqual([status, verdict?.result], [0, 'pass'], `deep-replica --view-kit needs-you@1 on 338-needs-you: ${JSON.stringify(verdict)} ${stderr.slice(-600)}`);
});

for (const panel of PLANTED) {
  test(`#338.ed0f5115 planted: ${panel} fails needs-you@1, naming an ask it got wrong`, () => {
    const { status, verdict, stderr } = viewKit(panel);
    assert.deepEqual([status, verdict?.result], [1, 'fail'], `deep-replica --view-kit needs-you@1 on ${panel}: ${JSON.stringify(verdict)} ${stderr.slice(-600)}`);
    assert.match(String(verdict.names ?? ''), /^ask:[0-9A-Za-z]+$/, `${panel}'s verdict names the ask it got wrong`);
  });
}
