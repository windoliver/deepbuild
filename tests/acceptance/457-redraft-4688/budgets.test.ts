import { describe, it, type TestContext } from 'vitest';
import { budget, cameraPaths, cheapChecks, idView, occludedShare, pixelCheck, sceneAudit, shading, useBuild } from './helpers.ts';

const ID = '#457.5b7ca30a';
const show = useBuild();

describe(`${ID} the loop's budgets, on the reference Mac in the local preflight`, () => {
  it(`${ID} the cheap loop checks of a 1,000-item scene run in under 100 ms off the UI thread`, async (ctx: TestContext) => {
    await budget(ctx, 'scene.scale and camera.framing on a 1,000-item scene', 100, 'ms', () => cheapChecks(show()));
  }, 600_000); // deadline: a warm-up and five deep-show runs of seven verdicts each on a 1,000-item scene

  it(`${ID} the scene audit takes within 500 ms per 1,000 parts`, async (ctx: TestContext) => {
    await budget(ctx, 'the scene audit, per 1,000 parts', 500, 'ms', () => sceneAudit(show()));
  }, 600_000); // deadline: a warm-up and five deep-show runs of five scene audits each on 1,000 parts

  it(`${ID} a pixel check adds under 0.2 ms of GPU and a few kilobytes of readback per checked time`, async (ctx: TestContext) => {
    await budget(ctx, 'render.exposure\'s GPU time per checked time', 0.2, 'ms', () => pixelCheck(show()));
  }, 600_000); // deadline: a warm-up and five deep-show runs of seven verdicts each drawing four frames on the GPU

  it(`${ID} the occluded share of 10 kept items at 64 samples each takes under 5 ms`, async (ctx: TestContext) => {
    await budget(ctx, 'camera.framing\'s occluded share of 10 kept items at 64 samples', 5, 'ms', () => occludedShare(show()));
  }, 600_000); // deadline: a warm-up and five deep-show runs of seven verdicts each on a 1,000-item scene

  it(`${ID} geometry.shading counts 100,000 triangles in under 50 ms`, async (ctx: TestContext) => {
    await budget(ctx, 'geometry.shading on 100,000 triangles', 50, 'ms', () => shading(show()));
  }, 600_000); // deadline: a warm-up and five deep-show runs of seven verdicts each on a 100,000-triangle mesh

  it(`${ID} the ID view adds under 2 ms to a render-back`, async (ctx: TestContext) => {
    await budget(ctx, 'the ID view per render-back', 2, 'ms', () => idView(show()));
  }, 600_000); // deadline: a warm-up and five deep-show runs of seven render.review verdicts each drawing on the GPU

  it(`${ID} the camera path measures of a 60 s film take under 50 ms`, async (ctx: TestContext) => {
    await budget(ctx, 'camera.framing\'s camera path measures over a 60 s film', 50, 'ms', () => cameraPaths(show()));
  }, 900_000); // deadline: a warm-up and five deep-show runs of two verdicts each sampling a 60 s shot 1,801 times
});
