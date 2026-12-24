import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, drawn, finalCall, frameOf, linearOf, none, pixelsWhere, useDir, useGpu, type JsonObject, type Planted, type Size } from './helpers.ts';
import { BALL, LOW, MARGIN, RADIUS, SIZE, ballOn, catching, enough, key, meanOver, passesWithin, uniformEnvironment } from './scene.ts';

const gpu = useGpu();
const dir = useDir();
const isBall = (x: number, y: number): boolean => passesWithin(x + 0.5, y + 0.5, RADIUS - MARGIN, LOW);

function failuresOnTheBall(planted?: Planted): string[] {
  const out = dir(); const environment = uniformEnvironment(out);
  const calls = [catching('shadow'), null].map((material: JsonObject | null) => {
    const doc = ballOn(material ? 'ball-on-a-catcher' : 'ball-alone', { material, ball: [0.7, 0.3, 0.1], lights: { key: key(1) }, environment: environment.sha, elevation: LOW });
    return finalCall(out, doc, { size: SIZE, assets: environment.assets }, { samples: 256 });
  });
  const [stood, alone] = drawn(gpu(), out, calls, planted).map((reply, k) => { const what = ['the final on the catcher', 'the final without it'][k]!; return linearOf(out, frameOf(reply, what), SIZE, what); });
  const pixels = pixelsWhere(SIZE, isBall); const underside = pixels.filter(([x, y]) => !isBall(x, y + 12));
  enough(pixels.length, 4000, 'pixels of the ball'); enough(underside.length, 400, 'pixels of its underside');
  const off = pixels.filter(([x, y]) => stood!(x, y).some((v, c) => !Object.is(v, alone!(x, y)[c])));
  const light = (picture: typeof stood, where: Size[]): number => meanOver(where, (x, y) => picture!(x, y)[0]);
  return off.length ? [`${BALL}: ${off.length} of its ${pixels.length} pixels differ, its underside reads ${light(stood, underside)} for ${light(alone, underside)}, ${light(stood, underside) < 0.98 * light(alone, underside) ? 'darker' : 'no darker'}`] : [];
}

describe(`${AC[4]} a catcher takes no part in the light of what stands on it`, () => {
  it(`${AC[4]} under a light and a uniform environment the ball's pixels are the same bytes with the catcher and without it`, () => {
    none(failuresOnTheBall(), 'the ball on a catcher');
  }, TIMEOUT);

  it(`${AC[4]} planted final_catcher_blocks_paths darkens the ball's underside and fails, naming the ball`, () => {
    expect(failuresOnTheBall('final_catcher_blocks_paths').join('\n'), 'the blocked paths are seen').toMatch(new RegExp(`${BALL}: .*, darker$`));
  }, TIMEOUT);
});
