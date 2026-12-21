import { describe, expect, it } from 'vitest';
import { TIMEOUT, brief, isObject, useBuild, useFolders, type JsonValue } from '../1938/helpers.ts';
import { VALIDATOR_TOOL, receiptOf, validate } from '../434/export/helpers.ts';
import { readGlb } from '../434/motion/helpers.ts';
import {
  AC, ARM_CLIP, CONSTRAINT_PATHS, LOOP_CLIP, exportCharacter, extensionsUsed, jointClip, keyCountFailures, roundtripKeysIssues, writtenBytes, type Planted,
} from './helpers.ts';

const show = useBuild();
const folder = useFolders();
const CLIPS = { [ARM_CLIP]: jointClip(false), [LOOP_CLIP]: jointClip(true) };
const exportArm = (planted?: Planted, unbaked = false) => exportCharacter(show(), folder(), true, CLIPS, planted, unbaked);

function bakedFailures(baked: JsonValue | undefined, clip: string, samples: number): string[] {
  if (!isObject(baked)) return [`receipt.baked is ${brief(baked)}, not an object`];
  const entry = baked[clip];
  if (!isObject(entry)) return [`receipt.baked has no entry for ${clip}: ${brief(baked)}`];
  const failures: string[] = [];
  if (entry['samples'] !== samples) failures.push(`receipt.baked.${clip}.samples is ${brief(entry['samples'])}, not ${samples}`);
  if (JSON.stringify(entry['constraints']) !== JSON.stringify(CONSTRAINT_PATHS)) failures.push(`receipt.baked.${clip}.constraints is ${brief(entry['constraints'])}, not ${JSON.stringify(CONSTRAINT_PATHS)}`);
  return failures;
}

describe(`${AC[4]} the arm's baked clip: its receipt, the validator and the closing key`, () => {
  it(`${AC[4]} the arm's 2 s clip at 120 Hz lists samples 241 and both constraint paths in receipt.baked, writes 241 keys per animated joint, reads no validator error and no extension beyond the unbaked export's, and its looping twin clip writes 240 keys`, async () => {
    const e = exportArm(undefined, true);
    const bytes = writtenBytes(e, 'the baked arm');
    const receipt = receiptOf(e.reply, 'the baked arm');
    const g = readGlb(bytes);
    const unbaked = readGlb(writtenBytes(e.unbaked!, 'the same character exported with no clip'));
    const own = await validate(bytes, 'character.glb');
    const validator = receipt['validator'];
    const beyond = extensionsUsed(g).filter((x) => !extensionsUsed(unbaked).includes(x));
    const failures = [
      ...bakedFailures(receipt['baked'], ARM_CLIP, 241),
      ...bakedFailures(receipt['baked'], LOOP_CLIP, 240),
      ...(own.errors === 0 ? [] : [`the pinned validator reads ${own.errors} errors in the baked file: ${brief(own.messages.filter((m) => m['severity'] === 0), 2000)}`]),
      ...(isObject(validator) && validator['tool'] === VALIDATOR_TOOL && validator['errors'] === 0 ? [] : [`receipt.validator is ${brief(validator)}, not ${VALIDATOR_TOOL} with 0 errors`]),
      ...(beyond.length === 0 ? [] : [`the baked file uses ${beyond.join(', ')} beyond the unbaked export's ${JSON.stringify(extensionsUsed(unbaked))}`]),
      ...keyCountFailures(g, ARM_CLIP, 241),
      ...keyCountFailures(g, LOOP_CLIP, 240),
    ];
    expect(failures, 'the baked arm').toEqual([]);
  }, TIMEOUT);

  it(`${AC[4]} a planted writer that drops the closing key of the non-looping clip fails asset.roundtrip with roundtrip.keys naming ${ARM_CLIP} and its 240 keys`, () => {
    const issues = roundtripKeysIssues(exportArm('drops_closing_key').reply, 'the arm under drops_closing_key');
    const naming = issues.filter((i) => i['clip'] === ARM_CLIP && i['keys'] === 240);
    expect(naming.length, `a roundtrip.keys issue naming clip ${ARM_CLIP} and keys 240 among ${brief(issues, 3000)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
