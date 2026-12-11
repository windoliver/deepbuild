import { describe, it } from 'vitest';
import { AC, TIMEOUT, imageModel, install, listedTools, message, modelPackage, none, openFixture, openWorld, toolOf, type World } from './helpers.ts';

const NEAR = 'near';
const FAR = 'far';
const ADDRESS = '192.0.2.10';

async function judgePlainHttp(): Promise<string[]> {
  const out: string[] = [];
  let w: World;
  try { w = await openWorld(); } catch (e) { return [message(e)]; }
  const fixture = await openFixture();
  const near = await install(w, modelPackage(w, 'test/images-near', [imageModel(NEAR, fixture.endpoint)]));
  if (!near.open) out.push(`the refusal is no wall: test/images-near, registering ${NEAR} at plain http on loopback (${fixture.endpoint}), isn't installed and loaded: ${near.reason}`);
  const far = await install(w, modelPackage(w, 'test/images-far', [imageModel(FAR, `http://${ADDRESS}:8000/v1`)]));
  if (far.open) out.push(`test/images-far, registering ${FAR} at http://${ADDRESS}:8000/v1, was installed and loaded`);
  else {
    if (!far.reason.includes(ADDRESS)) out.push(`the refusal of http://${ADDRESS}:8000/v1 doesn't name the address ${ADDRESS}: ${far.reason.slice(0, 900)}`);
    if (/\b(timeout|unreachable)\b/.test(far.reason)) out.push(`the refusal of http://${ADDRESS}:8000/v1 reads as a failed qualification call, not a refusal before any call: ${far.reason.slice(0, 900)}`);
  }
  for (const kind of ['drawing', 'texture']) {
    const tools = await listedTools(w, kind);
    if (tools.includes(toolOf(FAR))) out.push(`deep_job lists ${toolOf(FAR)} for ${kind}`);
    if (!tools.includes(toolOf(NEAR))) out.push(`deep_job lists ${kind} without the loopback model's ${toolOf(NEAR)}: ${tools.join(', ') || 'no tool'}`);
  }
  return out;
}

describe(`${AC[8]} registering http:// on an address that isn't loopback is refused, naming the address`, () => {
  it(`${AC[8]} a model registered at http://${ADDRESS}:8000/v1 is refused at install naming ${ADDRESS}, before any call, and never listed, while plain http on 127.0.0.1 installs`, async () => {
    none(await judgePlainHttp(), 'plain http off loopback');
  }, TIMEOUT);
});
