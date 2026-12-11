import { describe, it } from 'vitest';
import {
  AC, TIMEOUT, brief, drawing, failsNaming, imageModel, install, job, keptPictures, message, modelPackage, none, openFixture, openWorld, outputOf, statusOf, type World,
} from './helpers.ts';

const NAME = 'dimmed';

async function judgeDown(plant?: string): Promise<string[]> {
  const out: string[] = [];
  let w: World;
  try { w = await openWorld(plant ? { plant } : {}); } catch (e) { return [message(e)]; }
  const fixture = await openFixture();
  const installed = await install(w, modelPackage(w, 'test/images-down', [imageModel(NAME, fixture.endpoint)]));
  if (!installed.open) return [`test/images-down, registering ${NAME} at ${fixture.endpoint}, isn't installed and loaded: ${installed.reason}`];
  await fixture.close();
  const before = keptPictures(w);
  const r = await job(w.mcp, drawing(NAME, 'a harbour at night, the endpoint down'));
  const cause = (r.value.cause ?? {}) as { [key: string]: unknown };
  if (statusOf(r) !== 'BLOCKED' || cause.model !== NAME) out.push(`the drawing on ${NAME}, whose endpoint is down, isn't BLOCKED with a cause naming the model: ${brief(r)}`);
  if (outputOf(r, 'frame.0') || outputOf(r, 'record')) out.push(`the drawing on ${NAME}, whose endpoint is down, answered outputs: ${brief(r)}`);
  const added = [...keptPictures(w)].filter((sha) => !before.has(sha));
  if (added.length) out.push(`a picture was kept while the endpoint was down: the evidence store gained ${added.join(', ')}`);
  return out;
}

describe(`${AC[3]} with the endpoint down the job ends BLOCKED naming the model and no asset exists, and a planted placeholder fails`, () => {
  it(`${AC[3]} with its endpoint down the drawing ends BLOCKED, its cause naming the model, and no picture is kept`, async () => {
    none(await judgeDown(), 'the drawing with the endpoint down');
  }, TIMEOUT);

  it(`${AC[3]} the planted images-placeholder-on-down, which keeps a placeholder picture and ends done, fails it`, async () => {
    failsNaming(await judgeDown('images-placeholder-on-down'), /isn't BLOCKED with a cause naming the model|answered outputs|a picture was kept/, 'images-placeholder-on-down');
  }, TIMEOUT);
});
