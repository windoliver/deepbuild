import { describe, expect, it } from 'vitest';
import {
  ID, LOGIC, SAMPLE_STEPS, STEPS, TIMEOUT, WORLD, against, checkpointFailures, coverageFailures, exportLab, inChrome, nextCheckpoint, none, referenceMac,
  useShow, useTemp,
} from './helpers.ts';

const showBin = useShow();
const temp = useTemp();
const SEEK_SECONDS = [2.25, 5.25, 8.75] as const;

describe(`${ID.play} the lab exported to the web, driven in headless Chrome with WebGPU by its recorded input track of 600 steps`, () => {
  it(`${ID.play} playing the track gives the app's physics and logic full-state hashes at each checkpoint, and its step hashes and evaluated data at 20 sampled times`, async () => {
    const lab = exportLab(showBin(), temp(), 'the play run');
    referenceMac();
    await inChrome(lab.bundle, async (browser, server) => {
      const page = await browser.player(server, 'the play run');
      const rec = await page.playSampling('the play run');
      const last = rec[rec.length - 1]!;
      expect(last.backend, `the player draws on WebGPU: probe().backend is ${JSON.stringify(last.backend)}`).toMatch(/webgpu/i);
      expect(last.step, `the play run ends at the end of the 600-step track, at step ${last.step}`).toBeGreaterThanOrEqual(STEPS - 1);
      const f: string[] = [...against(`the play run's end (step ${last.step})`, last, lab.app), ...coverageFailures('the play run\'s end', last, STEPS - 1)];
      for (const s of SAMPLE_STEPS) {
        const at = rec.find((p) => p.step >= s && p.step <= STEPS);
        if (!at || at.step >= s + 30) { f.push(`the play run gave no probe between steps ${s} and ${s + 29}`); continue; }
        f.push(...against(`the play run sampled at step ${at.step}`, at, lab.app));
      }
      none(f, 'the player against the app on the reference Mac');
    });
  }, TIMEOUT);

  it(`${ID.play} seeking in the player equals playing there by the same full-state hashes`, async () => {
    const lab = exportLab(showBin(), temp(), 'the seeks');
    referenceMac();
    await inChrome(lab.bundle, async (browser, server) => {
      const played = await browser.player(server, 'the straight play');
      await played.playToEnd();
      const straight = await played.probe('the straight play at its end');
      expect(straight.step, `the straight play ends at the end of the track, at step ${straight.step}`).toBeGreaterThanOrEqual(STEPS - 1);
      const f: string[] = [...against('the straight play\'s end', straight, lab.app), ...coverageFailures('the straight play\'s end', straight, STEPS - 1)];
      for (const t of SEEK_SECONDS) {
        const page = await browser.player(server, `a fresh page seeking to ${t} s`);
        const [sought] = await page.seekEach([t], `the seek to ${t} s`);
        f.push(...against(`after seeking to ${t} s (step ${sought!.step})`, sought!, lab.app));
        f.push(...checkpointFailures(`after seeking to ${t} s, against the straight play`, sought!, straight, sought!.step));
        const c = nextCheckpoint(sought!.step);
        const on = await page.playPast(c, `playing on from ${t} s past checkpoint ${c}`);
        f.push(...against(`playing on from ${t} s (step ${on.step})`, on, lab.app));
        f.push(...checkpointFailures(`playing on from ${t} s, against the straight play`, on, straight, on.step));
        if (!on.checkpoints['physics']?.[WORLD]?.[String(c)] || !on.checkpoints['logic']?.[LOGIC]?.[String(c)]) f.push(`seeking to ${t} s and playing past step ${c} leaves no full-state hash at checkpoint ${c} for both modules`);
      }
      const back = await browser.player(server, 'a fresh page seeking forward, then back');
      const [ahead, behind] = await back.seekEach([8.75, 1.25], 'the seek forward, then back');
      f.push(...against(`after seeking to 8.75 s (step ${ahead!.step})`, ahead!, lab.app));
      f.push(...against(`after seeking back to 1.25 s (step ${behind!.step})`, behind!, lab.app));
      f.push(...checkpointFailures('after seeking back to 1.25 s, against the straight play', behind!, straight, behind!.step));
      none(f, 'seeking in the player against playing there');
    });
  }, TIMEOUT);
});
