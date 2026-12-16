import { join } from 'node:path';
import { describe, it } from 'vitest';
import {
  ID, STEPS, TIMEOUT, appProbes, backendFailures, byStep, exportLab, failsNaming, makeLab, none, openLab, playerPath, probeFailures, probeOf,
  readBundle, referenceMac, servedFailures, useShow, useTemp, withBrowser, type JsonObject, type Probe,
} from './helpers.ts';

const bin = useShow();
const temp = useTemp();
const PLANTED = 'web_probe_test_variant';

async function check600(out: string, receipt: JsonObject, app: readonly Probe[], what: string): Promise<string[]> {
  const bundle = readBundle(out, receipt);
  if (bundle.failures.length) return bundle.failures.map((x) => `${what}: ${x}`);
  await referenceMac();
  return withBrowser(out, async (browser, server) => {
    const f: string[] = [];
    const a = await openLab(browser, server, `${what}, played with probe() at every step`);
    if (typeof a === 'string') return [a];
    const withCalls = await a.play(true, `${what}, played with probe() at every step`);
    if (withCalls.why) return [withCalls.why];
    const read = byStep(withCalls.readings, `${what}, with probe() at every step`);
    f.push(...read.failures);
    for (let k = 0; k < STEPS; k++) {
      const p = read.steps.get(k);
      if (!p) { f.push(`${what}: probe() gave no reading at step ${k}`); continue; }
      if (k === 0) f.push(...backendFailures(p, `${what}, step 0`));
      f.push(...probeFailures(`${what}, step ${k}`, p, app[k]!, 'the app\'s', 'equal'));
    }
    const b = await openLab(browser, server, `${what}, played without probe() calls`);
    if (typeof b === 'string') return [...f, b];
    const without = await b.play(false, `${what}, played without probe() calls`);
    if (without.why) return [...f, without.why];
    const end = probeOf(without.final, `${what}, the run without calls at its end`);
    if (typeof end === 'string') return [...f, end];
    if (end.step !== STEPS - 1) f.push(`${what}: the run without calls ends at step ${end.step}, not ${STEPS - 1}`);
    const last = read.steps.get(STEPS - 1);
    if (last) f.push(...probeFailures(`${what}: with probe() at every step, at step ${STEPS - 1}`, last, end, 'the run without the calls\'', 'equal'));
    f.push(...probeFailures(`${what}: the run without calls, at its end`, end, app[STEPS - 1]!, 'the app\'s', 'equal'));
    f.push(...servedFailures(server.log, bundle).map((x) => `${what}: ${x}`));
    return f;
  });
}

describe(`${ID.probe} the 600-step check reads the shipped player through probe()`, () => {
  it(`${ID.probe} the lab's 600-step check reads every step hash and evaluated value through probe() from a bundle whose every file matches the receipt's hashes, probe() at each of the 600 steps leaves every full-state hash equal to a run without the calls, and the planted export that adds probe() only to a test variant fails the bundle-hash comparison, naming the player file`, async () => {
    const lab = makeLab(temp());
    const shippedOut = join(lab.dir, 'shipped');
    const shipped = exportLab(bin(), lab, shippedOut, 'the lab exported to the web');
    const player = playerPath(shipped, 'the lab exported to the web');
    const app = appProbes(bin(), lab);
    none(await check600(shippedOut, shipped, app, 'the shipped bundle'), 'the 600-step check of the shipped bundle');
    const plantedOut = join(lab.dir, 'planted');
    const planted = exportLab(bin(), lab, plantedOut, `the planted export ${PLANTED}`, PLANTED);
    failsNaming(await check600(plantedOut, planted, app, `the planted export ${PLANTED}`), player, `the planted export ${PLANTED}`);
  }, TIMEOUT); // deadline: builds deep-show, exports twice, and plays 1,200 steps in Chrome within the hour
});
