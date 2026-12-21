import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TIMEOUT, none, useBuild, useFolders } from '../1938/helpers.ts';
import { VALIDATOR_TOOL, validate } from '../434/export/helpers.ts';
import { readGlb } from '../434/motion/helpers.ts';
import { AC, ARM_ITEM, RATE, SPAN_S, armScene, clipChannels, exportClips, jointsClip, keyTimeFailures, receiptOf, rotationOf, roundtripIssues, type Planted } from './helpers.ts';

const show = useBuild();
const folder = useFolders();
const CLIPS = { arm_once: jointsClip('hold', false), arm_loop: jointsClip('hold', true) };

const exportArm = (planted?: Planted) => {
  const store = folder();
  return exportClips(show(), store, armScene(store, true), CLIPS, planted);
};

describe(`${AC[4]} the arm's baked clips: the receipt, the validator and the closing key`, () => {
  it(`${AC[4]} the receipt lists samples: 241 and both constraint paths for the arm's clip, the validator reports no error and no extension, the clip writes 241 keys per animated joint and the looping clip 240`, async () => {
    const e = exportArm();
    const receipt = receiptOf(e, 'the reaching arm');
    const bytes = readFileSync(e.out);
    const failures: string[] = [];
    expect(receipt['baked'], 'receipt.baked for both clips').toEqual({
      arm_once: { samples: SPAN_S * RATE + 1, constraints: ['constraints/reach', 'constraints/watch'] },
      arm_loop: { samples: SPAN_S * RATE, constraints: ['constraints/reach', 'constraints/watch'] },
    });
    const v = receipt['validator'] as Record<string, unknown> | undefined;
    if (v?.['tool'] !== VALIDATOR_TOOL || v?.['errors'] !== 0) failures.push(`receipt.validator is ${JSON.stringify(v)}, not ${VALIDATOR_TOOL} with 0 errors`);
    const own = await validate(bytes, 'arm-reaches.glb');
    if (own.errors !== 0) failures.push(`the pinned validator reads ${own.errors} errors in the written file: ${JSON.stringify(own.messages.filter((m) => m['severity'] === 0)).slice(0, 2000)}`);
    const used = readGlb(bytes).json['extensionsUsed'];
    if (Array.isArray(used) && used.length > 0) failures.push(`the file uses extensions ${JSON.stringify(used)}, where the export names no engine profile`);
    if (Array.isArray(receipt['extensions']) && receipt['extensions'].length > 0) failures.push(`receipt.extensions is ${JSON.stringify(receipt['extensions'])}, not empty`);
    const once = clipChannels(bytes, 'arm_once');
    const loop = clipChannels(bytes, 'arm_loop');
    for (const bone of ['upper', 'lower']) {
      rotationOf(once, `${ARM_ITEM}#${bone}`, 'arm_once');
      rotationOf(loop, `${ARM_ITEM}#${bone}`, 'arm_loop');
    }
    for (const c of once) failures.push(...keyTimeFailures(c, SPAN_S * RATE + 1, 'arm_once'));
    for (const c of loop) failures.push(...keyTimeFailures(c, SPAN_S * RATE, 'arm_loop'));
    none(failures, 'the arm baked at 120 Hz with its closing key, and looping without it');
  }, TIMEOUT);

  it(`${AC[4]} a planted writer that drops the closing key of the non-looping clip fails asset.roundtrip with a roundtrip.keys issue naming arm_once and 240 keys`, () => {
    const e = exportArm('drops_closing_key');
    const keys = roundtripIssues(e, 'the arm under drops_closing_key', 'roundtrip.keys');
    const naming = keys.filter((i) => i['clip'] === 'arm_once' && i['keys'] === SPAN_S * RATE && i['expected'] === SPAN_S * RATE + 1);
    expect(naming.length, `a roundtrip.keys issue naming arm_once, keys 240 and expected 241: ${JSON.stringify(e.reply).slice(0, 3000)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
