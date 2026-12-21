import { describe, expect, it } from 'vitest';
import { celFilmDoc } from './fixtures.ts';
import {
  AC, TIMEOUT, failsNaming, filesIn, finalCall, framesOf, none, runFinals, shown, sub, uniformHdr, useDir, useGpu, writeJson, type Planted, type Size,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SIZE: Size = [160, 120];
const FRAME_FILE = /\.(png|f32)$/;

function celFinal(withResponse: boolean, planted?: Planted): { failures: string[]; frames: number } {
  const out = dir(); const env = uniformHdr(out); const store = sub(out, 'store');
  const doc = writeJson(out, 'cel-film', celFilmDoc(env.sha, withResponse));
  const [reply] = runFinals(gpu(), out, [finalCall(doc, { path: { samples: 16 }, size: SIZE, from: 0, frames: 2, store, assets: { [env.sha]: env.path } })], planted);
  const written = [...filesIn(store), ...filesIn(out).filter((f) => FRAME_FILE.test(f))];
  if (!withResponse) return { failures: [], frames: framesOf(reply!, 'the film without its light response').length };
  const failures: string[] = [];
  if (reply!['code'] !== 'light_response_in_final') failures.push(`the part ball under a cel light response was not refused: the final answered ${shown(reply!['code'] ?? 'frames')}`);
  else if (reply!['part'] !== 'ball') failures.push(`light_response_in_final names ${shown(reply!['part'])}, not the part ball`);
  if (written.length) failures.push(`the part ball's final wrote ${written.length} frame files before or instead of the refusal`);
  return { failures, frames: 0 };
}

describe(`${AC[7]} a part under a light response is refused from a final`, () => {
  it(`${AC[7]} a film with one part under a cel light response is refused with light_response_in_final, naming the part, before the job writes a frame`, () => {
    none(celFinal(true).failures, 'the film with a cel light response');
  }, TIMEOUT);

  it(`${AC[7]} with that response removed the same film renders its final`, () => {
    expect(celFinal(false).frames, 'the film without its light response renders both frames').toBe(2);
  }, TIMEOUT);

  it(`${AC[7]} planted default_lobe_for_light_response traces the part with the default lobe, writes frames and fails, naming the part`, () => {
    failsNaming(celFinal(true, 'default_lobe_for_light_response').failures, ['ball'], 'a final that traces the cel part with the default lobe');
  }, TIMEOUT);
});
