import assert from 'node:assert/strict';
import test from 'node:test';
import { fingerprint, judgeLimit, references } from '../../../scripts/benchmark.mjs';
import { blocked, headApp, idleReadings, megabytes, mergeBaseApp, residentHolder } from './apps.mjs';

const CRITERION = '#4382.c70930bc';
const REFERENCE_MODELS = ['Mac15,12', 'Mac17,10'];
const PLANTED_EXCESS_BYTES = 64 * 2 ** 20;

let baseRuns;
const highest = (runs) => Math.max(...runs);
const spreadMargin = (runs, limit) => Math.max(0.05, (highest(runs) - Math.min(...runs)) / limit);
const lowerIdle = (a, b) => a.map((cores, k) => (Number.isFinite(cores) && Number.isFinite(b[k]) ? Math.min(cores, b[k]) : null));
const shownMegabytes = (runs) => runs.map(megabytes).join(', ');

function mergeBaseRuns() {
  if (baseRuns) return baseRuns;
  const { readings } = idleReadings([{ name: 'base', ...mergeBaseApp() }]);
  baseRuns = readings.base;
  return baseRuns;
}

for (const reference of references.filter(({ model }) => REFERENCE_MODELS.includes(model))) {
  test(`${CRITERION} on ${reference.name} the head's release deep-app idles at no more RSS than the merge base's release deep-app read on the same Mac in the same run`, (t) => {
    const box = fingerprint();
    if (box.model !== reference.model) blocked(`this Mac is ${box.model ?? 'not a Mac'} (${box.chip}), not ${reference.name}; the idle RSS clause is read on each reference Mac`);
    const base = mergeBaseApp();
    const head = headApp();
    const { fingerprint: machine, readings } = idleReadings([{ name: 'base', ...base }, { name: 'head', ...head }]);
    baseRuns = readings.base;
    const limit = highest(readings.base.rssBytes);
    const verdict = judgeLimit({ limit, runs: readings.head.rssBytes, fingerprint: machine, idle: lowerIdle(readings.base.idle, readings.head.idle) });
    const shown = `head ${shownMegabytes(readings.head.rssBytes)} MiB against the merge base ${base.commit.slice(0, 9)}'s ${shownMegabytes(readings.base.rssBytes)} MiB (limit ${megabytes(limit)} MiB) on ${machine.model}, idle cores base ${JSON.stringify(readings.base.idle)} head ${JSON.stringify(readings.head.idle)}`;
    t.diagnostic(`${verdict.status}: ${shown}`);
    if (verdict.status === 'PASS') return;
    assert.fail(`${verdict.status === 'FAIL' ? 'FAIL' : verdict.status === 'BLOCKED' ? 'BLOCKED' : 'INCONCLUSIVE'}: ${shown}${verdict.reason ? `: ${verdict.reason}` : ''}${verdict.status === 'INCONCLUSIVE' ? '; this is not a pass' : ''}`);
  });
}

test(`${CRITERION} planted: a program holding 64 MB more than the merge base's release deep-app reads over the limit and never passes`, (t) => {
  const base = mergeBaseRuns();
  const limit = highest(base.rssBytes);
  const held = limit + PLANTED_EXCESS_BYTES;
  const { fingerprint: machine, readings } = idleReadings([{ name: 'planted', argv: [residentHolder(), String(held)], cwd: process.cwd() }]);
  const planted = readings.planted.rssBytes;
  const verdict = judgeLimit({ limit, runs: planted, fingerprint: machine, idle: readings.planted.idle });
  t.diagnostic(`${verdict.status}: planted ${shownMegabytes(planted)} MiB against the merge base's ${shownMegabytes(base.rssBytes)} MiB (limit ${megabytes(limit)} MiB) on ${machine.model}${verdict.reason ? `: ${verdict.reason}` : ''}`);
  assert.ok(planted.every((rss) => rss > limit * (1 + spreadMargin(planted, limit))), `the planted program holding ${megabytes(held)} MiB read ${shownMegabytes(planted)} MiB, not over ${megabytes(limit)} MiB by the margin: the reading misses its memory`);
  assert.notEqual(verdict.status, 'PASS', 'a program 64 MB over the merge base passed');
});
