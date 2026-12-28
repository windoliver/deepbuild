import { describe, it } from 'vitest';
import { sword } from './fixtures.ts';
import {
  AC, PLANTS, TIMEOUT, editMade, failsNaming, keyFailures, none, ranEdit, requestSent, sha256, shaOf, show, stored, unevenBlocks, unpng,
} from './helpers.ts';

async function request(plant?: string): Promise<string[]> {
  const ran = await ranEdit(sword(), { plant });
  if (ran.failures.length) return ran.failures;
  const sent = requestSent(ran.w);
  if (!sent) return [`the provider got no POST /v1/draw with edit {change, image}: ${show(ran.w.provider.submits.map((s) => s.body), 800)}`];
  let picture;
  try { picture = unpng(sent.image); } catch (err) { return [`the request's edit.image isn't a PNG: ${(err as Error).message}`]; }
  const out = [...unevenBlocks(picture, ran.source.art, ran.e.room, sent.key), ...keyFailures(sent, ran.source.art)];
  const kept = stored(ran.w, shaOf(ran.r, 'request'));
  if (!kept || !kept.equals(sent.image)) out.push(`the request output ${shaOf(ran.r, 'request') || '(none)'} isn't the picture the provider got, ${sha256(sent.image)}`);
  if (editMade(ran.r)['request'] !== sha256(sent.image)) out.push(`made_by.edit.request is ${show(editMade(ran.r)['request'])}, not the request picture ${sha256(sent.image)}`);
  console.log(`${AC[5]}: request ${picture.width} × ${picture.height} px, key ${sent.key}, ${sha256(sent.image)}`);
  return out;
}

describe(`${AC[5]} the request picture is the source enlarged by a whole number on a key the source doesn't hold`, () => {
  it(`${AC[5]} in the request picture every source cell is one whole block of k × k px for one whole k, every other pixel the flat key, and its key color is one no source pixel holds`, async () => {
    none(await request(), 'the request picture');
  }, TIMEOUT);

  it(`${AC[5]} planted ${PLANTS.sevenAndAHalf} enlarges the source by 7.5 and fails, naming the first uneven block`, async () => {
    failsNaming(await request(PLANTS.sevenAndAHalf), /first uneven block is cell \(\d+, \d+\)/, PLANTS.sevenAndAHalf);
  }, TIMEOUT);
});
