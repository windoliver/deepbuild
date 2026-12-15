import assert from 'node:assert/strict';
import test from 'node:test';
import { fingerprint, references } from '../../../scripts/benchmark.mjs';
import { ID, TWIN_MIB, blocked, compiledTwin, inconclusive, judgedAgainstBase, readIdleRss, releaseApps } from './helpers.mjs';

function onlyOn(model) {
  const mac = references.find((reference) => reference.model === model);
  const machine = fingerprint();
  if (machine.model !== model) blocked(`this reading belongs to ${mac.name}, and this machine is ${machine.model ?? 'unknown'} (${machine.chip ?? 'unknown chip'})`);
}

function idleRssNoHigherThanTheBase(t, model) {
  onlyOn(model);
  const apps = releaseApps();
  if (apps.commits.same) t.diagnostic(`HEAD is the merge base ${apps.commits.base}: this run reads the base's deep-app against itself`);
  else t.diagnostic(`head ${apps.commits.head} against the merge base ${apps.commits.base}`);
  const reading = readIdleRss([
    { name: 'base', argv: [apps.base] },
    { name: 'head', argv: [apps.head] },
  ]);
  const { verdict, shown } = judgedAgainstBase(reading, 'head');
  t.diagnostic(`${verdict.status}: ${shown}${verdict.reason ? `: ${verdict.reason}` : ''}`);
  if (verdict.status === 'INCONCLUSIVE') inconclusive(`${shown}: ${verdict.reason}`);
  if (verdict.status === 'BLOCKED') blocked(verdict.reason);
  assert.equal(verdict.status, 'PASS', `the head's deep-app holds more at idle than the merge base's: ${shown}: ${verdict.reason}`);
}

test(`${ID} on Mac15,12 (M3, 16 GB) the release deep-app's idle RSS is no higher than the merge base's deep-app's`, (t) => {
  idleRssNoHigherThanTheBase(t, 'Mac15,12');
});

test(`${ID} on Mac17,10 (M5 Max, 64 GB) the release deep-app's idle RSS is no higher than the merge base's deep-app's`, (t) => {
  idleRssNoHigherThanTheBase(t, 'Mac17,10');
});

test(`${ID} planted: a program holding ${TWIN_MIB} MiB of random bytes reads over the merge base's deep-app in every run and never passes`, (t) => {
  const apps = releaseApps();
  const reading = readIdleRss([
    { name: 'base', argv: [apps.base] },
    { name: 'twin', argv: [compiledTwin(), String(TWIN_MIB)] },
  ]);
  const { verdict, limit, shown } = judgedAgainstBase(reading, 'twin');
  t.diagnostic(`${verdict.status}: ${shown}${verdict.reason ? `: ${verdict.reason}` : ''}`);
  assert.ok(limit < TWIN_MIB * 2 ** 20 * 0.8, `the merge base's deep-app reads ${limit} bytes, not clearly under the planted ${TWIN_MIB} MiB, so the twin proves nothing: ${shown}`);
  assert.ok(reading.programs.twin.runs.every((bytes) => bytes > limit * (1 + verdict.margin)), `a run of the planted program read within the margin of the limit: ${shown}`);
  assert.notEqual(verdict.status, 'PASS', `the planted program passed: ${shown}`);
});
