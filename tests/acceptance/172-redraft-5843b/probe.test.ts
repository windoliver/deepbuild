import { describe, expect, it } from 'vitest';
import {
  ID, STEPS, TIMEOUT, against, bundleFailures, checkpointFailures, coverageFailures, exportLab, inChrome, none, plantedBundle, referenceMac, servedFailures,
  useShow, useTemp,
} from './helpers.ts';

const showBin = useShow();
const temp = useTemp();
const PLANTED = 'web_probe_test_variant';

describe(`${ID.probe} every check of the player reads through probe() from the exact bundle its receipt names`, () => {
  it(`${ID.probe} the lab's 600-step check reads every step hash and evaluated value through probe() from a bundle whose every file matches the receipt's hashes, and probe() at each of the 600 steps leaves every full-state hash equal to a run without the calls`, async () => {
    const lab = exportLab(showBin(), temp(), 'the 600-step check');
    none(bundleFailures(lab.bundle), 'the bundle against its receipt\'s hashes');
    referenceMac();
    await inChrome(lab.bundle, async (browser, server) => {
      const stepped = await browser.player(server, 'the run that calls probe() at each step');
      const seconds = Array.from({ length: STEPS }, (_, i) => (i + 0.5) / 60);
      const probes = await stepped.seekEach(seconds, 'the run that calls probe() at each step');
      const f: string[] = [];
      const seen = new Set<number>();
      probes.forEach((p, i) => { seen.add(p.step); f.push(...against(`probe() after seeking to ${seconds[i]} s (step ${p.step})`, p, lab.app)); });
      if (seen.size < STEPS) f.push(`probe() read ${seen.size} distinct steps over the ${STEPS} seeks, not ${STEPS}`);
      const withCalls = probes[probes.length - 1]!;
      expect(withCalls.backend, `the player draws on WebGPU: probe().backend is ${JSON.stringify(withCalls.backend)}`).toMatch(/webgpu/i);
      const quiet = await browser.player(server, 'the run without calls');
      await quiet.playToEnd();
      const without = await quiet.probe('the run without calls, read once at its end');
      const upTo = Math.min(withCalls.step, without.step);
      f.push(...coverageFailures('the run with a probe() at each step', withCalls, STEPS - 1));
      f.push(...coverageFailures('the run without calls', without, STEPS - 1));
      f.push(...checkpointFailures('the run with a probe() at each step, against the run without calls', withCalls, without, upTo));
      f.push(...against(`the run without calls, at its end (step ${without.step})`, without, lab.app));
      f.push(...servedFailures(server, lab.bundle));
      for (const page of [stepped, quiet]) for (const u of page.outside(server.origin)) f.push(`the page asked for ${u}, outside the bundle's own origin`);
      none(f, 'the 600-step check through probe()');
    });
  }, TIMEOUT);

  it(`${ID.probe} a planted export that adds probe() only to a test variant of the player fails the bundle-hash comparison, naming the player file`, () => {
    const dir = temp();
    const bin = showBin();
    const shipped = exportLab(bin, dir, 'the shipped export', false);
    none(bundleFailures(shipped.bundle), 'the shipped bundle against its receipt\'s hashes');
    const planted = plantedBundle(bin, dir, shipped.evidence, PLANTED, 'the planted export');
    const failures = bundleFailures(planted, shipped.bundle);
    expect(failures.length, `the bundle ${PLANTED} wrote fails the bundle-hash comparison`).toBeGreaterThan(0);
    const named = failures.filter((m) => shipped.bundle.player.some((p) => m.includes(p)));
    expect(named, `a failure names the shipped bundle's player file (${shipped.bundle.player.join(', ')}); the failures: ${failures.join(' | ')}`).not.toEqual([]);
  }, TIMEOUT);
});
