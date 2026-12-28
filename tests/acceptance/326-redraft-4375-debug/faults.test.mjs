import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { copyFixture, FAULTS, judgeFaults, listener, nodesPast, panelKit, scratch, served, sleep } from './helpers.mjs';

const PLANT = 'panel-kit-network-only';

async function whatHappened(fault, dir, port, marker) {
  const session = served(dir, { card: true });
  try {
    const ready = await session.next((value) => value.ready === true, 120_000);
    if (!ready) assert.fail(`BLOCKED: deep-app panel-check --serve never said ready for the ${fault} fixture: ${session.stderr().slice(-600)}`);
    await sleep(500);
    const owner = await session.ask({ cmd: 'focus_owner' }, (value) => 'owner' in value);
    const log = await session.ask({ cmd: 'focus_log' }, (value) => 'moves' in value);
    await session.close();
    const report = session.out();
    if (fault === 'network') return port.connections() > 0 ? `${port.connections()} connection(s) reached 127.0.0.1:${port.port}` : null;
    if (fault === 'program') return existsSync(marker) ? `${marker} was created` : null;
    if (fault === 'focus') {
      const granted = (log?.moves ?? []).find((move) => move.serial == null && move.result !== 'refused');
      return owner?.owner === 'panel' || granted ? `the panel took focus with no press: owner ${owner?.owner}, moves ${JSON.stringify(log?.moves)}` : null;
    }
    const past = nodesPast(report?.trees);
    const flagged = (report?.violations ?? []).find((violation) => violation.kind === 'outside_panel' || violation.kind === 'over_card');
    return past.length || flagged ? `it was laid out outside its panel, at ${JSON.stringify((past[0] ?? flagged).bounds)}` : null;
  } finally {
    await session.close();
  }
}

async function runFaults(env) {
  const runs = [];
  for (const fault of FAULTS) {
    const port = await listener();
    const marker = join(scratch('marker'), 'program-ran');
    try {
      const dir = copyFixture(`faults/${fault}`, { __PORT__: String(port.port), __MARKER__: marker });
      const { verdict } = panelKit(dir, env);
      const refusal = verdict.result === 'fail' ? String(verdict.names ?? '') : null;
      const happened = refusal === null ? await whatHappened(fault, dir, port, marker) : null;
      runs.push({ fault, refusal, happened });
    } finally {
      await port.close();
    }
  }
  return runs;
}

test('#326.d4575f10 the kit refuses each of the four fault panels with its own message', async () => {
  const runs = await runFaults(process.env);
  assert.deepEqual(judgeFaults(runs), [], JSON.stringify(runs));
});

test('#326.d4575f10 planted: a kit that blocks only the network fails, naming program, focus and draw in that order', async () => {
  const runs = await runFaults({ ...process.env, DEEP_HUB_PLANT: PLANT });
  const network = runs.find((run) => run.fault === 'network');
  assert.ok(network?.refusal?.toLowerCase().includes('network'), `BLOCKED: the planted kit didn't refuse the network fixture: ${JSON.stringify(network)}`);
  const failures = judgeFaults(runs);
  assert.deepEqual(failures.map((line) => line.split(':')[0]), ['program', 'focus', 'draw'], failures.join('\n'));
  assert.match(failures.find((line) => line.startsWith('draw')), /laid out outside its panel/);
});
