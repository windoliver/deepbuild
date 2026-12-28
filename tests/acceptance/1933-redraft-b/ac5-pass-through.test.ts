import { describe, expect, it } from 'vitest';
import { TIMEOUT, brief, isObject, useBuild, useFolders } from '../1938/helpers.ts';
import { receiptOf } from '../434/export/helpers.ts';
import { readGlb } from '../434/motion/helpers.ts';
import { AC, ARM_CLIP, animationOf, channelsOf, exportCharacter, jointClip, roundtripKeysIssues, writtenBytes, type Channel, type Planted } from './helpers.ts';
import { CLIP, ITEM, TWIST, characterGlb } from './rig.ts';

const show = useBuild();
const folder = useFolders();
const exportUnconstrained = (planted?: Planted) => exportCharacter(show(), folder(), false, { [ARM_CLIP]: jointClip(false) }, planted);

function passThroughFailures(delivered: Channel[], written: Channel[]): string[] {
  const failures = written.length === delivered.length ? [] : [`${ARM_CLIP} writes ${written.length} channels, where the delivered ${CLIP} holds ${delivered.length}: ${written.map((c) => `${c.node}/${c.path}`).join(', ')}`];
  for (const d of delivered) {
    const node = `${ITEM}#${d.node}`;
    const w = written.find((c) => c.node === node && c.path === d.path);
    if (!w) { failures.push(`${ARM_CLIP} writes no ${d.path} channel on ${node}`); continue; }
    if (w.interpolation !== d.interpolation) failures.push(`${node}'s ${d.path} is ${w.interpolation}, delivered ${d.interpolation}`);
    for (const part of ['input', 'output'] as const) {
      if (w[part].form !== d[part].form) failures.push(`${node}'s ${d.path} ${part} is ${w[part].form}, delivered ${d[part].form}`);
      else if (!w[part].bytes.equals(d[part].bytes)) failures.push(`${node}'s ${d.path} ${part} bytes differ from the delivered ${CLIP}'s`);
    }
  }
  return failures;
}

describe(`${AC[5]} a clip on the character with no bone constraint passes through as delivered`, () => {
  it(`${AC[5]} the character with its constraints removed exports its clip's ${TWIST.times.length} delivered key times and values byte for byte, with an empty receipt.baked`, () => {
    const e = exportUnconstrained();
    const g = readGlb(writtenBytes(e, 'the unconstrained character'));
    const baked = receiptOf(e.reply, 'the unconstrained character')['baked'];
    const delivered = readGlb(characterGlb());
    const written = animationOf(g, ARM_CLIP);
    const failures = [
      ...(isObject(baked) && Object.keys(baked).length === 0 ? [] : [`receipt.baked is ${brief(baked)}, not an empty object`]),
      ...(written ? passThroughFailures(channelsOf(delivered, animationOf(delivered, CLIP)!), channelsOf(g, written)) : [`the file holds no animation named ${ARM_CLIP}`]),
    ];
    expect(failures, 'the unconstrained character').toEqual([]);
  }, TIMEOUT);

  it(`${AC[5]} a planted exporter that resamples every clip changes ${ARM_CLIP}'s key count and fails asset.roundtrip with roundtrip.keys naming the clip`, () => {
    const issues = roundtripKeysIssues(exportUnconstrained('resamples_every_clip').reply, 'the unconstrained character under resamples_every_clip');
    const naming = issues.filter((i) => i['clip'] === ARM_CLIP && i['expected'] === TWIST.times.length && i['keys'] !== TWIST.times.length);
    expect(naming.length, `a roundtrip.keys issue naming clip ${ARM_CLIP}, expected ${TWIST.times.length} and a changed key count among ${brief(issues, 3000)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
