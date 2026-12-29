import assert from 'node:assert/strict';
import test from 'node:test';
import { BUILT, INDEPENDENT, differences, finished, fixtureBuild, mostAtOnce, overlap } from './workspace.mjs';

const LIMIT = { timeout: 600_000 };

test('#6508.cdcb9798 two of alpha, beta and gamma, which depend on nothing, build at the same time', LIMIT, (t) => {
  const { spans, shown } = fixtureBuild(t);
  assert.deepEqual(finished(spans), BUILT, `packages whose build began and ended\n${shown}`);
  const together = INDEPENDENT.flatMap((one, at) => INDEPENDENT.slice(at + 1).filter((two) => overlap(spans[one], spans[two])).map((two) => `${one} and ${two}`));
  assert.ok(together.length > 0, `none of ${INDEPENDENT.join(', ')} was under way while another was\n${shown}`);
});

test('#6508.cdcb9798 delta, which depends on alpha, begins only after the build of alpha ended', LIMIT, (t) => {
  const { spans, shown } = fixtureBuild(t);
  assert.ok(spans.delta?.begin >= spans.alpha?.end, `delta began at ${spans.delta?.begin}, before alpha, which it depends on, ended at ${spans.alpha?.end}\n${shown}`);
});

test('#6508.8c126f50 held to two CPUs, every package builds and no more than two builds are under way at any moment', LIMIT, (t) => {
  const { spans, shown } = fixtureBuild(t, { twoCpus: true });
  assert.deepEqual(finished(spans), BUILT, `packages whose build began and ended\n${shown}`);
  assert.ok(mostAtOnce(spans) <= 2, `${mostAtOnce(spans)} builds were under way at once on two CPUs\n${shown}`);
});

test("#6508.2008b63c every package's dist, notes with no build script included, is byte for byte what npm run build --workspaces --if-present gives on the same tree", LIMIT, (t) => {
  const serial = fixtureBuild(t, { serial: true });
  assert.equal(serial.run.status, 0, `the serial build\n${serial.shown}`);
  const built = fixtureBuild(t);
  assert.deepEqual(differences(serial.dists, built.dists), [], `files under the packages' dist folders that differ from the serial build's\n${built.shown}`);
});

test('#6508.27b11f37 when the build of alpha fails, the build exits non-zero naming packages/alpha, and delta, which depends on it, never begins', LIMIT, (t) => {
  const { run, spans, deltaDist, shown } = fixtureBuild(t, { failing: true });
  const ended = { exitedNonZero: run.status !== 0, namesAlpha: String(run.stderr).includes('packages/alpha'), deltaBegan: 'delta' in spans, deltaHasDist: deltaDist };
  assert.deepEqual(ended, { exitedNonZero: true, namesAlpha: true, deltaBegan: false, deltaHasDist: false }, `how the build with a failing alpha ended\n${shown}`);
});
