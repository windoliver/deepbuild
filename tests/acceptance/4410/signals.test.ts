import { expect, test } from 'vitest';
import { CLI, NODE, childEnv, run } from '../26/helpers.ts';
import { AC3, BOUND_MS, DOCS, EXIT_MS, TEST_MS, WatchingShow, documentFileIn, expectInitialResult, expectOneResultPerSaveOnceStopped, expectUpdatedResult, figureCaptioned, loadReading, saveInPlace, useLiveHub } from './helpers.ts';

const live = useLiveHub();

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  test(`${AC3} ${signal} to a watching deep show ends it with exit code 0 within 500 ms`, async () => {
    const { tmp, home } = live();
    const file = documentFileIn(tmp, signal.toLowerCase(), figureCaptioned('Ready for review'));
    const watch = WatchingShow.start(home, signal === 'SIGINT' ? DOCS.sigint : DOCS.sigterm, file);
    const first = await expectInitialResult(watch);
    await expectUpdatedResult(watch, first, saveInPlace(file, figureCaptioned('Waiting on review')), 'save before the signal');
    const sentAt = watch.signal(signal);
    const exited = await watch.exitWithin(EXIT_MS);
    expect(exited, `deep show --watch ended after ${signal}: ${watch.said()}`).toBeDefined();
    const ms = Math.round(exited!.at - sentAt);
    expect({ code: exited!.code, signal: exited!.signal }, `deep show --watch exits cleanly on ${signal}: ${watch.said()}`).toEqual({ code: 0, signal: null });
    expect(ms, `deep show --watch ended ${ms} ms after ${signal}, over ${BOUND_MS} ms (${loadReading()})`).toBeLessThanOrEqual(BOUND_MS);
  }, TEST_MS);
}

test(`${AC3} deep show --watch --claim exits 2 with its usage and prints no result, while the same command without --claim is accepted and keeps watching`, async () => {
  const { tmp, home } = live();
  const file = documentFileIn(tmp, 'claim', figureCaptioned('Ready for review'));
  const refused = await run(NODE, [CLI, 'show', '--doc', DOCS.claim, '--document', file, '--watch', '--claim', 'claim:01JB4410C00000000000000001', '--json'], { env: childEnv(home), timeoutMs: 30_000 });
  expect({ code: refused.code, stdout: refused.stdout }, `deep show --watch --claim exits 2 and prints nothing on stdout: stderr ${refused.stderr.slice(0, 600)}`).toEqual({ code: 2, stdout: '' });
  expect(refused.stderr, 'deep show --watch --claim prints its usage').toMatch(/Usage: deep show /);
  const watch = WatchingShow.start(home, DOCS.claim, file);
  const first = await expectInitialResult(watch);
  await expectUpdatedResult(watch, first, saveInPlace(file, figureCaptioned('Waiting on review')), 'save to deep show --watch without --claim');
  await expectOneResultPerSaveOnceStopped(watch, 2);
}, TEST_MS);
