import { join } from 'node:path';
import { describe, it } from 'vitest';
import {
  ID, SAMPLES, STEPS, TIMEOUT, appProbes, backendFailures, byStep, exportLab, labFailures, makeLab, none, openLab, probeFailures, readBundle,
  referenceMac, useShow, useTemp, withBrowser,
} from './helpers.ts';

const bin = useShow();
const temp = useTemp();
const SEEK_ORDER = SAMPLES.map((_, i) => SAMPLES[(i * 7) % SAMPLES.length]!);

describe(`${ID.lab} the lab played in the web player equals the app`, () => {
  it(`${ID.lab} a lab with a world, a logic item that keeps score and a readout, exported to the web and driven in headless Chrome with WebGPU by its recorded 600-step track, gives the app's physics and logic full-state hashes at each checkpoint and its step hashes and evaluated data at 20 sampled times; seeking in the player equals playing there`, async () => {
    const lab = makeLab(temp());
    const out = join(lab.dir, 'bundle');
    const receipt = exportLab(bin(), lab, out, 'the lab exported to the web');
    const bundle = readBundle(out, receipt);
    none(bundle.failures, 'the bundle against its receipt');
    const app = appProbes(bin(), lab);
    none(labFailures(app), 'the app plays the lab the criterion describes');
    await referenceMac();
    const failures = await withBrowser(out, async (browser, server) => {
      const page = await openLab(browser, server, 'the lab in headless Chrome');
      if (typeof page === 'string') return [page];
      const run = await page.play(true, 'the lab played');
      if (run.why) return [run.why];
      const played = byStep(run.readings, 'the lab played');
      const f = [...played.failures];
      const first = played.steps.get(SAMPLES[0]!);
      if (first) f.push(...backendFailures(first, `played, step ${SAMPLES[0]}`));
      for (const k of [...SAMPLES, STEPS - 1]) {
        const p = played.steps.get(k);
        if (!p) f.push(`played: probe() gave no reading at step ${k}`);
        else f.push(...probeFailures(`played, step ${k} (${(k / 60).toFixed(3)} s)`, p, app[k]!, 'the app\'s', 'equal'));
      }
      for (const k of SEEK_ORDER) {
        const s = await page.seek(k, 'the lab');
        if (typeof s === 'string') { f.push(s); continue; }
        if (s.step !== k) f.push(`seeked to step ${k}: probe() is at step ${s.step}`);
        f.push(...probeFailures(`seeked to step ${k}`, s, played.steps.get(k) ?? app[k]!, played.steps.has(k) ? 'the played run\'s' : 'the app\'s', 'subset'));
        f.push(...probeFailures(`seeked to step ${k}, against the app`, s, app[k]!, 'the app\'s', 'subset'));
      }
      return f;
    });
    none(failures, 'the web player against the app on the reference Mac');
  }, TIMEOUT); // deadline: builds deep-show, exports, and plays 600 steps in Chrome within the hour
});
