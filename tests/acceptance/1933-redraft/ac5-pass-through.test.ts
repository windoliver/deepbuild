import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TIMEOUT, none, useBuild, useFolders } from '../1938/helpers.ts';
import { AC, ARM_ITEM, armGlb, armScene, clipChannels, exportClips, jointsClip, receiptOf, roundtripIssues, type Channel, type Planted } from './helpers.ts';

const show = useBuild();
const folder = useFolders();

const exportUnconstrained = (planted?: Planted) => {
  const store = folder();
  return exportClips(show(), store, armScene(store, false), { arm_once: jointsClip('hold', false) }, planted);
};

const sameBits = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every((x, k) => Object.is(x, b[k]));

function deliveredFailures(written: readonly Channel[], delivered: readonly Channel[]): string[] {
  const failures: string[] = [];
  const named = delivered.map((c) => ({ ...c, node: `${ARM_ITEM}#${c.node}` }));
  if (written.length !== named.length) failures.push(`arm_once holds ${written.length} channels (${written.map((c) => `${c.node}/${c.path}`).join(', ')}), not the ${named.length} delivered`);
  for (const d of named) {
    const w = written.find((c) => c.node === d.node && c.path === d.path);
    if (!w) { failures.push(`arm_once has no ${d.path} channel on ${d.node}`); continue; }
    if (w.interpolation !== d.interpolation) failures.push(`arm_once ${d.node}/${d.path} is ${w.interpolation}, not ${d.interpolation} as delivered`);
    if (!sameBits(w.input, d.input)) failures.push(`arm_once ${d.node}/${d.path} key times are ${JSON.stringify(w.input.slice(0, 8))}${w.input.length > 8 ? '…' : ''} (${w.input.length}), not ${JSON.stringify(d.input)} as delivered`);
    if (!sameBits(w.output.flat(), d.output.flat())) failures.push(`arm_once ${d.node}/${d.path} values are not the delivered ${JSON.stringify(d.output)} bit for bit: ${JSON.stringify(w.output.slice(0, 4))}`);
  }
  return failures;
}

describe(`${AC[5]} the same character with its constraints removed passes its clip through as delivered`, () => {
  it(`${AC[5]} the clip's key times and values are written as delivered, bit for bit, and receipt.baked has no entry`, () => {
    const e = exportUnconstrained();
    const receipt = receiptOf(e, 'the unconstrained arm');
    expect(receipt['baked'], 'receipt.baked is present and empty').toEqual({});
    none(deliveredFailures(clipChannels(readFileSync(e.out), 'arm_once'), clipChannels(armGlb(), 'hold')), 'the clip passed through as delivered');
  }, TIMEOUT);

  it(`${AC[5]} a planted exporter that resamples every clip fails asset.roundtrip with a roundtrip.keys issue naming arm_once`, () => {
    const e = exportUnconstrained('resamples_every_clip');
    const keys = roundtripIssues(e, 'the unconstrained arm under resamples_every_clip', 'roundtrip.keys');
    expect(keys.filter((i) => i['clip'] === 'arm_once').length, `a roundtrip.keys issue naming arm_once: ${JSON.stringify(e.reply).slice(0, 3000)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
